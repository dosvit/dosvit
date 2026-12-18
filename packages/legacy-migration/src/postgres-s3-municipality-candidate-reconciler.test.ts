import { describe, expect, it } from 'vitest'

import { municipalityCandidateRouteReferenceQuery } from './postgres-s3-municipality-candidate-reconciler'

describe('municipality candidate PostgreSQL + S3 reconciliation guards', () => {
  it('rechecks both preview and future writable roles for late platform conflicts', () => {
    const query = municipalityCandidateRouteReferenceQuery({
      candidateRoute: {
        clusterKey: 'local-primary',
        databaseName: 'dosvit_sontseve_candidate',
        databaseOwner: 'dosvit_sontseve_candidate_owner',
        databaseRole: 'dosvit_sontseve_candidate_preview',
      },
      candidateWritableRole: 'dosvit_sontseve_candidate_runtime',
    })

    expect(query.text).toContain('database_role in ($4, $5)')
    expect(query.values).toEqual([
      'local-primary',
      'dosvit_sontseve_candidate',
      'dosvit_sontseve_candidate_owner',
      'dosvit_sontseve_candidate_preview',
      'dosvit_sontseve_candidate_runtime',
    ])
  })
})
