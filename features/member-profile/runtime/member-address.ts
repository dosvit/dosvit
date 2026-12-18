import type { GeocodingSuggestion } from '@dosvit/contracts/geocoding'
import type {
  MemberProfileAddress,
  MemberProfileAddressWrite,
} from '@dosvit/contracts/member-profile'

export type MemberAddressDraft = {
  enabled: boolean
  displayLabel: string
  provider: 'photon' | 'manual'
  providerPlaceId: string | null
  country: string | null
  countryCode: string | null
  region: string | null
  district: string | null
  locality: string
  street: string
  building: string
  apartment: string
  postcode: string
  latitude: number | null
  longitude: number | null
}

export type EditableMemberAddressField =
  | 'locality'
  | 'street'
  | 'building'
  | 'apartment'
  | 'postcode'

const manualDisplayLabel = (address: MemberAddressDraft): string =>
  [
    address.locality.trim(),
    address.street.trim(),
    address.building.trim(),
    address.apartment.trim() ? `кв. ${address.apartment.trim()}` : '',
    address.postcode.trim(),
  ]
    .filter(Boolean)
    .join(', ')

export const createMemberAddressDraft = (
  address: MemberProfileAddress | null,
): MemberAddressDraft => ({
  enabled: address !== null,
  displayLabel: address?.displayLabel ?? '',
  provider: address?.provider === 'photon' ? 'photon' : 'manual',
  providerPlaceId: address?.providerPlaceId ?? null,
  country: address?.country ?? 'Україна',
  countryCode: address?.countryCode ?? 'UA',
  region: address?.region ?? null,
  district: address?.district ?? null,
  locality: address?.locality ?? '',
  street: address?.street ?? '',
  building: address?.building ?? '',
  apartment: address?.apartment ?? '',
  postcode: address?.postcode ?? '',
  latitude: address?.latitude ?? null,
  longitude: address?.longitude ?? null,
})

export const selectMemberAddressSuggestion = (
  current: MemberAddressDraft,
  suggestion: GeocodingSuggestion,
): MemberAddressDraft => ({
  enabled: true,
  displayLabel: suggestion.displayLabel,
  provider: 'photon',
  providerPlaceId: suggestion.reference,
  country: suggestion.country,
  countryCode: suggestion.countryCode,
  region: suggestion.region,
  district: suggestion.district,
  locality: suggestion.locality ?? '',
  street: suggestion.street ?? '',
  building: suggestion.building ?? '',
  apartment: current.apartment,
  postcode: suggestion.postcode ?? '',
  latitude: suggestion.latitude,
  longitude: suggestion.longitude,
})

export const editMemberAddressField = (
  current: MemberAddressDraft,
  field: EditableMemberAddressField,
  value: string,
): MemberAddressDraft => {
  const edited = {
    ...current,
    [field]: value,
    provider: 'manual' as const,
    providerPlaceId: null,
    latitude: null,
    longitude: null,
  }
  return { ...edited, displayLabel: manualDisplayLabel(edited) }
}

export const useManualMemberAddress = (
  current: MemberAddressDraft,
): MemberAddressDraft => {
  const manual = {
    ...current,
    provider: 'manual' as const,
    providerPlaceId: null,
    latitude: null,
    longitude: null,
  }
  return { ...manual, displayLabel: manualDisplayLabel(manual) }
}

export const toMemberProfileAddressWrite = (
  address: MemberAddressDraft,
): MemberProfileAddressWrite | null =>
  address.enabled
    ? {
        displayLabel:
          address.provider === 'photon'
            ? address.displayLabel
            : manualDisplayLabel(address),
        provider: address.provider,
        providerPlaceId: address.providerPlaceId,
        country: address.country,
        countryCode: address.countryCode,
        region: address.region,
        district: address.district,
        locality: address.locality.trim() || null,
        street: address.street.trim() || null,
        building: address.building.trim() || null,
        apartment: address.apartment.trim() || null,
        postcode: address.postcode.trim() || null,
        latitude: address.latitude,
        longitude: address.longitude,
        territorialUnitId: null,
      }
    : null
