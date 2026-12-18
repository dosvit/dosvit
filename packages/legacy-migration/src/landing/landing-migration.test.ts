import { existsSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  createFictionalLandingObjectReader,
  fictionalLandingFixtures,
} from '../fixtures/landing/fictional-landing-fixtures'
import { createDeterministicTargetId } from '../migration-identity'
import { buildLandingPlan } from './build-landing-plan'
import { landingBundledPartners } from './landing-bundled-partners'
import { parseLandingTransformDecisions } from './landing-decisions'
import type { LandingImportError } from './landing-error'
import { runLandingMigration } from './landing-migration'
import { parseLandingSourceExport } from './landing-source'
import { selectLandingSourceAdapter } from './landing-version'

const legacyWebFrontRoot = new URL(
  '../../../../legacy/web-front/',
  import.meta.url,
)
const landingImageFixturesAvailable = landingBundledPartners.every(
  ({ source }) => existsSync(new URL(source.objectKey, legacyWebFrontRoot)),
)
const active = fictionalLandingFixtures[0]
const inactive = fictionalLandingFixtures[1]
const targetIdFor = (identity: {
  readonly entityType: string
  readonly legacyId: string
}) => createDeterministicTargetId(active.manifest, identity)

describe('strict Landing legacy migration', () => {
  it('pins both serving releases to different roots and one final schema family', () => {
    const beta7 = selectLandingSourceAdapter('0.3.3-beta.7')
    const beta8 = selectLandingSourceAdapter('0.3.3-beta.8')
    expect(beta7.sourceCommit).not.toBe(beta8.sourceCommit)
    expect(beta7.sourceRootTree).not.toBe(beta8.sourceRootTree)
    expect(beta7.applicationVersionId).toBe(1_067)
    expect(beta8.applicationVersionId).toBe(1_169)
    expect(beta7.physicalFamily).toBe(beta8.physicalFamily)
    expect(beta7.detailedFileAuditAvailable).toBe(false)
    expect(beta8.detailedFileAuditAvailable).toBe(true)
    expect(() => selectLandingSourceAdapter('0.3.3-beta.6')).toThrowError(
      expect.objectContaining({
        code: 'LANDING_SOURCE_VERSION_REQUIRES_REVIEW',
      }),
    )
  })

  it('rejects release, table-envelope, and immutable-record drift', () => {
    const coreVersionDrift = structuredClone(active.source.source)
    coreVersionDrift.manifest.coreAssignment.applicationVersionId = 1_169
    expect(() => parseLandingSourceExport(coreVersionDrift)).toThrowError(
      expect.objectContaining({ code: 'LANDING_CORE_VERSION_MISMATCH' }),
    )

    const featureStateDrift = structuredClone(active.source.source)
    featureStateDrift.manifest.coreEnabledFeatureKeys =
      featureStateDrift.manifest.coreEnabledFeatureKeys.filter(
        (featureKey) => featureKey !== 'landing',
      )
    expect(() => parseLandingSourceExport(featureStateDrift)).toThrowError(
      expect.objectContaining({
        code: 'LANDING_CORE_FEATURE_STATE_MISMATCH',
      }),
    )

    const releaseDrift = structuredClone(active.source.source)
    releaseDrift.manifest.sourceRootTree = '0'.repeat(40)
    expect(() => parseLandingSourceExport(releaseDrift)).toThrowError(
      expect.objectContaining({
        code: 'LANDING_SOURCE_GIT_FINGERPRINT_MISMATCH',
      }),
    )

    const tableDrift = structuredClone(active.source.source)
    tableDrift.manifest.tableEnvelope.Settings?.push('unexpectedColumn')
    expect(() => parseLandingSourceExport(tableDrift)).toThrowError(
      expect.objectContaining({ code: 'LANDING_TABLE_ENVELOPE_MISMATCH' }),
    )

    const recordDrift = structuredClone(active.source.source)
    const [firstTile] = recordDrift.records.tiles
    if (!firstTile) throw new Error('Fictional fixture must contain a Tile')
    firstTile.applicationName = 'tampered'
    expect(() => parseLandingSourceExport(recordDrift)).toThrowError(
      expect.objectContaining({ code: 'LANDING_RECORDS_CHECKSUM_MISMATCH' }),
    )
  })

  it('builds exact target aggregates and keeps Landing useful links distinct', () => {
    const plan = buildLandingPlan(active.source, active.decisions, targetIdFor)
    expect(
      plan.issues.filter(({ severity }) => severity === 'blocker'),
    ).toEqual([])
    expect(plan.counts).toEqual({
      settings: 1,
      'stored-object': 6,
      'gallery-item': 1,
      informer: 2,
      shortcut: 3,
      section: 2,
      partner: 4,
      'useful-link': 1,
    })
    expect(plan.publicRoutes).toEqual(['/', '/landing'])
    expect(
      plan.records.flatMap(({ value }) =>
        value.kind === 'shortcut' ? [value.featureKey] : [],
      ),
    ).toEqual(['news', 'community-structure', 'participation-budget'])
    expect(
      plan.records.flatMap(({ value }) =>
        value.kind === 'section' ? [value.contributionKey] : [],
      ),
    ).toEqual(['news.latest-news', 'participation-budget.participation-budget'])
    expect(plan.placementCounts).toMatchObject({
      dormantShortcuts: 1,
      dormantSections: 1,
    })
    expect(
      plan.records.find(({ value }) => value.kind === 'useful-link')?.identity
        .entityType,
    ).toBe('Link')
  })

  it('retains all content for an inactive Landing assignment without routes', () => {
    const plan = buildLandingPlan(
      inactive.source,
      inactive.decisions,
      (identity) => createDeterministicTargetId(inactive.manifest, identity),
    )
    expect(plan.featureEnabled).toBe(false)
    expect(plan.publicRoutes).toEqual([])
    expect(plan.counts.partner).toBe(4)
    expect(plan.counts.shortcut).toBe(3)
    expect(plan.counts.section).toBe(2)
  })

  it.runIf(landingImageFixturesAvailable)(
    'verifies all bundled and municipality images during a dry run',
    async () => {
      const output = await runLandingMigration({
        mode: 'dry-run',
        source: active.source,
        decisions: parseLandingTransformDecisions(active.decisions),
        manifest: active.manifest,
        objectTransfer: {
          reader: createFictionalLandingObjectReader(),
          copier: {
            inspect: async () => null,
            copy: async () => undefined,
            remove: async () => undefined,
          },
        },
      })
      expect(output.result).toMatchObject({
        status: 'dry-run',
        reconciliation: { verdict: 'preview' },
      })
      expect(output.blockers).toEqual([])
      expect(output.objectTransfer).toMatchObject({ verified: 6, copied: 0 })
    },
  )

  it('blocks a Gallery without the checksummed reviewed source order', () => {
    const decisions = structuredClone(active.decisions)
    decisions.galleryOrders = []
    const plan = buildLandingPlan(active.source, decisions, targetIdFor)
    expect(plan.issues).toContainEqual(
      expect.objectContaining({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: 'Gallery',
        path: 'order',
      }),
    )
  })

  it('rejects legacy feature keys at the target boundary', () => {
    const decisions = structuredClone(active.decisions)
    const budgetMapping = decisions.tileMappings.find(
      ({ tileId }) => tileId === 'tile-budget',
    )
    if (!budgetMapping)
      throw new Error('Fictional fixture must contain the budget Tile')
    budgetMapping.targetFeatureKey = 'pb-integration'
    const plan = buildLandingPlan(active.source, decisions, targetIdFor)
    expect(plan.issues).toContainEqual(
      expect.objectContaining({
        severity: 'blocker',
        entityType: 'Tile',
        path: 'featureKey',
      }),
    )
  })

  it('blocks reachable Attachments instead of inventing a target model', () => {
    const source = structuredClone(active.source)
    source.source.records.attachments.push({
      id: 'attachment-1',
      createdAt: '2024-06-15T09:30:00.000Z',
      updatedAt: '2024-06-15T09:30:00.000Z',
    })
    source.source.records.settingsAttachmentEdges.push({
      settingsId: 'settings-1',
      attachmentId: 'attachment-1',
    })
    const plan = buildLandingPlan(source, active.decisions, targetIdFor)
    expect(plan.issues).toContainEqual(
      expect.objectContaining({
        severity: 'blocker',
        code: 'invalid-attachment-inventory',
      }),
    )
  })

  it('requires reviewed Partner labels and exact source URLs', () => {
    const decisions = structuredClone(active.decisions)
    decisions.partnerLabels = []
    const partnerUrl = decisions.urls.find(
      ({ entityType }) => entityType === 'Partner',
    )
    if (!partnerUrl)
      throw new Error('Fictional fixture must contain a Partner URL')
    partnerUrl.sourceValue = 'https://different.example.test/'
    const plan = buildLandingPlan(active.source, decisions, targetIdFor)
    expect(plan.issues).toContainEqual(
      expect.objectContaining({
        severity: 'blocker',
        entityType: 'Partner',
        path: 'url/label',
      }),
    )
  })

  it('blocks apply before target writes when a reviewed decision is stale', async () => {
    const decisions = structuredClone(active.decisions)
    decisions.settingsSingleton.sourceSettingsIdsChecksum = '0'.repeat(64)
    await expect(
      runLandingMigration({
        mode: 'apply',
        source: active.source,
        decisions,
        manifest: active.manifest,
      }),
    ).rejects.toEqual(
      expect.objectContaining<Partial<LandingImportError>>({
        code: 'LANDING_UNRESOLVED_BLOCKERS',
      }),
    )
  })
})
