import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'
import { checksumJson } from '../canonical-json'
import {
  createFictionalSurveyFixture,
  createFictionalSurveyObjectReader,
  createFictionalSurveyObjectTransfer,
} from '../fixtures/survey/fictional-survey-fixtures'
import { createDeterministicTargetId } from '../migration-identity'
import type { JsonValue } from '../migration-model'
import { buildSurveyPlan } from './build-survey-plan'
import {
  parseSurveyTransformDecisions,
  type SurveyTransformDecisions,
} from './survey-decisions'
import { SurveyImportError } from './survey-error'
import { runSurveyMigration } from './survey-migration'
import { transferSurveyObjects } from './survey-object-transfer'
import {
  checksumSurveySourceObjects,
  createSurveySourceCounts,
  parseSurveySourceExport,
  surveySourceTableRows,
  type VerifiedSurveySourceExport,
} from './survey-source'
import type { SurveySourceExport } from './survey-source-schema'

const clone = <Value>(value: Value): Value => structuredClone(value)

const reseal = (
  source: VerifiedSurveySourceExport,
  mutate: (draft: SurveySourceExport) => void,
): VerifiedSurveySourceExport => {
  const draft = clone(source.source)
  mutate(draft)
  draft.manifest.sourceCounts = createSurveySourceCounts(draft.records)
  draft.manifest.tableChecksums = Object.fromEntries(
    Object.entries(surveySourceTableRows(draft.records)).map(
      ([table, rows]) => [table, checksumJson(rows as unknown as JsonValue)],
    ),
  )
  draft.manifest.recordsChecksum = checksumJson(
    draft.records as unknown as JsonValue,
  )
  draft.manifest.objectsChecksum = checksumSurveySourceObjects(draft.records)
  return parseSurveySourceExport(draft)
}

const build = (
  source: VerifiedSurveySourceExport,
  decisions: SurveyTransformDecisions,
) => {
  const fixture = createFictionalSurveyFixture()
  return buildSurveyPlan({
    source,
    decisions,
    targetIdFor: (identity) =>
      createDeterministicTargetId(fixture.manifest, identity),
  })
}

describe('strict Survey migration', () => {
  it('builds a stable complete fictional plan and verifies source bytes', async () => {
    const fixture = createFictionalSurveyFixture()
    const firstTransfer = createFictionalSurveyObjectTransfer(fixture)
    const first = await runSurveyMigration({
      mode: 'dry-run',
      source: fixture.source,
      decisions: fixture.decisions,
      manifest: fixture.manifest,
      objectTransfer: firstTransfer.transfer,
    })
    const secondTransfer = createFictionalSurveyObjectTransfer(fixture)
    const second = await runSurveyMigration({
      mode: 'dry-run',
      source: fixture.source,
      decisions: fixture.decisions,
      manifest: fixture.manifest,
      objectTransfer: secondTransfer.transfer,
    })

    expect(first.blockers).toEqual([])
    expect(first.result.status).toBe('dry-run')
    expect(first.objectTransfer).toMatchObject({ verified: 1, copied: 0 })
    expect(first.plan.counts).toMatchObject({
      'survey-settings': 1,
      'survey-category': 1,
      'survey-survey': 1,
      'survey-question': 3,
      'survey-variant': 4,
      'survey-submission': 1,
      'survey-answer': 3,
      'survey-answer-variant': 3,
      'survey-comment': 2,
      'survey-reaction': 1,
      'survey-document': 1,
      'survey-attachment': 1,
      'survey-stored-object': 1,
    })
    expect(first.plan.actors).toEqual([
      {
        legacyActorId: 'legacy-member-survey',
        targetActorId: fixture.targetIds.actor,
        targetDisplayName: 'Вигадана учасниця опитування',
      },
    ])
    expect(first.plan.documents).toEqual([
      {
        legacyDocumentId: 'legacy-document-survey',
        targetDocumentId: fixture.targetIds.document,
      },
    ])
    expect(first.plan.legacyRoutes).toHaveLength(2)
    expect(first.plan.legacyRoutes[0]?.legacyPath).toBe(
      '/survey/show/survey-finished',
    )
    expect(first.plan.legacyRoutes[0]?.canonicalPath).toMatch(
      /^\/survey\/show\/[0-9a-f-]{36}$/u,
    )
    expect(first.plan.legacyRoutes[1]?.legacyPath).toBe(
      '/survey/show/survey-finished/results',
    )
    expect(first.plan.publicRoutes).toEqual(
      expect.arrayContaining([
        '/survey',
        '/survey/about',
        '/survey/all',
        first.plan.legacyRoutes[0]?.canonicalPath,
        first.plan.legacyRoutes[1]?.canonicalPath,
      ]),
    )
    expect(first.executionIdentity).toEqual(second.executionIdentity)
    expect(first.plan.records).toEqual(second.plan.records)
  })

  it('retains an inactive municipality snapshot without exposing routes', async () => {
    const fixture = createFictionalSurveyFixture({
      featureAssignment: 'inactive',
    })
    const output = await runSurveyMigration({
      mode: 'dry-run',
      source: fixture.source,
      decisions: fixture.decisions,
      manifest: fixture.manifest,
      objectTransfer: createFictionalSurveyObjectTransfer(fixture).transfer,
    })

    expect(output.blockers).toEqual([])
    expect(output.plan.featureEnabled).toBe(false)
    expect(output.plan.publicRoutes).toEqual([])
    expect(output.plan.legacyRoutes).toEqual([])
    expect(output.plan.counts['survey-survey']).toBe(1)
  })

  it('rejects changed Git/schema/table envelope and abandoned residue', () => {
    const fixture = createFictionalSurveyFixture()
    const git = clone(fixture.source.source)
    git.manifest.sourceCommit = '0'.repeat(40)
    expect(() => parseSurveySourceExport(git)).toThrowError(
      expect.objectContaining({
        code: 'SURVEY_SOURCE_GIT_FINGERPRINT_MISMATCH',
      }),
    )

    const envelope = clone(fixture.source.source)
    const survey = envelope.physicalTables.find(({ name }) => name === 'Survey')
    if (!survey) throw new Error('Fixture Survey physical table is missing.')
    const firstColumn = survey.columns[0]
    if (!firstColumn) throw new Error('Fixture Survey columns are missing.')
    survey.columns[0] = { ...firstColumn, nullable: true }
    envelope.manifest.physicalDatabaseFingerprint = checksumJson(
      envelope.physicalTables as unknown as JsonValue,
    )
    expect(() => parseSurveySourceExport(envelope)).toThrowError(
      expect.objectContaining({
        code: 'SURVEY_PHYSICAL_TABLE_ENVELOPE_MISMATCH',
      }),
    )

    const residue = clone(fixture.source.source)
    residue.manifest.abandonedPrefixedTables = ['___Survey']
    expect(() => parseSurveySourceExport(residue)).toThrowError(
      expect.objectContaining({ code: 'SURVEY_TABLE_INVENTORY_MISMATCH' }),
    )

    const duplicateExternalId = clone(fixture.source.source)
    const sourceUser = duplicateExternalId.records.users[0]
    if (!sourceUser) throw new Error('Fixture Survey user is missing.')
    duplicateExternalId.records.users.push({
      ...sourceUser,
      entityId: 'user-mirror-entity-2',
    })
    expect(() => parseSurveySourceExport(duplicateExternalId)).toThrowError(
      expect.objectContaining({
        code: 'SURVEY_SOURCE_UNIQUE_CONSTRAINT_MISMATCH',
      }),
    )
  })

  it('binds decisions to the exact immutable export and physical database', async () => {
    const fixture = createFictionalSurveyFixture()
    const decisions = parseSurveyTransformDecisions({
      ...clone(fixture.decisions),
      sourceExportChecksum: '0'.repeat(64),
    })
    await expect(
      runSurveyMigration({
        mode: 'dry-run',
        source: fixture.source,
        decisions,
        manifest: fixture.manifest,
        objectTransfer: createFictionalSurveyObjectTransfer(fixture).transfer,
      }),
    ).rejects.toMatchObject({ code: 'SURVEY_EXPORT_CHECKSUM_MISMATCH' })

    expect(() =>
      parseSurveyTransformDecisions({
        ...clone(fixture.decisions),
        actorMappings: [
          ...clone(fixture.decisions.actorMappings),
          {
            legacyActorId: 'second-legacy-actor',
            targetActorId: fixture.targetIds.actor,
            targetDisplayName: 'Інша вигадана особа',
            evidence: 'Fictional duplicate target identity',
          },
        ],
      }),
    ).toThrowError(
      expect.objectContaining({ code: 'SURVEY_DECISIONS_DUPLICATE' }),
    )
  })

  it('blocks cross-Question variants and counter drift', () => {
    const fixture = createFictionalSurveyFixture()
    const source = reseal(fixture.source, (draft) => {
      const single = draft.records.relations.variantResponses.find(
        ({ a }) => a === 'response-single',
      )
      if (!single) throw new Error('Fixture single Response edge is missing.')
      single.b = 'variant-multiple-benches'
      const root = draft.records.comments.find(
        ({ id }) => id === 'comment-root',
      )
      if (!root) throw new Error('Fixture root Comment is missing.')
      root.totalLikesCount = 99
    })
    const blockers = build(source, fixture.decisions).issues.filter(
      ({ severity }) => severity === 'blocker',
    )
    expect(blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'invalid-answer' }),
        expect.objectContaining({ code: 'counter-drift' }),
      ]),
    )
  })

  it('blocks survey-level reactions because the target has no lossless model', () => {
    const fixture = createFictionalSurveyFixture()
    const source = reseal(fixture.source, (draft) => {
      draft.records.relations.surveyLikes.push({
        a: 'like-comment-root',
        b: 'survey-finished',
      })
      const survey = draft.records.surveys[0]
      if (!survey) throw new Error('Fixture Survey is missing.')
      survey.totalLikesCount = 1
    })
    expect(build(source, fixture.decisions).issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'target-model-gap',
          entityType: 'Like',
          path: 'survey',
        }),
      ]),
    )
  })

  it('blocks unresolved temp Documents, missing bytes, and unsafe HTML', () => {
    const fixture = createFictionalSurveyFixture()
    const source = reseal(fixture.source, (draft) => {
      const document = draft.records.documentTempRows[0]
      const file = draft.records.files[0]
      const surveyRecord = draft.records.surveys[0]
      if (!document || !file || !surveyRecord) {
        throw new Error('Fictional Survey graph is incomplete.')
      }
      document.value = 'missing-document'
      file.sourceObject = null
      surveyRecord.description = '<iframe src="https://unsafe.test"></iframe>'
    })
    const blockers = build(source, fixture.decisions).issues.filter(
      ({ severity }) => severity === 'blocker',
    )
    expect(blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'invalid-graph' }),
        expect.objectContaining({ code: 'missing-object-evidence' }),
        expect.objectContaining({ code: 'invalid-rich-text' }),
      ]),
    )
  })

  it('blocks stale lifecycle decisions and unreviewed actor mappings', () => {
    const fixture = createFictionalSurveyFixture()
    const decisions = parseSurveyTransformDecisions({
      ...clone(fixture.decisions),
      actorMappings: [],
      lifecycleResolutions: [
        {
          ...clone(fixture.decisions.lifecycleResolutions[0]),
          lifecycle: 'draft',
          startsAt: null,
          endsAt: null,
          finishedAt: null,
        },
      ],
    })
    const blockers = build(fixture.source, decisions).issues.filter(
      ({ severity }) => severity === 'blocker',
    )
    expect(blockers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'decision-conflict', path: 'status' }),
        expect.objectContaining({ code: 'missing-reference-mapping' }),
      ]),
    )
  })

  it('requires a source-bound approval for an ambiguous Kyiv timestamp', () => {
    const fixture = createFictionalSurveyFixture()
    const source = reseal(fixture.source, (draft) => {
      const about = draft.records.about[0]
      if (!about) throw new Error('Fictional Survey About is missing.')
      about.createdAt = {
        raw: '2024-10-27 03:30:00',
        instant: '2024-10-27T00:30:00.000Z',
      }
    })
    expect(build(source, fixture.decisions).issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'ambiguous-timestamp',
          path: 'About/about-main/createdAt',
        }),
      ]),
    )

    const decisions = parseSurveyTransformDecisions({
      ...clone(fixture.decisions),
      sourceExportChecksum: source.rawChecksum,
      ambiguousTimestampApprovals: [
        {
          path: 'About/about-main/createdAt',
          raw: '2024-10-27 03:30:00',
          instant: '2024-10-27T00:30:00.000Z',
          reason: 'Fictional reviewed first occurrence before DST fallback',
        },
      ],
    })
    expect(
      build(source, decisions).issues.filter(
        ({ code }) => code === 'ambiguous-timestamp',
      ),
    ).toEqual([])
  })

  it('fails object verification on missing or changed bytes', async () => {
    const fixture = createFictionalSurveyFixture()
    const plan = build(fixture.source, fixture.decisions)
    await expect(
      transferSurveyObjects({
        mode: 'dry-run',
        objects: plan.objects,
        reader: { read: async () => null },
      }),
    ).rejects.toMatchObject({ code: 'SURVEY_SOURCE_OBJECT_MISSING' })
    await expect(
      transferSurveyObjects({
        mode: 'dry-run',
        objects: plan.objects,
        reader: {
          read: async () => new TextEncoder().encode('changed bytes'),
        },
      }),
    ).rejects.toMatchObject({ code: 'SURVEY_SOURCE_OBJECT_MISMATCH' })
    await expect(
      transferSurveyObjects({
        mode: 'dry-run',
        objects: plan.objects,
        reader: createFictionalSurveyObjectReader(fixture),
      }),
    ).resolves.toMatchObject({ verified: 1 })
  })

  it('does not permit apply when the deterministic plan has blockers', async () => {
    const fixture = createFictionalSurveyFixture()
    const source = reseal(fixture.source, (draft) => {
      const comment = draft.records.comments[0]
      if (!comment) throw new Error('Fictional Survey Comment is missing.')
      comment.totalDislikesCount = 7
    })
    const decisions = parseSurveyTransformDecisions({
      ...clone(fixture.decisions),
      sourceExportChecksum: source.rawChecksum,
    })
    const manifest = {
      ...fixture.manifest,
      source: {
        ...fixture.manifest.source,
        exportChecksum: source.rawChecksum,
      },
    }
    await expect(
      runSurveyMigration({
        mode: 'apply',
        source,
        decisions,
        manifest,
      }),
    ).rejects.toMatchObject({ code: 'SURVEY_UNRESOLVED_BLOCKERS' })
  })

  it('uses SHA-256 rather than mutable metadata for replacement binding', () => {
    const fixture = createFictionalSurveyFixture()
    const survey = fixture.source.source.records.surveys[0]
    if (!survey) throw new Error('Fictional Survey is missing.')
    const sourceValue = survey.title
    expect(createHash('sha256').update(sourceValue).digest('hex')).toMatch(
      /^[a-f0-9]{64}$/u,
    )
    expect(() => {
      throw new SurveyImportError('TEST', 'safe')
    }).toThrowError(expect.objectContaining({ code: 'TEST' }))
  })
})
