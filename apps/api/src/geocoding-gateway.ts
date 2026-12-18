import {
  createPhotonClient,
  type PhotonClient,
  type PhotonFetch,
  type PhotonLocationBias,
  type PhotonSuggestion,
  type PhotonUnavailableReason,
} from '@dosvit/geocoding-photon'

const defaultRequestsPerMinute = 120
const defaultTimeoutMs = 2_000
const defaultMaxConcurrentRequests = 8
const rateWindowMilliseconds = 60_000

type Environment = Readonly<Record<string, string | undefined>>

export type GeocodingGatewayUnavailableReason =
  | PhotonUnavailableReason
  | 'rate-limit'

export type GeocodingGatewayResult<Value> =
  | { readonly status: 'ok'; readonly value: Value }
  | {
      readonly status: 'unavailable'
      readonly reason: GeocodingGatewayUnavailableReason
    }

export type GeocodingGateway = {
  readonly search: (input: {
    readonly scope: string
    readonly query: string
    readonly limit: number
    readonly bias: PhotonLocationBias
  }) => Promise<GeocodingGatewayResult<readonly PhotonSuggestion[]>>
  readonly reverse: (input: {
    readonly scope: string
    readonly latitude: number
    readonly longitude: number
  }) => Promise<GeocodingGatewayResult<PhotonSuggestion | null>>
}

type ScopeUsage = {
  count: number
  windowStartedAt: number
}

export type GeocodingGatewayOptions = {
  readonly client: Pick<PhotonClient, 'search' | 'reverse'>
  readonly requestsPerMinute?: number
  readonly now?: () => number
}

const readInteger = (
  environment: Environment,
  name: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number => {
  const raw = environment[name]?.trim()
  if (!raw) return fallback
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer from ${minimum} to ${maximum}.`)
  }
  return value
}

/**
 * Applies one shared search/reverse budget per server-derived municipality
 * scope. The underlying Photon client independently caps global concurrency.
 */
export const createGeocodingGateway = (
  options: GeocodingGatewayOptions,
): GeocodingGateway => {
  const requestsPerMinute =
    options.requestsPerMinute ?? defaultRequestsPerMinute
  if (
    !Number.isSafeInteger(requestsPerMinute) ||
    requestsPerMinute < 1 ||
    requestsPerMinute > 10_000
  ) {
    throw new RangeError('Geocoding requestsPerMinute must be from 1 to 10000.')
  }
  const now = options.now ?? Date.now
  const usageByScope = new Map<string, ScopeUsage>()

  const consume = (scope: string): boolean => {
    const timestamp = now()
    const usage = usageByScope.get(scope)
    if (!usage || timestamp - usage.windowStartedAt >= rateWindowMilliseconds) {
      usageByScope.set(scope, { count: 1, windowStartedAt: timestamp })
      return true
    }
    if (usage.count >= requestsPerMinute) return false
    usage.count += 1
    return true
  }

  return {
    async search(input) {
      if (!consume(input.scope)) {
        return { status: 'unavailable', reason: 'rate-limit' }
      }
      return options.client.search({
        query: input.query,
        limit: input.limit,
        bias: input.bias,
      })
    },

    async reverse(input) {
      if (!consume(input.scope)) {
        return { status: 'unavailable', reason: 'rate-limit' }
      }
      return options.client.reverse({
        latitude: input.latitude,
        longitude: input.longitude,
      })
    },
  }
}

const geocodingConfigurationNames = [
  'DOSVIT_PHOTON_URL',
  'DOSVIT_PHOTON_TIMEOUT_MS',
  'DOSVIT_PHOTON_MAX_CONCURRENT_REQUESTS',
  'DOSVIT_GEOCODING_REQUESTS_PER_MINUTE',
] as const

export const createOptionalGeocodingGateway = (
  environment: Environment,
  dependencies: {
    readonly fetch?: PhotonFetch
    readonly now?: () => number
  } = {},
): GeocodingGateway | undefined => {
  const configured = geocodingConfigurationNames.some((name) =>
    Boolean(environment[name]?.trim()),
  )
  if (!configured) return undefined

  const baseUrl = environment.DOSVIT_PHOTON_URL?.trim()
  if (!baseUrl) {
    throw new Error(
      'DOSVIT_PHOTON_URL is required when geocoding is configured.',
    )
  }
  const timeoutMs = readInteger(
    environment,
    'DOSVIT_PHOTON_TIMEOUT_MS',
    defaultTimeoutMs,
    100,
    30_000,
  )
  const maxConcurrentRequests = readInteger(
    environment,
    'DOSVIT_PHOTON_MAX_CONCURRENT_REQUESTS',
    defaultMaxConcurrentRequests,
    1,
    64,
  )
  const requestsPerMinute = readInteger(
    environment,
    'DOSVIT_GEOCODING_REQUESTS_PER_MINUTE',
    defaultRequestsPerMinute,
    1,
    10_000,
  )

  return createGeocodingGateway({
    client: createPhotonClient({
      baseUrl,
      timeoutMs,
      maxConcurrentRequests,
      ...(dependencies.fetch ? { fetch: dependencies.fetch } : {}),
    }),
    requestsPerMinute,
    ...(dependencies.now ? { now: dependencies.now } : {}),
  })
}
