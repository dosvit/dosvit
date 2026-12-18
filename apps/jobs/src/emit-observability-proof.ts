import { testMunicipality } from '@dosvit/database/test-municipality'
import { startNodeObservability } from '@dosvit/observability'
import { trace } from '@opentelemetry/api'

import { jobsFunctionIds } from './function-ids'
import { createJobsObservabilityMiddleware } from './observability-middleware'

const identifierPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u

const readIdentifier = (index: number, name: string): string => {
  const value = process.argv[index]?.trim()
  if (!value || !identifierPattern.test(value)) {
    throw new Error(`${name} must be a safe telemetry identifier.`)
  }
  return value
}

if (process.env.DOSVIT_OTEL_ENABLED !== 'true') {
  throw new Error(
    'The jobs observability proof requires DOSVIT_OTEL_ENABLED=true.',
  )
}

const retryOnlyJobId = readIdentifier(2, 'retry-only job ID')
const finalFailureJobId = readIdentifier(3, 'final-failure job ID')
const proofOperationName = 'job.observability.proof'
const telemetry = startNodeObservability({
  serviceName: 'dosvit-jobs',
  serviceVersion: process.env.DOSVIT_JOBS_APP_VERSION ?? 'local-proof',
})
const MiddlewareClass = createJobsObservabilityMiddleware(telemetry)
const middleware = new MiddlewareClass({} as never)
const fn = { id: () => jobsFunctionIds.documentsPeriodicRebuild }
const event = {
  data: {
    municipalityId: testMunicipality.id,
    featureKey: 'documents',
    privateEmail: 'must-not-appear@example.test',
  },
}

let traceId: string | undefined
try {
  await telemetry.runOperation(
    {
      kind: 'job',
      name: proofOperationName,
      correlation: {
        featureKey: 'documents',
        jobId: finalFailureJobId,
        municipalityId: testMunicipality.id,
      },
    },
    async () => {
      traceId = trace.getActiveSpan()?.spanContext().traceId
      middleware.onRunError?.({
        ctx: { event, runId: retryOnlyJobId },
        error: new Error('private retry detail must not be exported'),
        fn,
        isFinalAttempt: false,
      } as never)
      middleware.onRunError?.({
        ctx: { event, runId: finalFailureJobId },
        error: new Error('private final detail must not be exported'),
        fn,
        isFinalAttempt: true,
      } as never)
    },
  )
} finally {
  await telemetry.shutdown()
}
if (!traceId) throw new Error('The jobs proof did not create an active span.')

console.info(
  JSON.stringify({
    event: 'jobs.observability.proof.emitted',
    finalFailureJobId,
    functionId: jobsFunctionIds.documentsPeriodicRebuild,
    proofOperationName,
    retryOnlyJobId,
    traceId,
  }),
)
