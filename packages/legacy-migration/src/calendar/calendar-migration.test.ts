import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import { checksumJson } from '../canonical-json'
import {
  createFictionalCalendarFixture,
  createFictionalCalendarObjectTransfer,
  type FictionalCalendarFixture,
} from '../fixtures/calendar/fictional-calendar-fixtures'
import type { JsonValue } from '../migration-model'
import {
  type CalendarTransformDecisions,
  parseCalendarTransformDecisions,
} from './calendar-decisions'
import {
  createCalendarManifest,
  runCalendarMigration,
} from './calendar-migration'
import {
  calendarSourceTableRows,
  checksumCalendarSourceObjects,
  createCalendarSourceCounts,
  parseCalendarSourceExport,
  type VerifiedCalendarSourceExport,
} from './calendar-source'
import type { CalendarSourceExport } from './calendar-source-schema'
import {
  calendarServingVersion,
  selectCalendarSourceAdapter,
} from './calendar-version'

const required = <Value>(
  value: Value | null | undefined,
  label: string,
): Value => {
  if (value === undefined || value === null) {
    throw new Error(`Missing fictional ${label}`)
  }
  return value
}

const refreshSource = (
  base: FictionalCalendarFixture,
  mutate: (source: CalendarSourceExport) => void,
): VerifiedCalendarSourceExport => {
  const source = structuredClone(base.source.source) as CalendarSourceExport
  mutate(source)
  source.manifest.sourceCounts = createCalendarSourceCounts(source.records)
  source.manifest.tableChecksums = Object.fromEntries(
    Object.entries(calendarSourceTableRows(source.records)).map(
      ([table, rows]) => [table, checksumJson(rows as unknown as JsonValue)],
    ),
  )
  source.manifest.inlineImageScan.bodyImageSourceCount =
    source.records.inlineAssets.length
  source.manifest.inlineImageScan.matchedAssetCount =
    source.records.inlineAssets.length
  source.manifest.inlineImageScan.unresolvedSourceUrls = []
  source.manifest.recordsChecksum = checksumJson(
    source.records as unknown as JsonValue,
  )
  source.manifest.objectsChecksum = checksumCalendarSourceObjects(
    source.records,
  )
  return parseCalendarSourceExport(source)
}

const decisionsFor = (
  base: FictionalCalendarFixture,
  source: VerifiedCalendarSourceExport,
  mutate?: (decisions: CalendarTransformDecisions) => void,
): CalendarTransformDecisions => {
  const decisions = structuredClone(base.decisions)
  decisions.sourceExportChecksum = source.rawChecksum
  decisions.physicalDatabaseFingerprint =
    source.source.manifest.physicalDatabaseFingerprint
  decisions.sourceTimezone = source.source.manifest.sourceTimezone
  decisions.mysqlSessionTimeZone = source.source.manifest.mysqlSessionTimeZone
  mutate?.(decisions)
  return parseCalendarTransformDecisions(decisions)
}

const manifestFor = (
  base: FictionalCalendarFixture,
  source: VerifiedCalendarSourceExport,
) =>
  createCalendarManifest({
    municipalityId: source.source.manifest.municipalityId,
    municipalityKey: base.manifest.municipalityKey,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: calendarServingVersion,
    exportChecksum: source.rawChecksum,
    batchSize: 2,
  })

const dryRun = async (
  base: FictionalCalendarFixture,
  source = base.source,
  decisions = decisionsFor(base, source),
) => {
  const objects = createFictionalCalendarObjectTransfer(base)
  return runCalendarMigration({
    mode: 'dry-run',
    source,
    decisions,
    manifest: manifestFor(base, source),
    objectTransfer: objects.transfer,
  })
}

describe('strict Calendar beta.20 migration', () => {
  it('admits only the authoritative serving beta.20 adapter', () => {
    expect(selectCalendarSourceAdapter(calendarServingVersion)).toMatchObject({
      adapter: 'prisma-1-calendar-beta20',
    })
    expect(() => selectCalendarSourceAdapter('0.0.1-beta.18')).toThrowError(
      expect.objectContaining({ code: 'CALENDAR_FALLBACK_SOURCE_REJECTED' }),
    )
    expect(() => selectCalendarSourceAdapter('0.0.1-beta.21')).toThrowError(
      expect.objectContaining({
        code: 'CALENDAR_SOURCE_VERSION_REQUIRES_REVIEW',
      }),
    )
    expect(() => selectCalendarSourceAdapter('9.9.9')).toThrowError(
      expect.objectContaining({ code: 'CALENDAR_SOURCE_VERSION_UNKNOWN' }),
    )
    const fixture = createFictionalCalendarFixture()
    expect(() =>
      parseCalendarTransformDecisions({
        ...fixture.decisions,
        localeAliases: ['en'],
      }),
    ).toThrowError(
      expect.objectContaining({ code: 'CALENDAR_DECISIONS_INVALID' }),
    )
  })

  it.each(['active', 'inactive'] as const)(
    'dry-runs the deterministic fictional %s municipality without blockers',
    async (featureAssignment) => {
      const base = createFictionalCalendarFixture({ featureAssignment })
      const first = await dryRun(base)
      const second = await dryRun(base)

      expect(first.blockers).toEqual([])
      expect(first.result.status).toBe('dry-run')
      expect(
        first.result.reconciliation?.comparisons.every(
          ({ matches }) => matches,
        ),
      ).toBe(true)
      expect(first.executionIdentity).toEqual(second.executionIdentity)
      expect(first.plan.records).toEqual(second.plan.records)
      expect(first.plan.counts).toEqual({
        'calendar-mapping-evidence': 7,
        'calendar-type': 2,
        'calendar-tag': 2,
        'calendar-stored-object': 4,
        'calendar-event': 2,
        'calendar-event-tag': 3,
        'calendar-gallery-item': 1,
        'calendar-attachment': 1,
        'calendar-inline-image': 1,
      })
      expect(first.plan.statusCounts).toEqual({
        sourceActive: 1,
        sourceInactive: 1,
        targetPublished: 1,
        targetDraft: 1,
        targetArchived: 0,
      })
      expect(first.plan.organizerCounts).toEqual({
        communityStructure: 1,
        enterprise: 1,
        none: 0,
      })
      expect(first.plan.references.map(({ kind }) => kind).sort()).toEqual([
        'community-structure',
        'document-tag',
        'enterprise',
        'news-tag',
        'territorial-unit',
      ])
      expect(first.objectTransfer.verified).toBe(4)
      expect(first.plan.publicRoutes).toEqual(
        featureAssignment === 'active'
          ? ['/calendar/den-vyhadanoi-hromady']
          : [],
      )
    },
  )

  it('blocks exact and normalized duplicate translation languages', async () => {
    const base = createFictionalCalendarFixture()
    const source = refreshSource(base, (value) => {
      const template = required(
        value.records.typeTranslations.find(
          ({ id }) => id === 'type-active-uk',
        ),
        'active Type translation',
      )
      value.records.typeTranslations.push(
        {
          ...template,
          id: 'type-active-en-1',
          lang: 'en',
          label: 'Synthetic event',
        },
        {
          ...template,
          id: 'type-active-en-2',
          lang: 'en',
          label: 'Synthetic event duplicate',
        },
        {
          ...template,
          id: 'type-active-en-us-1',
          lang: 'EN_US',
          label: 'Synthetic event US',
        },
        {
          ...template,
          id: 'type-active-en-us-2',
          lang: 'en-us',
          label: 'Synthetic event US duplicate',
        },
      )
      value.records.typeTranslations.sort((left, right) =>
        left.id.localeCompare(right.id),
      )
      value.records.typeTranslationEdges.push(
        { a: 'type-active', b: 'type-active-en-1' },
        { a: 'type-active', b: 'type-active-en-2' },
        { a: 'type-active', b: 'type-active-en-us-1' },
        { a: 'type-active', b: 'type-active-en-us-2' },
      )
      value.records.typeTranslationEdges.sort(
        (left, right) =>
          left.a.localeCompare(right.a) || left.b.localeCompare(right.b),
      )
    })

    const blockers = (await dryRun(base, source)).blockers.filter(
      ({ code, path }) => code === 'invalid-graph' && path === 'translations',
    )
    expect(blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ message: expect.stringContaining('en') }),
        expect.objectContaining({ message: expect.stringContaining('en-us') }),
      ]),
    )
  })

  it('retains cover, gallery, attachment, and managed inline-image bytes', async () => {
    const result = await dryRun(createFictionalCalendarFixture())
    expect(result.blockers).toEqual([])
    expect(result.plan.mediaCounts).toEqual({
      cover: 1,
      gallery: 1,
      attachment: 1,
      inline: 1,
      distinctObjects: 4,
    })
    expect(result.plan.issues).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'target-model-gap' }),
      ]),
    )

    const eventValue = required(
      result.plan.records.find(
        ({ identity }) =>
          identity.entityType === 'CalendarEvent' &&
          identity.legacyId === 'event-active',
      ),
      'active Calendar Event',
    ).value
    expect(eventValue.kind).toBe('calendar-event')
    if (eventValue.kind !== 'calendar-event') {
      throw new Error('Missing fictional Calendar Event value')
    }
    const body = eventValue.body as {
      readonly content: readonly {
        readonly type: string
        readonly attrs?: {
          readonly objectId?: string
          readonly alt?: string
        }
      }[]
    }
    const managedImage = required(
      body.content.find(({ type }) => type === 'managedImage'),
      'managed Calendar inline image',
    )
    expect(managedImage.attrs?.alt).toBe('Вигадане місце зустрічі')
    expect(eventValue.bodyHtml).toContain(
      `/media/${managedImage.attrs?.objectId}`,
    )
    const inlineRelation = required(
      result.plan.records.find(
        ({ value }) => value.kind === 'calendar-inline-image',
      ),
      'Calendar inline-image relation',
    ).value
    expect(inlineRelation.kind).toBe('calendar-inline-image')
    if (inlineRelation.kind !== 'calendar-inline-image') {
      throw new Error('Missing fictional Calendar inline-image relation')
    }
    expect(inlineRelation.objectId).toBe(managedImage.attrs?.objectId)
  })

  it('rejects Git, physical-envelope, table-inventory, and immutable-row drift', () => {
    const base = createFictionalCalendarFixture()
    const cases: readonly {
      readonly mutate: (source: CalendarSourceExport) => void
      readonly code: string
    }[] = [
      {
        mutate: (source) => {
          source.manifest.sourceCommit = '0'.repeat(40)
        },
        code: 'CALENDAR_SOURCE_GIT_FINGERPRINT_MISMATCH',
      },
      {
        mutate: (source) => {
          required(
            required(source.physicalTables[0], 'physical table').columns[0],
            'physical column',
          ).nullable = true
        },
        code: 'CALENDAR_PHYSICAL_TABLE_ENVELOPE_MISMATCH',
      },
      {
        mutate: (source) => {
          source.manifest.unexpectedBusinessTables = ['UnknownCalendarTable']
        },
        code: 'CALENDAR_TABLE_INVENTORY_MISMATCH',
      },
      {
        mutate: (source) => {
          required(source.records.events[0], 'Event').title =
            'Змінено без оновлення контрольної суми'
        },
        code: 'CALENDAR_TABLE_CHECKSUM_MISMATCH',
      },
    ]

    for (const testCase of cases) {
      const source = structuredClone(base.source.source) as CalendarSourceExport
      testCase.mutate(source)
      expect(() => parseCalendarSourceExport(source)).toThrowError(
        expect.objectContaining({ code: testCase.code }),
      )
    }
  })

  it('surfaces missing graph endpoints and unused reviewed mappings', async () => {
    const base = createFictionalCalendarFixture()
    const source = refreshSource(base, (value) => {
      value.records.eventTagEdges.push({
        a: 'zz-missing-event',
        b: 'tag-active',
      })
    })
    const graph = await dryRun(base, source)
    expect(graph.blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid-graph',
          entityType: '_EventTag',
        }),
      ]),
    )

    const orphanInlineSource = refreshSource(base, (value) => {
      required(value.records.inlineAssets[0], 'inline asset').eventId =
        'missing-event'
    })
    expect((await dryRun(base, orphanInlineSource)).blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid-graph',
          entityType: 'InlineAsset',
          path: 'eventId',
        }),
      ]),
    )

    const unused = decisionsFor(base, base.source, (decisions) => {
      decisions.communityStructureMappings.push({
        legacyId: 'unused-community-unit',
        targetId: '61000000-0000-4000-8000-000000000099',
      })
    })
    expect((await dryRun(base, base.source, unused)).blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'unused-decision',
          path: 'communityMappings',
        }),
      ]),
    )
  })

  it('blocks absent object evidence and rejects bytes that differ from evidence', async () => {
    const base = createFictionalCalendarFixture()
    const missingEvidence = refreshSource(base, (source) => {
      required(
        source.records.files.find(({ id }) => id === 'file-cover'),
        'cover File',
      ).sourceObject = null
    })
    expect((await dryRun(base, missingEvidence)).blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'missing-object-evidence',
          entityType: 'File',
          legacyId: 'file-cover',
        }),
      ]),
    )

    const unsupportedMedia = refreshSource(base, (source) => {
      const cover = required(
        source.records.files.find(({ id }) => id === 'file-cover'),
        'cover File',
      )
      cover.mimetype = 'image/svg+xml'
      required(cover.sourceObject, 'cover source object').mediaType =
        'image/svg+xml'
    })
    expect((await dryRun(base, unsupportedMedia)).blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid-object-evidence',
          entityType: 'File',
          legacyId: 'file-cover',
        }),
      ]),
    )

    const objectTransfer = createFictionalCalendarObjectTransfer(base)
    await expect(
      runCalendarMigration({
        mode: 'dry-run',
        source: base.source,
        decisions: base.decisions,
        manifest: base.manifest,
        objectTransfer: {
          reader: {
            read: async () => Uint8Array.from([0]),
          },
          copier: objectTransfer.transfer.copier,
        },
      }),
    ).rejects.toMatchObject({ code: 'CALENDAR_SOURCE_OBJECT_MISMATCH' })
  })

  it('materializes reviewed invalid-slug rewrites as exact platform redirects', async () => {
    const base = createFictionalCalendarFixture()
    const source = refreshSource(base, (value) => {
      required(value.records.events[0], 'Event').slug = 'legacy slug'
    })
    const decisions = decisionsFor(base, source, (value) => {
      value.slugResolutions.push({
        eventId: 'event-active',
        sourceSlug: 'legacy slug',
        targetSlug: 'legacy-slug',
        redirectFrom: 'legacy slug',
      })
    })
    const output = await dryRun(base, source, decisions)
    expect(output.blockers).toEqual([])
    expect(output.plan.legacyRedirects).toEqual([
      expect.objectContaining({
        featureKey: 'calendar',
        fromPath: '/calendar/legacy%20slug',
        toPath: '/calendar/legacy-slug',
      }),
    ])
  })

  it('requires all apply runtime adapters before accessing PostgreSQL', async () => {
    const base = createFictionalCalendarFixture()
    const objectTransfer = createFictionalCalendarObjectTransfer(base)
    await expect(
      runCalendarMigration({
        mode: 'apply',
        source: base.source,
        decisions: base.decisions,
        manifest: base.manifest,
        objectTransfer: objectTransfer.transfer,
        client: undefined as unknown as Client,
      }),
    ).rejects.toMatchObject({ code: 'CALENDAR_APPLY_RUNTIME_REQUIRED' })
  })
})
