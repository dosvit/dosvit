import type { GeocodingSuggestion } from '@dosvit/contracts/geocoding'
import { describe, expect, it } from 'vitest'

import {
  createMemberAddressDraft,
  editMemberAddressField,
  selectMemberAddressSuggestion,
  toMemberProfileAddressWrite,
} from './member-address'

const suggestion: GeocodingSuggestion = {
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
}

describe('member address draft', () => {
  it('turns a normalized suggestion into a geocoded profile address', () => {
    const selected = selectMemberAddressSuggestion(
      createMemberAddressDraft(null),
      suggestion,
    )
    expect(toMemberProfileAddressWrite(selected)).toMatchObject({
      provider: 'photon',
      providerPlaceId: 'osm:W:123',
      locality: 'Львів',
      street: 'Шевченка',
      building: '7',
      latitude: 49.841,
      longitude: 24.031,
    })
  })

  it('clears stale geocoder identity and precision after a manual edit', () => {
    const selected = selectMemberAddressSuggestion(
      createMemberAddressDraft(null),
      suggestion,
    )
    const edited = editMemberAddressField(selected, 'building', '9-А')
    expect(toMemberProfileAddressWrite(edited)).toMatchObject({
      provider: 'manual',
      providerPlaceId: null,
      displayLabel: 'Львів, Шевченка, 9-А, 79000',
      latitude: null,
      longitude: null,
    })
  })

  it('keeps an untouched geocoded address and omits a disabled address', () => {
    const existing = createMemberAddressDraft({
      provider: 'photon',
      providerPlaceId: suggestion.reference,
      displayLabel: suggestion.displayLabel,
      country: suggestion.country,
      countryCode: suggestion.countryCode,
      region: suggestion.region,
      district: suggestion.district,
      locality: suggestion.locality,
      street: suggestion.street,
      building: suggestion.building,
      apartment: null,
      postcode: suggestion.postcode,
      latitude: suggestion.latitude,
      longitude: suggestion.longitude,
      territorialUnitId: null,
    })
    expect(toMemberProfileAddressWrite(existing)).toMatchObject({
      provider: 'photon',
      providerPlaceId: 'osm:W:123',
    })
    expect(
      toMemberProfileAddressWrite({ ...existing, enabled: false }),
    ).toBeNull()
  })
})
