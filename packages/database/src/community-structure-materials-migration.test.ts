import { describe, expect, it } from 'vitest'

import {
  communityStructureCommissions,
  communityStructureParties,
  communityStructureUnitDocuments,
  communityStructureUnitFiles,
  communityStructureUnitReports,
} from './tenant/schema'
import { loadTenantMigrationPlan } from './tenant-migration-plan'

describe('Community Structure retained-workflows tenant migration', () => {
  it('follows Documents 0041 and contains no reserved feedback editor drift', () => {
    const plan = loadTenantMigrationPlan()
    const documentsIndex = plan.findIndex(
      ({ id }) => id === '0041_documents_bulk_jobs',
    )
    const communityIndex = plan.findIndex(
      ({ id }) => id === '0042_community_structure_materials',
    )
    expect(communityIndex).toBe(documentsIndex + 1)

    const sql = plan[communityIndex]?.statements.join('\n') ?? ''
    expect(sql).not.toContain('municipality_feedback')
    expect(sql).not.toContain('staff_comment')
  })

  it('backfills legacy party and commission labels before dropping them', () => {
    const migration = loadTenantMigrationPlan().find(
      ({ id }) => id === '0042_community_structure_materials',
    )
    const sql = migration?.statements.join('\n') ?? ''
    const partyBackfill = sql.indexOf(
      'INSERT INTO "community_structure_parties"',
    )
    const commissionBackfill = sql.indexOf(
      'INSERT INTO "community_structure_commissions"',
    )
    const partyRelation = sql.indexOf('SET "party_id" = party."id"')
    const commissionRelation = sql.indexOf(
      'SET "commission_id" = commission."id"',
    )
    const dropPartyName = sql.indexOf('DROP COLUMN "party_name"')
    const dropCommissionName = sql.indexOf('DROP COLUMN "commission_name"')

    expect(partyBackfill).toBeGreaterThanOrEqual(0)
    expect(commissionBackfill).toBeGreaterThan(partyBackfill)
    expect(partyRelation).toBeGreaterThan(commissionBackfill)
    expect(commissionRelation).toBeGreaterThan(partyRelation)
    expect(dropPartyName).toBeGreaterThan(commissionRelation)
    expect(dropCommissionName).toBeGreaterThan(dropPartyName)
  })

  it('exports owned media, report, Document-link, and dictionary tables', () => {
    expect(communityStructureParties.title).toBeDefined()
    expect(communityStructureCommissions.title).toBeDefined()
    expect(communityStructureUnitFiles.objectId).toBeDefined()
    expect(communityStructureUnitReports.objectId).toBeDefined()
    expect(communityStructureUnitDocuments.documentId).toBeDefined()
  })
})
