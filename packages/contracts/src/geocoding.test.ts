import { describe, expect, it } from 'vitest'

import {
  geocodingSearchInputSchema,
  geocodingSearchOutputSchema,
  geocodingSuggestionSchema,
} from './geocoding'

const suggestion = {
  reference: 'osm:W:123',
  displayLabel: 'вул. Хрещатик, 1, Київ, Україна',
  country: 'Україна',
  countryCode: 'UA',
  region: 'Київ',
  district: null,
  locality: 'Київ',
  street: 'Хрещатик',
  building: '1',
  postcode: '01001',
  latitude: 50.4501,
  longitude: 30.5234,
}

describe('geocoding contract', () => {
  it('normalizes a bounded Ukrainian query without accepting server policy', () => {
    expect(
      geocodingSearchInputSchema.parse({ query: '  вулиця Шевченка 7  ' }),
    ).toEqual({ query: 'вулиця Шевченка 7', limit: 5 })
    expect(
      geocodingSearchInputSchema.safeParse({
        query: 'вулиця Шевченка 7',
        latitude: 49.84,
        provider: 'photon',
      }).success,
    ).toBe(false)
  })

  it('keeps suggestions provider-neutral and bounded', () => {
    expect(geocodingSuggestionSchema.parse(suggestion)).toEqual(suggestion)
    expect(
      geocodingSuggestionSchema.safeParse({
        ...suggestion,
        provider: 'photon',
      }).success,
    ).toBe(false)
  })

  it('makes manual entry explicit for success and outage results', () => {
    expect(
      geocodingSearchOutputSchema.parse({
        status: 'ok',
        query: 'Хрещатик 1',
        suggestions: [suggestion],
        manualEntry: {
          kind: 'manual-entry',
          displayLabel: 'Хрещатик 1',
        },
      }).manualEntry.kind,
    ).toBe('manual-entry')

    expect(
      geocodingSearchOutputSchema.parse({
        status: 'unavailable',
        query: 'Хрещатик 1',
        manualEntry: {
          kind: 'manual-entry',
          displayLabel: 'Хрещатик 1',
        },
      }),
    ).toMatchObject({ status: 'unavailable' })
  })
})
