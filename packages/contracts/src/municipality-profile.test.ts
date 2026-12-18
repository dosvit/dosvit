import { describe, expect, it } from 'vitest'

import {
  emptyMunicipalityFeedbackCommentDocument,
  municipalityFeedbackAdminUpdateSchema,
  municipalityFeedbackAttachmentUploadSchema,
  municipalityFeedbackSubmitSchema,
  municipalityProfileSchema,
  municipalityProfileUpdateSchema,
} from './municipality-profile'

const validProfile = {
  municipalityId: '00000000-0000-4000-8000-000000000001',
  name: 'Тестова громада',
  shortName: 'Тестова',
  description: 'Вигадана громада для тестів.',
  email: 'hromada@example.test',
  phone: '+380 44 000 00 00',
  addressLine: 'вул. Тестова, 1, м. Тестове',
  latitude: 50.4501,
  longitude: 30.5234,
  regionName: 'Тестова область',
  administrativeCenterName: 'Тестове',
  edrpou: '00000000',
  koatuu: '0000000000',
  contactsTitle: 'Тестової громади',
  contactsEnabled: true,
  hotlineDescription: 'Лише вигаданий графік.',
  hotlineContacts: [
    {
      id: '47000000-0000-4000-8000-000000000001',
      phone: '+380 44 000 00 01',
      comment: 'Загальні питання',
      sortOrder: 10,
    },
  ],
  officeHours: [
    {
      id: '47000000-0000-4000-8000-000000000011',
      days: 'Пн–Пт',
      workHours: '09:00–17:00',
      breakHours: null,
      sortOrder: 10,
    },
  ],
  socialLinks: {
    facebook: 'https://facebook.example.test/hromada',
    twitter: null,
    youtube: null,
    instagram: null,
  },
  chief: {
    id: '21000000-0000-4000-8000-000000000001',
    slug: 'holova-testovoi-hromady',
    name: 'Прикладенко Олена Тестівна',
    position: 'Голова громади',
    photo: {
      id: '47000000-0000-4000-8000-000000000401',
      originalName: 'holova.jpg',
      mediaType: 'image/jpeg',
      sizeBytes: 2_048,
      imageUrl: 'https://media.example.test/holova.webp',
    },
  },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('municipality profile schemas', () => {
  it('accepts ordered contacts, schedules, social links, and current head', () => {
    expect(municipalityProfileSchema.parse(validProfile)).toEqual(validProfile)
  })

  it('keeps identity, timestamps, and the derived head out of update input', () => {
    expect(
      municipalityProfileUpdateSchema.safeParse(validProfile).success,
    ).toBe(false)
  })

  it('rejects invalid identifiers and non-http social links', () => {
    expect(
      municipalityProfileSchema.safeParse({
        ...validProfile,
        edrpou: '123',
      }).success,
    ).toBe(false)
    expect(
      municipalityProfileSchema.safeParse({
        ...validProfile,
        socialLinks: { ...validProfile.socialLinks, facebook: 'javascript:x' },
      }).success,
    ).toBe(false)
  })

  it('requires explicit consent and unique attachment IDs for feedback', () => {
    const objectId = '47000000-0000-4000-8000-000000000201'
    const input = {
      name: 'Тестова Мешканка',
      email: 'resident@example.test',
      subject: 'Тестова тема',
      message: 'Вигадане повідомлення.',
      attachmentObjectIds: [objectId, objectId],
      personalDataConsent: true,
    }
    expect(municipalityFeedbackSubmitSchema.safeParse(input).success).toBe(
      false,
    )
    expect(
      municipalityFeedbackSubmitSchema.safeParse({
        ...input,
        attachmentObjectIds: [objectId],
        personalDataConsent: false,
      }).success,
    ).toBe(false)
  })

  it('accepts only JPEG and PDF feedback uploads up to 10 MiB', () => {
    expect(
      municipalityFeedbackAttachmentUploadSchema.safeParse({
        file: new File(['test'], 'attachment.pdf', {
          type: 'application/pdf',
        }),
      }).success,
    ).toBe(true)
    expect(
      municipalityFeedbackAttachmentUploadSchema.safeParse({
        file: new File(['test'], 'attachment.png', { type: 'image/png' }),
      }).success,
    ).toBe(false)
  })

  it('uses the shared strict Tiptap document for staff comments', () => {
    expect(
      municipalityFeedbackAdminUpdateSchema.parse({
        id: '47000000-0000-4000-8000-000000000101',
        status: 'processed',
        staffComment: emptyMunicipalityFeedbackCommentDocument,
      }).staffComment,
    ).toEqual(emptyMunicipalityFeedbackCommentDocument)
    expect(
      municipalityFeedbackAdminUpdateSchema.safeParse({
        id: '47000000-0000-4000-8000-000000000101',
        status: 'processed',
        staffComment: '<p>Untrusted legacy HTML</p>',
      }).success,
    ).toBe(false)
  })
})
