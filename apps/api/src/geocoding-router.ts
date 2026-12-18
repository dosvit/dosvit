import type { GeocodingSuggestion } from '@dosvit/contracts/geocoding'
import { geocodingContract } from '@dosvit/contracts/geocoding'
import type { PhotonSuggestion } from '@dosvit/geocoding-photon'
import type { MunicipalityProfileRepository } from '@dosvit/municipality-profile/server'
import { implement } from '@orpc/server'

import type { GeocodingGateway } from './geocoding-gateway'

export type GeocodingServerContext = {
  readonly municipality: {
    readonly id: string
  }
  readonly municipalityProfileRepository: Pick<
    MunicipalityProfileRepository,
    'get'
  >
  readonly geocodingGateway?: GeocodingGateway
}

const os = implement(geocodingContract).$context<GeocodingServerContext>()

const manualEntry = (displayLabel: string | null) => ({
  kind: 'manual-entry' as const,
  displayLabel,
})

const toSuggestion = (source: PhotonSuggestion): GeocodingSuggestion => ({
  reference: source.providerReference,
  displayLabel: source.label,
  country: source.address.country,
  countryCode: source.address.countryCode,
  region: source.address.region,
  district: source.address.district ?? source.address.county,
  locality:
    source.address.city ??
    (source.address.street === null ? source.address.name : null) ??
    source.address.county,
  street:
    source.address.street ??
    (source.address.city !== null && source.address.name !== source.address.city
      ? source.address.name
      : null),
  building: source.address.houseNumber,
  postcode: source.address.postcode,
  latitude: source.latitude,
  longitude: source.longitude,
})

export const geocodingRouter = os.router({
  search: os.search.handler(async ({ context, input }) => {
    const fallback = manualEntry(input.query)
    if (!context.geocodingGateway) {
      return {
        status: 'unavailable',
        query: input.query,
        manualEntry: fallback,
      }
    }
    const profile = await context.municipalityProfileRepository.get()
    if (!profile) {
      return {
        status: 'unavailable',
        query: input.query,
        manualEntry: fallback,
      }
    }
    const result = await context.geocodingGateway.search({
      scope: context.municipality.id,
      query: input.query,
      limit: input.limit,
      bias: {
        latitude: profile.latitude,
        longitude: profile.longitude,
        zoom: 12,
        prominenceScale: 0.2,
      },
    })
    if (result.status === 'unavailable') {
      return {
        status: 'unavailable',
        query: input.query,
        manualEntry: fallback,
      }
    }
    return {
      status: 'ok',
      query: input.query,
      suggestions: result.value.map(toSuggestion),
      manualEntry: fallback,
    }
  }),

  reverse: os.reverse.handler(async ({ context, input }) => {
    const fallback = manualEntry(null)
    if (!context.geocodingGateway) {
      return { status: 'unavailable', manualEntry: fallback }
    }
    const result = await context.geocodingGateway.reverse({
      scope: context.municipality.id,
      latitude: input.latitude,
      longitude: input.longitude,
    })
    if (result.status === 'unavailable') {
      return { status: 'unavailable', manualEntry: fallback }
    }
    return {
      status: 'ok',
      suggestion: result.value ? toSuggestion(result.value) : null,
      manualEntry: fallback,
    }
  }),
})
