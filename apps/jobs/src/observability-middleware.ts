import {
  type ObservabilityRuntime,
  type OperationOutcomeObservation,
  sanitizeTelemetryCorrelation,
  withTelemetryCorrelation,
} from '@dosvit/observability'
import { Middleware } from 'inngest'
import { extendedTracesMiddleware } from 'inngest/experimental'
import type { JobsOperationalMetrics } from './operational-metrics'

type JobContext = {
  readonly event?: { readonly data?: unknown }
  readonly jobId?: string
  readonly requestId?: string
  readonly runId?: string
}

const eventData = (context: JobContext): Readonly<Record<string, unknown>> =>
  context.event?.data &&
  typeof context.event.data === 'object' &&
  !Array.isArray(context.event.data)
    ? (context.event.data as Readonly<Record<string, unknown>>)
    : {}

const safeErrorType = (error: Error): string =>
  /^[A-Za-z][A-Za-z0-9._-]{0,63}$/u.test(error.name) ? error.name : 'Error'

export const jobOperationName = (functionId: string): string => {
  const normalized = functionId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 119)
  return `job.${normalized || 'unknown'}`
}

const jobCorrelation = (context: JobContext) => {
  const data = eventData(context)
  const municipalityId =
    typeof data.municipalityId === 'string' ? data.municipalityId : undefined
  const featureKey =
    typeof data.featureKey === 'string' ? data.featureKey : undefined
  const jobId = context.jobId ?? context.runId
  return sanitizeTelemetryCorrelation({
    ...(context.requestId ? { requestId: context.requestId } : {}),
    ...(jobId ? { jobId } : {}),
    ...(municipalityId ? { municipalityId } : {}),
    ...(featureKey ? { featureKey } : {}),
  })
}

export const jobOutcomeObservation = (input: {
  readonly context: JobContext
  readonly error?: Error
  readonly functionId: string
  readonly outcome: 'ok' | 'error'
}): OperationOutcomeObservation => {
  const correlation = jobCorrelation(input.context)
  return {
    kind: 'job',
    name: jobOperationName(input.functionId),
    outcome: input.outcome,
    correlation,
    ...(input.error ? { errorType: safeErrorType(input.error) } : {}),
  }
}

export const createJobsObservabilityMiddleware = (
  runtime: ObservabilityRuntime,
  operationalMetrics?: JobsOperationalMetrics,
): Middleware.Class =>
  class JobsObservabilityMiddleware extends Middleware.BaseMiddleware {
    override readonly id = 'dosvit:observability'

    override wrapFunctionHandler(
      arg: Middleware.WrapFunctionHandlerArgs,
    ): Promise<unknown> {
      return withTelemetryCorrelation(jobCorrelation(arg.ctx), arg.next)
    }

    override onRunComplete(arg: Middleware.OnRunCompleteArgs): void {
      operationalMetrics?.recordFunctionSuccess(
        arg.fn.id(),
        arg.output,
        new Date(),
      )
      runtime.recordOperationOutcome(
        jobOutcomeObservation({
          context: arg.ctx,
          functionId: arg.fn.id(),
          outcome: 'ok',
        }),
      )
    }

    override onRunError(arg: Middleware.OnRunErrorArgs): void {
      if (!arg.isFinalAttempt) return
      operationalMetrics?.recordFunctionFailure(arg.fn.id(), new Date())
      runtime.recordOperationOutcome(
        jobOutcomeObservation({
          context: arg.ctx,
          error: arg.error,
          functionId: arg.fn.id(),
          outcome: 'error',
        }),
      )
    }
  }

/**
 * Inngest's published middleware declaration uses explicit `undefined` on
 * optional context fields, which conflicts with this workspace's
 * exactOptionalPropertyTypes setting. The runtime class implements the same
 * middleware protocol; keep the compatibility cast at this adapter boundary.
 */
export const createInngestExtendedTracingMiddleware = (): Middleware.Class =>
  extendedTracesMiddleware({
    behaviour: 'extendProvider',
  }) as unknown as Middleware.Class
