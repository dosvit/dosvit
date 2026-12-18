import type { ServerRequestObservation } from '@dosvit/observability'
import type { H3Event } from 'h3'

const contextKey = 'dosvitObservability'

export const setServerRequestObservation = (
  event: H3Event,
  observation: ServerRequestObservation,
): void => {
  event.context[contextKey] = observation
}

export const getServerRequestObservation = (
  event: H3Event,
): ServerRequestObservation | undefined =>
  event.context[contextKey] as ServerRequestObservation | undefined

export const getForwardedObservabilityHeaders = (
  event: H3Event,
): Readonly<Record<string, string>> => {
  const observation = getServerRequestObservation(event)
  return observation
    ? {
        'x-request-id': observation.requestId,
        ...(observation.traceparent
          ? { traceparent: observation.traceparent }
          : {}),
      }
    : {}
}
