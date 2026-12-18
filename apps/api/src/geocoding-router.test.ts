import type { MunicipalityProfile } from '@dosvit/contracts/municipality-profile'
import type { PhotonSuggestion } from '@dosvit/geocoding-photon'
import { call } from '@orpc/server'
import { describe, expect, it, vi } from 'vitest'

import type { GeocodingGateway } from './geocoding-gateway'
import {
  type GeocodingServerContext,
  geocodingRouter,
} from './geocoding-router'

const profile: MunicipalityProfile = {
  municipalityId: '00000000-0000-4000-8000-000000000001',
  name: 'Тестова громада',
  shortName: 'Тестова',
  description: 'Вигадана громада для тестів.',
  email: 'hromada@example.test',
  phone: '+380 44 000 00 00',
  addressLine: 'вул. Тестова, 1, м. Тестове',
  latitude: 49.8397,
  longitude: 24.0297,
  regionName: 'Неіснуюча область (тестові дані)',
  administrativeCenterName: 'Вигаданий адміністративний центр',
  edrpou: '00000000',
  koatuu: '0000000000',
  contactsTitle: 'Тестової громади',
  contactsEnabled: true,
  hotlineDescription: null,
  hotlineContacts: [],
  officeHours: [],
  socialLinks: {
    facebook: null,
    twitter: null,
    youtube: null,
    instagram: null,
  },
  chief: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const sourceSuggestion: PhotonSuggestion = {
  provider: 'photon',
  providerReference: 'osm:W:123',
  label: 'вул. Шевченка, 7, Львів, Україна',
  latitude: 49.841,
  longitude: 24.031,
  address: {
    name: 'Шевченка, 7',
    street: 'Шевченка',
    houseNumber: '7',
    postcode: '79000',
    district: 'Галицький район',
    city: 'Львів',
    county: 'Львівський район',
    region: 'Львівська область',
    country: 'Україна',
    countryCode: 'UA',
  },
}

const context = (
  gateway: GeocodingGateway | undefined,
  municipalityId = profile.municipalityId,
): GeocodingServerContext => ({
  municipality: { id: municipalityId },
  municipalityProfileRepository: { get: async () => profile },
  ...(gateway ? { geocodingGateway: gateway } : {}),
})

describe('geocoding router', () => {
  it('keeps anonymous Ukrainian search public and derives municipality bias server-side', async () => {
    const search = vi.fn(async () => ({
      status: 'ok' as const,
      value: [sourceSuggestion],
    }))
    const requestContext = context({
      search,
      reverse: vi.fn(async () => ({ status: 'ok' as const, value: null })),
    })

    await expect(
      call(
        geocodingRouter.search,
        { query: '  вулиця Шевченка 7  ', limit: 4 },
        { context: requestContext },
      ),
    ).resolves.toEqual({
      status: 'ok',
      query: 'вулиця Шевченка 7',
      suggestions: [
        {
          reference: 'osm:W:123',
          displayLabel: 'вул. Шевченка, 7, Львів, Україна',
          country: 'Україна',
          countryCode: 'UA',
          region: 'Львівська область',
          district: 'Галицький район',
          locality: 'Львів',
          street: 'Шевченка',
          building: '7',
          postcode: '79000',
          latitude: 49.841,
          longitude: 24.031,
        },
      ],
      manualEntry: {
        kind: 'manual-entry',
        displayLabel: 'вулиця Шевченка 7',
      },
    })
    expect(search).toHaveBeenCalledWith({
      scope: profile.municipalityId,
      query: 'вулиця Шевченка 7',
      limit: 4,
      bias: {
        latitude: profile.latitude,
        longitude: profile.longitude,
        zoom: 12,
        prominenceScale: 0.2,
      },
    })
  })

  it('uses a distinct server-derived scope for another municipality', async () => {
    const search = vi.fn(async () => ({
      status: 'ok' as const,
      value: [] as readonly PhotonSuggestion[],
    }))
    const gateway: GeocodingGateway = {
      search,
      reverse: vi.fn(async () => ({ status: 'ok' as const, value: null })),
    }
    await call(
      geocodingRouter.search,
      { query: 'Центральна 2' },
      {
        context: context(gateway, '00000000-0000-4000-8000-000000000099'),
      },
    )
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: '00000000-0000-4000-8000-000000000099',
      }),
    )
  })

  it('collapses provider timeout details into an explicit manual-entry fallback', async () => {
    const gateway: GeocodingGateway = {
      search: vi.fn(async () => ({
        status: 'unavailable' as const,
        reason: 'timeout' as const,
      })),
      reverse: vi.fn(async () => ({
        status: 'unavailable' as const,
        reason: 'timeout' as const,
      })),
    }

    await expect(
      call(
        geocodingRouter.search,
        { query: 'Соборна 10' },
        { context: context(gateway) },
      ),
    ).resolves.toEqual({
      status: 'unavailable',
      query: 'Соборна 10',
      manualEntry: { kind: 'manual-entry', displayLabel: 'Соборна 10' },
    })
    await expect(
      call(
        geocodingRouter.reverse,
        { latitude: 49.84, longitude: 24.03 },
        { context: context(gateway) },
      ),
    ).resolves.toEqual({
      status: 'unavailable',
      manualEntry: { kind: 'manual-entry', displayLabel: null },
    })
  })

  it('keeps manual entry usable when the municipality rate budget is exhausted', async () => {
    const gateway: GeocodingGateway = {
      search: vi.fn(async () => ({
        status: 'unavailable' as const,
        reason: 'rate-limit' as const,
      })),
      reverse: vi.fn(async () => ({
        status: 'unavailable' as const,
        reason: 'rate-limit' as const,
      })),
    }

    await expect(
      call(
        geocodingRouter.search,
        { query: 'Григорія Сковороди 1' },
        { context: context(gateway) },
      ),
    ).resolves.toEqual({
      status: 'unavailable',
      query: 'Григорія Сковороди 1',
      manualEntry: {
        kind: 'manual-entry',
        displayLabel: 'Григорія Сковороди 1',
      },
    })
  })

  it('degrades safely when Photon is not configured', async () => {
    await expect(
      call(
        geocodingRouter.search,
        { query: 'Соборна 10' },
        { context: context(undefined) },
      ),
    ).resolves.toMatchObject({
      status: 'unavailable',
      manualEntry: { kind: 'manual-entry' },
    })
  })
})
