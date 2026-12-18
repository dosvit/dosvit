import { describe, expect, it } from 'vitest'

import { loadLocalDatabaseConfig } from './local-database-config'
import {
  assertLocalQueryPlanTarget,
  summarizeQueryPlan,
} from './verify-realistic-query-plans'

describe('realistic query-plan proof', () => {
  it('restricts the proof to the registered loopback test fleet', () => {
    const config = loadLocalDatabaseConfig({})
    expect(() => assertLocalQueryPlanTarget(config)).not.toThrow()
    expect(() =>
      assertLocalQueryPlanTarget({
        ...config,
        host: 'postgres.example.test',
      }),
    ).toThrow(/loopback test municipality/u)
  })

  it('summarizes nested PostgreSQL JSON plans without trusting extra fields', () => {
    expect(
      summarizeQueryPlan([
        {
          Plan: {
            'Actual Rows': 50,
            'Node Type': 'Limit',
            Plans: [
              {
                'Actual Rows': 50,
                'Node Type': 'Index Scan',
                'Index Name': 'documents_public_order_index',
              },
            ],
          },
          'Planning Time': 0.2,
          'Execution Time': 0.4,
          Ignored: 'server-specific detail',
        },
      ]),
    ).toEqual({
      executionMilliseconds: 0.4,
      indexNames: ['documents_public_order_index'],
      nodeTypes: ['Index Scan', 'Limit'],
      planningMilliseconds: 0.2,
      returnedRows: 50,
    })
  })
})
