import type { MunicipalityProfileUpdate } from '@dosvit/contracts/municipality-profile'

const nullableText = (value: string | null): string | null => {
  const trimmed = value?.trim() ?? ''
  return trimmed ? trimmed : null
}

/**
 * Builds the update candidate from form state without carrying Vue proxies into
 * the API boundary. Native structuredClone cannot clone reactive Proxy values.
 */
export function normalizeMunicipalityProfileDraft(
  draft: Readonly<MunicipalityProfileUpdate>,
): MunicipalityProfileUpdate {
  return {
    name: draft.name,
    shortName: draft.shortName,
    description: draft.description,
    email: draft.email,
    phone: draft.phone,
    addressLine: draft.addressLine,
    latitude: draft.latitude,
    longitude: draft.longitude,
    regionName: nullableText(draft.regionName),
    administrativeCenterName: nullableText(draft.administrativeCenterName),
    edrpou: nullableText(draft.edrpou),
    koatuu: nullableText(draft.koatuu),
    contactsTitle: draft.contactsTitle,
    contactsEnabled: draft.contactsEnabled,
    hotlineDescription: nullableText(draft.hotlineDescription),
    hotlineContacts: draft.hotlineContacts.map((contact, index) => ({
      ...(contact.id === undefined ? {} : { id: contact.id }),
      phone: contact.phone,
      comment: nullableText(contact.comment),
      sortOrder: (index + 1) * 10,
    })),
    officeHours: draft.officeHours.map((entry, index) => ({
      ...(entry.id === undefined ? {} : { id: entry.id }),
      days: entry.days,
      workHours: entry.workHours,
      breakHours: nullableText(entry.breakHours),
      sortOrder: (index + 1) * 10,
    })),
    socialLinks: {
      facebook: nullableText(draft.socialLinks.facebook),
      twitter: nullableText(draft.socialLinks.twitter),
      youtube: nullableText(draft.socialLinks.youtube),
      instagram: nullableText(draft.socialLinks.instagram),
    },
  }
}
