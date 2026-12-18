import { z } from 'zod'

const defaultTimeoutMs = 2_000
const defaultMaxConcurrentRequests = 8
const maximumResponseBytes = 1_000_000

const pointSchema = z
  .object({
    type: z.literal('Point'),
    coordinates: z.tuple([
      z.number().finite().min(-180).max(180),
      z.number().finite().min(-90).max(90),
    ]),
  })
  .strict()

const optionalProperty = z.string().trim().min(1).optional()
const photonFeatureSchema = z
  .object({
    type: z.literal('Feature'),
    geometry: pointSchema,
    properties: z
      .object({
        name: optionalProperty,
        street: optionalProperty,
        housenumber: optionalProperty,
        postcode: optionalProperty,
        district: optionalProperty,
        city: optionalProperty,
        county: optionalProperty,
        state: optionalProperty,
        country: optionalProperty,
        countrycode: optionalProperty,
        osm_type: optionalProperty,
        osm_id: z
          .union([z.number().int(), z.string().trim().min(1)])
          .optional(),
      })
      .loose(),
  })
  .strict()

const photonCollectionSchema = z
  .object({
    type: z.literal('FeatureCollection').optional(),
    features: z.array(photonFeatureSchema).max(100),
  })
  .loose()

type PhotonFeature = z.infer<typeof photonFeatureSchema>

export type PhotonUnavailableReason =
  | 'busy'
  | 'timeout'
  | 'network'
  | 'upstream'
  | 'invalid-response'

export type PhotonResult<Value> =
  | {
      readonly status: 'ok'
      readonly value: Value
    }
  | {
      readonly status: 'unavailable'
      readonly reason: PhotonUnavailableReason
    }

export type PhotonAddress = {
  readonly name: string | null
  readonly street: string | null
  readonly houseNumber: string | null
  readonly postcode: string | null
  readonly district: string | null
  readonly city: string | null
  readonly county: string | null
  readonly region: string | null
  readonly country: string | null
  readonly countryCode: string | null
}

export type PhotonSuggestion = {
  readonly provider: 'photon'
  readonly providerReference: string | null
  readonly label: string
  readonly latitude: number
  readonly longitude: number
  readonly address: PhotonAddress
}

export type PhotonBoundingBox = {
  readonly minimumLongitude: number
  readonly minimumLatitude: number
  readonly maximumLongitude: number
  readonly maximumLatitude: number
}

export type PhotonLocationBias = {
  readonly latitude: number
  readonly longitude: number
  readonly zoom?: number
  readonly prominenceScale?: number
  readonly boundingBox?: PhotonBoundingBox
}

export type PhotonSearchInput = {
  readonly query: string
  readonly limit?: number
  readonly bias?: PhotonLocationBias
}

export type PhotonReverseInput = {
  readonly latitude: number
  readonly longitude: number
  readonly radiusKilometers?: number
}

export type PhotonHealth = {
  readonly dataUpdatedAt: string | null
}

export type PhotonFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>

export type PhotonClientOptions = {
  readonly baseUrl: string
  readonly timeoutMs?: number
  readonly maxConcurrentRequests?: number
  readonly fetch?: PhotonFetch
}

const assertFiniteRange = (
  value: number,
  minimum: number,
  maximum: number,
  field: string,
): void => {
  if (!Number.isFinite(value) || value < minimum || value > maximum) {
    throw new RangeError(`${field} must be between ${minimum} and ${maximum}.`)
  }
}

const parseBaseUrl = (rawUrl: string): URL => {
  const url = new URL(rawUrl)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'Photon baseUrl must be an HTTP(S) URL without credentials, query, or fragment.',
    )
  }
  url.pathname = url.pathname.replace(/\/+$/u, '')
  return url
}

const createEndpoint = (baseUrl: URL, pathname: string): URL => {
  const endpoint = new URL(baseUrl)
  endpoint.pathname = `${baseUrl.pathname}${pathname}`.replace(/\/{2,}/gu, '/')
  endpoint.search = ''
  endpoint.hash = ''
  return endpoint
}

const assertBias = (bias: PhotonLocationBias): void => {
  assertFiniteRange(bias.latitude, -90, 90, 'Bias latitude')
  assertFiniteRange(bias.longitude, -180, 180, 'Bias longitude')
  if (bias.zoom !== undefined) {
    assertFiniteRange(bias.zoom, 0, 20, 'Bias zoom')
  }
  if (bias.prominenceScale !== undefined) {
    assertFiniteRange(bias.prominenceScale, 0, 1, 'Bias prominence scale')
  }
  const box = bias.boundingBox
  if (!box) {
    return
  }
  assertFiniteRange(box.minimumLongitude, -180, 180, 'Minimum longitude')
  assertFiniteRange(box.maximumLongitude, -180, 180, 'Maximum longitude')
  assertFiniteRange(box.minimumLatitude, -90, 90, 'Minimum latitude')
  assertFiniteRange(box.maximumLatitude, -90, 90, 'Maximum latitude')
  if (
    box.minimumLongitude >= box.maximumLongitude ||
    box.minimumLatitude >= box.maximumLatitude
  ) {
    throw new RangeError('Photon bounding box minimums must precede maximums.')
  }
}

const valueOrNull = (value: string | undefined): string | null => value ?? null

const buildLabel = (properties: PhotonFeature['properties']): string => {
  const streetAddress = [properties.street, properties.housenumber]
    .filter((value): value is string => Boolean(value))
    .join(', ')
  const candidates = [
    properties.name,
    streetAddress || undefined,
    properties.postcode,
    properties.district,
    properties.city,
    properties.county,
    properties.state,
    properties.country,
  ]
  const seen = new Set<string>()
  const parts: string[] = []
  for (const candidate of candidates) {
    const normalized = candidate?.trim().toLocaleLowerCase('uk-UA')
    if (!candidate || !normalized || seen.has(normalized)) {
      continue
    }
    seen.add(normalized)
    parts.push(candidate)
  }
  return parts.join(', ')
}

const toSuggestion = (feature: PhotonFeature): PhotonSuggestion => {
  const [longitude, latitude] = feature.geometry.coordinates
  const properties = feature.properties
  const providerReference =
    properties.osm_type && properties.osm_id !== undefined
      ? `osm:${properties.osm_type}:${properties.osm_id}`
      : null
  const label = buildLabel(properties)
  if (!label) {
    throw new Error('Photon feature has no presentable address fields.')
  }

  return {
    provider: 'photon',
    providerReference,
    label,
    latitude,
    longitude,
    address: {
      name: valueOrNull(properties.name),
      street: valueOrNull(properties.street),
      houseNumber: valueOrNull(properties.housenumber),
      postcode: valueOrNull(properties.postcode),
      district: valueOrNull(properties.district),
      city: valueOrNull(properties.city),
      county: valueOrNull(properties.county),
      region: valueOrNull(properties.state),
      country: valueOrNull(properties.country),
      countryCode: properties.countrycode?.toUpperCase() ?? null,
    },
  }
}

const readBoundedJson = async (response: Response): Promise<unknown> => {
  const text = await response.text()
  if (text.length > maximumResponseBytes) {
    throw new Error('Photon response exceeds the accepted size.')
  }
  return JSON.parse(text) as unknown
}

export const createPhotonClient = (options: PhotonClientOptions) => {
  const baseUrl = parseBaseUrl(options.baseUrl)
  const timeoutMs = options.timeoutMs ?? defaultTimeoutMs
  const maxConcurrentRequests =
    options.maxConcurrentRequests ?? defaultMaxConcurrentRequests
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30_000) {
    throw new RangeError(
      'Photon timeoutMs must be an integer from 100 to 30000.',
    )
  }
  if (
    !Number.isInteger(maxConcurrentRequests) ||
    maxConcurrentRequests < 1 ||
    maxConcurrentRequests > 64
  ) {
    throw new RangeError(
      'Photon maxConcurrentRequests must be an integer from 1 to 64.',
    )
  }

  const requestFetch = options.fetch ?? fetch
  let activeRequests = 0

  const request = async (
    pathname: string,
    search: URLSearchParams,
  ): Promise<PhotonResult<unknown>> => {
    if (activeRequests >= maxConcurrentRequests) {
      return { status: 'unavailable', reason: 'busy' }
    }
    activeRequests += 1
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeoutMs)

    try {
      const endpoint = createEndpoint(baseUrl, pathname)
      endpoint.search = search.toString()
      const response = await requestFetch(endpoint, {
        headers: {
          accept: 'application/json',
          'accept-language': 'uk',
        },
        signal: controller.signal,
      })
      if (!response.ok) {
        return { status: 'unavailable', reason: 'upstream' }
      }
      try {
        return { status: 'ok', value: await readBoundedJson(response) }
      } catch {
        return { status: 'unavailable', reason: 'invalid-response' }
      }
    } catch {
      return {
        status: 'unavailable',
        reason: controller.signal.aborted ? 'timeout' : 'network',
      }
    } finally {
      clearTimeout(timeout)
      activeRequests -= 1
    }
  }

  const parseSuggestions = (
    result: PhotonResult<unknown>,
  ): PhotonResult<readonly PhotonSuggestion[]> => {
    if (result.status === 'unavailable') {
      return result
    }
    const parsed = photonCollectionSchema.safeParse(result.value)
    if (!parsed.success) {
      return { status: 'unavailable', reason: 'invalid-response' }
    }
    try {
      return {
        status: 'ok',
        value: parsed.data.features.map(toSuggestion),
      }
    } catch {
      return { status: 'unavailable', reason: 'invalid-response' }
    }
  }

  return {
    async search(
      input: PhotonSearchInput,
    ): Promise<PhotonResult<readonly PhotonSuggestion[]>> {
      const query = input.query.trim()
      if (query.length < 2 || query.length > 200) {
        throw new RangeError('Photon query must contain 2 to 200 characters.')
      }
      const limit = input.limit ?? 8
      if (!Number.isInteger(limit) || limit < 1 || limit > 10) {
        throw new RangeError('Photon search limit must be from 1 to 10.')
      }

      const search = new URLSearchParams({
        q: query,
        limit: String(limit),
        lang: 'uk',
        countrycode: 'UA',
      })
      if (input.bias) {
        assertBias(input.bias)
        search.set('lat', String(input.bias.latitude))
        search.set('lon', String(input.bias.longitude))
        search.set('zoom', String(input.bias.zoom ?? 12))
        search.set(
          'location_bias_scale',
          String(input.bias.prominenceScale ?? 0.2),
        )
        const box = input.bias.boundingBox
        if (box) {
          search.set(
            'bbox',
            [
              box.minimumLongitude,
              box.minimumLatitude,
              box.maximumLongitude,
              box.maximumLatitude,
            ].join(','),
          )
        }
      }

      return parseSuggestions(await request('/api', search))
    },

    async reverse(
      input: PhotonReverseInput,
    ): Promise<PhotonResult<PhotonSuggestion | null>> {
      assertFiniteRange(input.latitude, -90, 90, 'Latitude')
      assertFiniteRange(input.longitude, -180, 180, 'Longitude')
      const radius = input.radiusKilometers ?? 2
      assertFiniteRange(radius, 0, 50, 'Reverse radius')
      const search = new URLSearchParams({
        lat: String(input.latitude),
        lon: String(input.longitude),
        radius: String(radius),
        limit: '1',
        lang: 'uk',
      })
      const suggestions = parseSuggestions(await request('/reverse', search))
      if (suggestions.status === 'unavailable') {
        return suggestions
      }
      return {
        status: 'ok',
        value: suggestions.value[0] ?? null,
      }
    },

    async health(): Promise<PhotonResult<PhotonHealth>> {
      const result = await request('/status', new URLSearchParams())
      if (
        result.status === 'unavailable' ||
        typeof result.value !== 'object' ||
        result.value === null ||
        Array.isArray(result.value)
      ) {
        return result.status === 'unavailable'
          ? result
          : { status: 'unavailable', reason: 'invalid-response' }
      }
      const status = result.value as Record<string, unknown>
      const dataUpdatedAt =
        typeof status.last_updated === 'string'
          ? status.last_updated
          : typeof status.last_update === 'string'
            ? status.last_update
            : null
      return {
        status: 'ok',
        value: { dataUpdatedAt },
      }
    },
  }
}

export type PhotonClient = ReturnType<typeof createPhotonClient>
