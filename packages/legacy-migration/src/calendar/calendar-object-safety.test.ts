import { createHash } from 'node:crypto'

import type { Client } from 'pg'
import { describe, expect, it, vi } from 'vitest'

import { checksumJson } from '../canonical-json'
import {
  createFictionalCalendarFixture,
  type FictionalCalendarFixture,
} from '../fixtures/calendar/fictional-calendar-fixtures'
import type { MigrationScope } from '../migration-manifest'
import type { JsonValue, MigrationEvidence } from '../migration-model'
import { runCalendarMigration } from './calendar-migration'
import type {
  CalendarObjectTransferReport,
  CalendarPlan,
  CalendarPlannedObject,
} from './calendar-model'
import {
  type CalendarTargetObjectCopier,
  transferCalendarObjects,
} from './calendar-object-transfer'
import { createCalendarApplyReconciler } from './calendar-reconciliation'
import { selectCalendarSourceAdapter } from './calendar-version'

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const bytes = Uint8Array.from([1, 2, 3, 4])
const municipalityId = '00000000-0000-4000-8000-000000000001'
const namespacePrefix = `originals/${municipalityId}/calendar/`
const plannedObject = {
  source: {
    storageArea: 'calendar',
    objectKey: 'legacy/calendar/file.png',
    byteSize: bytes.byteLength,
    sha256: sha256(bytes),
    mediaType: 'image/png',
  },
  target: {
    municipalityId,
    objectId: '00000000-0000-4000-8000-000000000002',
    objectKey: `${namespacePrefix}00000000-0000-4000-8000-000000000002.png`,
    mediaType: 'image/png',
  },
} satisfies CalendarPlannedObject

const queryText = (query: string | { readonly text: string }): string =>
  typeof query === 'string' ? query : query.text

describe('Calendar object-store safety', () => {
  it('does not repair missing bytes once target metadata is committed', async () => {
    const copy = vi.fn(async () => undefined)
    const client = {
      query: vi.fn(async () => ({
        rows: [{ id: plannedObject.target.objectId }],
      })),
    } as unknown as Client
    const copier = {
      inspect: vi.fn(async () => null),
      copy,
      remove: vi.fn(async () => undefined),
      inventory: vi.fn(async () => []),
    } satisfies CalendarTargetObjectCopier

    await expect(
      transferCalendarObjects({
        mode: 'apply',
        objects: [plannedObject],
        reader: { read: async () => bytes },
        copier,
        client,
      }),
    ).rejects.toMatchObject({ code: 'CALENDAR_TARGET_OBJECT_CONFLICT' })
    expect(copy).not.toHaveBeenCalled()
  })

  it('rejects a foreign checkpoint before reading or mutating object storage', async () => {
    const fixture = createFictionalCalendarFixture()
    const reader = vi.fn(
      async ({ objectKey }: CalendarPlannedObject['source']) =>
        fixture.objects.get(objectKey) ?? null,
    )
    const copier = {
      inspect: vi.fn(async () => null),
      copy: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
      inventory: vi.fn(async () => []),
    } satisfies CalendarTargetObjectCopier
    const client = checkpointClient(fixture)

    await expect(
      runCalendarMigration({
        mode: 'apply',
        source: fixture.source,
        decisions: fixture.decisions,
        manifest: fixture.manifest,
        client,
        assignmentVerifier: async () => undefined,
        featureStateReader: async () => true,
        territorialUnitVerifier: async () => undefined,
        publicRoutesReader: async () => [],
        platformLegacyRedirectWriter: async (redirects) => ({
          inserted: redirects.length,
          updated: 0,
          unchanged: 0,
        }),
        objectTransfer: { reader: { read: reader }, copier },
      }),
    ).rejects.toMatchObject({ code: 'MANIFEST_CHECKSUM_MISMATCH' })

    expect(reader).not.toHaveBeenCalled()
    expect(copier.inspect).not.toHaveBeenCalled()
    expect(copier.copy).not.toHaveBeenCalled()
    expect(copier.remove).not.toHaveBeenCalled()
    expect(copier.inventory).not.toHaveBeenCalled()
  })

  it.each([
    {
      name: 'deleted expected bytes',
      inventory: [],
    },
    {
      name: 'an extra orphan key',
      inventory: [
        inventoryItem(plannedObject),
        {
          objectKey: `${namespacePrefix}orphan.bin`,
          byteSize: 1,
          sha256: 'a'.repeat(64),
        },
      ],
    },
    {
      name: 'bytes changed after transfer',
      inventory: [
        {
          ...inventoryItem(plannedObject),
          sha256: 'b'.repeat(64),
        },
      ],
    },
  ])(
    'detects $name in the final namespace inventory',
    async ({ inventory }) => {
      let currentInventory = [inventoryItem(plannedObject)]
      const inventoryReader = vi.fn(async () => currentInventory)
      const reconciler = createCalendarApplyReconciler({
        client: reconciliationClient(),
        plan: minimalPlan(),
        records: [],
        auditEventId: '00000000-0000-4000-8000-000000000003',
        auditOccurredAt: '2025-01-01T00:00:00.000Z',
        objectTransfer: successfulTransfer(),
        objectCopier: {
          inspect: vi.fn(async () => null),
          copy: vi.fn(async () => undefined),
          remove: vi.fn(async () => undefined),
          inventory: inventoryReader,
        },
        objectNamespacePrefix: namespacePrefix,
        featureStateReader: async () => true,
        publicRoutesReader: async () => [],
      })

      // The mutation happens after reconciler construction to prove that
      // reconciliation reads storage at completion rather than reusing transfer data.
      currentInventory = inventory
      const report = await reconciler.reconcile({
        scope: migrationScope(),
        mode: 'apply',
        evidence: emptyEvidence(),
      })

      expect(inventoryReader).toHaveBeenCalledExactlyOnceWith(namespacePrefix)
      expect(report.verdict).toBe('mismatched')
      expect(
        report.comparisons
          .filter(({ name }) => name.startsWith('objects.'))
          .some(({ matches }) => !matches),
      ).toBe(true)
    },
  )
})

const checkpointClient = (fixture: FictionalCalendarFixture): Client =>
  ({
    query: vi.fn(async (query: string | { readonly text: string }) => {
      const text = queryText(query)
      if (text.includes('select municipality_id::text')) {
        return {
          rows: [{ municipality_id: fixture.manifest.municipalityId }],
        }
      }
      if (
        text.includes('select scope_id, manifest_checksum') &&
        text.includes('from legacy_migration_checkpoints')
      ) {
        return {
          rows: [
            {
              scope_id: `${fixture.manifest.municipalityId}/calendar`,
              manifest_checksum: 'f'.repeat(64),
              revision: 1,
              status: 'completed',
              cursor: null,
              extracted_record_count: 0,
              loaded_record_count: 0,
              source_checksum: '0'.repeat(64),
              target_checksum: '0'.repeat(64),
            },
          ],
        }
      }
      if (text.includes('select 1 from legacy_migration_checkpoints')) {
        return { rows: [{}] }
      }
      if (
        text.includes('from legacy_identity_mappings') ||
        text.includes('from community_structure_units') ||
        text.includes('from enterprises') ||
        text.includes('from news_tags') ||
        text.includes('from document_tags')
      ) {
        return { rows: [{}] }
      }
      throw new Error(`Unexpected checkpoint preflight query: ${text}`)
    }),
  }) as unknown as Client

const reconciliationClient = (): Client =>
  ({
    query: vi.fn(async (query: string | { readonly text: string }) => {
      const text = queryText(query)
      if (text.includes('from calendar_event_types')) {
        return {
          rows: [
            {
              types: 0,
              tags: 0,
              events: 0,
              event_tags: 0,
              gallery: 0,
              attachments: 0,
              inline_images: 0,
              objects: 1,
            },
          ],
        }
      }
      if (text.includes('from legacy_identity_mappings')) {
        return { rows: [] }
      }
      if (text.includes('from audit_events')) {
        return { rows: [{ total: 1, exact: 1 }] }
      }
      throw new Error(`Unexpected reconciliation query: ${text}`)
    }),
  }) as unknown as Client

const inventoryItem = (object: CalendarPlannedObject) => ({
  objectKey: object.target.objectKey,
  byteSize: object.source.byteSize,
  sha256: object.source.sha256,
})

const successfulTransfer = (): CalendarObjectTransferReport => ({
  verified: 1,
  copied: 1,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [
    {
      objectId: plannedObject.target.objectId,
      byteSize: plannedObject.source.byteSize,
      sha256: plannedObject.source.sha256,
    },
  ],
})

const minimalPlan = (): CalendarPlan => ({
  featureEnabled: true,
  sourceAdapter: selectCalendarSourceAdapter('0.0.1-beta.20'),
  coreAssignment: {
    assignmentId: 1,
    applicationVersionId: 1157,
    slug: 'calendar',
    status: 'active',
    favorite: false,
    migrateFromAssignmentId: null,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  },
  records: [],
  objects: [plannedObject],
  references: [],
  issues: [],
  counts: {
    'calendar-mapping-evidence': 0,
    'calendar-type': 0,
    'calendar-tag': 0,
    'calendar-stored-object': 1,
    'calendar-event': 0,
    'calendar-event-tag': 0,
    'calendar-gallery-item': 0,
    'calendar-attachment': 0,
    'calendar-inline-image': 0,
  },
  sourceCounts: {},
  statusCounts: {
    sourceActive: 0,
    sourceInactive: 0,
    targetPublished: 0,
    targetDraft: 0,
    targetArchived: 0,
  },
  mediaCounts: {
    cover: 1,
    gallery: 0,
    attachment: 0,
    inline: 0,
    distinctObjects: 1,
  },
  organizerCounts: { communityStructure: 0, enterprise: 0, none: 0 },
  publicRoutes: [],
  legacyRedirects: [],
  sourceInventoryChecksum: checksumJson([] as unknown as JsonValue),
})

const migrationScope = (): MigrationScope => ({
  id: `${municipalityId}/calendar`,
  municipalityId,
  municipalityKey: 'test-hromada',
  featureKey: 'calendar',
  manifestChecksum: 'c'.repeat(64),
})

const emptyEvidence = (): MigrationEvidence => ({
  extractedRecordCount: 0,
  loadedRecordCount: 0,
  sourceChecksum: '0'.repeat(64),
  targetChecksum: '0'.repeat(64),
})
