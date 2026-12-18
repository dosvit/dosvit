import { describe, expect, it, vi } from 'vitest'

import {
  createJobsObservabilityMiddleware,
  jobOperationName,
  jobOutcomeObservation,
} from './observability-middleware'

describe('jobs observability middleware', () => {
  it('builds bounded names and allowlisted correlations', () => {
    expect(jobOperationName('Documents Search / Rebuild')).toBe(
      'job.documents-search-rebuild',
    )
    expect(
      jobOutcomeObservation({
        context: {
          event: {
            data: {
              municipalityId: '00000000-0000-4000-8000-000000000001',
              featureKey: 'documents',
              email: 'private@example.test',
            },
          },
          jobId: 'job-42',
          requestId: 'request-17',
          runId: 'run-9',
        },
        functionId: 'documents-search-rebuild-v1',
        outcome: 'ok',
      }),
    ).toEqual({
      kind: 'job',
      name: 'job.documents-search-rebuild-v1',
      outcome: 'ok',
      correlation: {
        featureKey: 'documents',
        jobId: 'job-42',
        municipalityId: '00000000-0000-4000-8000-000000000001',
        requestId: 'request-17',
      },
    })
  })

  it('uses only a safe error type', () => {
    const error = new Error('private message')
    error.name = 'private@example.test'
    expect(
      jobOutcomeObservation({
        context: { runId: 'run-9' },
        error,
        functionId: 'sync',
        outcome: 'error',
      }).errorType,
    ).toBe('Error')
  })

  it('records operational freshness only on final middleware outcomes', () => {
    const runtime = {
      recordOperationOutcome: vi.fn(),
    }
    const operationalMetrics = {
      recordFunctionFailure: vi.fn(),
      recordFunctionSuccess: vi.fn(),
    }
    const MiddlewareClass = createJobsObservabilityMiddleware(
      runtime as never,
      operationalMetrics,
    )
    const middleware = new MiddlewareClass({} as never)
    const fn = { id: () => 'documents-search-periodic-rebuild-v1' }

    middleware.onRunComplete?.({ ctx: {}, fn } as never)
    middleware.onRunError?.({
      ctx: {},
      error: new Error('retry'),
      fn,
      isFinalAttempt: false,
    } as never)
    middleware.onRunError?.({
      ctx: {},
      error: new Error('final'),
      fn,
      isFinalAttempt: true,
    } as never)

    expect(operationalMetrics.recordFunctionSuccess).toHaveBeenCalledOnce()
    expect(operationalMetrics.recordFunctionFailure).toHaveBeenCalledOnce()
  })
})
