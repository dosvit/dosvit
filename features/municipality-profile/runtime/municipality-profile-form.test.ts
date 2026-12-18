import {
  type MunicipalityProfileUpdate,
  municipalityProfileUpdateSchema,
} from '@dosvit/contracts/municipality-profile'
import { describe, expect, it } from 'vitest'
import { isReactive, reactive } from 'vue'

import { normalizeMunicipalityProfileDraft } from './municipality-profile-form'

const validDraft = {
  name: 'Тестова громада',
  shortName: 'Тестова',
  description: 'Опис громади',
  email: 'office@example.test',
  phone: '+380 44 000 00 00',
  addressLine: 'вул. Тестова, 1',
  latitude: 50.45,
  longitude: 30.52,
  regionName: '  Київська область  ',
  administrativeCenterName: '  ',
  edrpou: '12345678',
  koatuu: '  ',
  contactsTitle: 'Контакти',
  contactsEnabled: true,
  hotlineDescription: '',
  hotlineContacts: [
    {
      id: 'a7000000-0000-4000-8000-000000000001',
      phone: '+380 44 000 00 01',
      comment: '  Чергова лінія  ',
      sortOrder: 90,
    },
    {
      phone: '+380 44 000 00 02',
      comment: '',
      sortOrder: 80,
    },
  ],
  officeHours: [
    {
      id: 'a7000000-0000-4000-8000-000000000002',
      days: 'Понеділок — пʼятниця',
      workHours: '09:00–18:00',
      breakHours: '  ',
      sortOrder: 90,
    },
  ],
  socialLinks: {
    facebook: '  https://example.test/community  ',
    twitter: '',
    youtube: null,
    instagram: '  ',
  },
} satisfies MunicipalityProfileUpdate

describe('municipality profile form model', () => {
  it('turns a reactive draft into a plain, contract-safe update candidate', () => {
    const draft = reactive(validDraft)
    expect(isReactive(draft)).toBe(true)

    const normalized = normalizeMunicipalityProfileDraft(draft)

    expect(() => structuredClone(normalized)).not.toThrow()
    expect(municipalityProfileUpdateSchema.parse(normalized)).toEqual({
      ...normalized,
      email: 'office@example.test',
      regionName: 'Київська область',
      hotlineContacts: [
        {
          id: 'a7000000-0000-4000-8000-000000000001',
          phone: '+380 44 000 00 01',
          comment: 'Чергова лінія',
          sortOrder: 10,
        },
        {
          phone: '+380 44 000 00 02',
          comment: null,
          sortOrder: 20,
        },
      ],
      officeHours: [
        {
          id: 'a7000000-0000-4000-8000-000000000002',
          days: 'Понеділок — пʼятниця',
          workHours: '09:00–18:00',
          breakHours: null,
          sortOrder: 10,
        },
      ],
      socialLinks: {
        facebook: 'https://example.test/community',
        twitter: null,
        youtube: null,
        instagram: null,
      },
    })
  })
})
