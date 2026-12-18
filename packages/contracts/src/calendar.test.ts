import { describe, expect, it } from 'vitest'

import {
  calendarAddressSchema,
  calendarEventWriteSchema,
  calendarExternalUrlSchema,
  calendarPublicListInputSchema,
  calendarSlugSchema,
} from './calendar'

const validEvent = {
  slug: 'testova-podiia',
  title: 'Вигадана тестова подія',
  typeId: '71000000-0000-4000-8000-000000000010',
  tagIds: ['71000000-0000-4000-8000-000000000020'],
  sortOrder: null,
  startAt: '2026-07-20T09:00:00.000Z',
  endAt: '2026-07-20T11:00:00.000Z',
  organizer: null,
  territorialUnitId: null,
  address: null,
  registrationUrl: 'https://calendar.example.test/register',
  body: {
    type: 'doc' as const,
    content: [
      {
        type: 'paragraph' as const,
        content: [{ type: 'text' as const, text: 'Тестова подія.' }],
      },
    ],
  },
  coverObjectId: null,
  gallery: [],
  attachments: [],
  newsTagId: null,
  documentTagId: null,
}

describe('Calendar contract schemas', () => {
  it('normalizes canonical slugs and rejects route fragments', () => {
    expect(calendarSlugSchema.parse('  Testova-Podiia  ')).toBe(
      'testova-podiia',
    )
    expect(calendarSlugSchema.safeParse('../admin').success).toBe(false)
    expect(calendarSlugSchema.safeParse('подія').success).toBe(false)
  })

  it('keeps publication outside the Event write shape', () => {
    expect(calendarEventWriteSchema.parse(validEvent)).toMatchObject({
      slug: 'testova-podiia',
    })
    expect(
      calendarEventWriteSchema.safeParse({
        ...validEvent,
        state: 'published',
      }).success,
    ).toBe(false)
  })

  it('accepts only managed description images with a stored-object ID and alt text', () => {
    const objectId = '71000000-0000-4000-8000-000000000030'
    expect(
      calendarEventWriteSchema.parse({
        ...validEvent,
        body: {
          type: 'doc',
          content: [
            {
              type: 'managedImage',
              attrs: { objectId, alt: '  Вигаданий простір події  ' },
            },
          ],
        },
      }).body,
    ).toEqual({
      type: 'doc',
      content: [
        {
          type: 'managedImage',
          attrs: { objectId, alt: 'Вигаданий простір події' },
        },
      ],
    })
    expect(
      calendarEventWriteSchema.safeParse({
        ...validEvent,
        body: {
          type: 'doc',
          content: [
            {
              type: 'managedImage',
              attrs: { objectId: 'not-a-uuid', alt: 'Подія' },
            },
          ],
        },
      }).success,
    ).toBe(false)
    expect(
      calendarEventWriteSchema.safeParse({
        ...validEvent,
        body: {
          type: 'doc',
          content: [
            {
              type: 'managedImage',
              attrs: { objectId, alt: 'Подія', src: 'javascript:alert(1)' },
            },
          ],
        },
      }).success,
    ).toBe(false)
  })

  it('rejects reversed intervals and duplicate nested values', () => {
    expect(
      calendarEventWriteSchema.safeParse({
        ...validEvent,
        endAt: '2026-07-20T08:00:00.000Z',
      }).success,
    ).toBe(false)
    expect(
      calendarEventWriteSchema.safeParse({
        ...validEvent,
        tagIds: [validEvent.tagIds[0], validEvent.tagIds[0]],
      }).success,
    ).toBe(false)
    expect(
      calendarEventWriteSchema.safeParse({
        ...validEvent,
        gallery: [
          {
            objectId: '71000000-0000-4000-8000-000000000030',
            caption: null,
            sortOrder: 0,
          },
          {
            objectId: '71000000-0000-4000-8000-000000000031',
            caption: null,
            sortOrder: 0,
          },
        ],
      }).success,
    ).toBe(false)
  })

  it('requires complete bounded half-open query ranges', () => {
    expect(
      calendarPublicListInputSchema.safeParse({ from: validEvent.startAt })
        .success,
    ).toBe(false)
    expect(
      calendarPublicListInputSchema.safeParse({
        from: '2026-01-01T00:00:00.000Z',
        to: '2027-02-01T00:00:00.000Z',
      }).success,
    ).toBe(false)
    expect(
      calendarPublicListInputSchema.parse({
        from: '2026-07-01T00:00:00.000Z',
        to: '2026-08-01T00:00:00.000Z',
      }),
    ).toMatchObject({ page: 1, pageSize: 50 })
  })

  it('requires a coordinate pair in typed addresses', () => {
    const address = {
      displayLabel: 'Тестова площа, 1',
      country: 'Україна',
      countryCode: 'UA',
      region: null,
      district: null,
      locality: 'Тестове',
      street: 'Тестова площа',
      building: '1',
      apartment: null,
      postcode: null,
      latitude: 49.1,
      longitude: 24.2,
    }
    expect(calendarAddressSchema.parse(address)).toMatchObject({
      countryCode: 'UA',
    })
    expect(
      calendarAddressSchema.safeParse({ ...address, longitude: null }).success,
    ).toBe(false)
  })

  it('allows only credential-free HTTP(S) registration destinations', () => {
    expect(
      calendarExternalUrlSchema.parse('https://calendar.example.test/register'),
    ).toBe('https://calendar.example.test/register')
    expect(
      calendarExternalUrlSchema.safeParse('javascript:alert(1)').success,
    ).toBe(false)
    expect(
      calendarExternalUrlSchema.safeParse(
        'https://user:secret@calendar.example.test/register',
      ).success,
    ).toBe(false)
  })
})
