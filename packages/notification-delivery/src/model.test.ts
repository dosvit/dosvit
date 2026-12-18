import { describe, expect, it } from 'vitest'

import {
  normalizeNotificationRecipient,
  notificationRequestDraftSchema,
} from './model'
import { readSmtpNotificationConfig } from './smtp'

describe('notification input policy', () => {
  it('normalizes recipient addresses and rejects non-JSON payloads', () => {
    expect(
      normalizeNotificationRecipient({
        email: '  CITIZEN@EXAMPLE.TEST ',
        displayName: 'Тестова користувачка',
      }),
    ).toEqual({
      email: 'citizen@example.test',
      displayName: 'Тестова користувачка',
    })

    const base = {
      municipalityId: '11111111-1111-4111-8111-111111111111',
      featureKey: 'petitions',
      templateKey: 'petition-published',
      templateVersion: 1,
      recipient: { email: 'citizen@example.test', displayName: null },
      idempotencyKey: 'petition:published:event-1',
      availableAt: new Date('2026-07-31T10:00:00.000Z'),
      createdAt: new Date('2026-07-31T10:00:00.000Z'),
    }
    expect(
      notificationRequestDraftSchema.safeParse({
        ...base,
        payload: { unsupported: new Date() },
      }).success,
    ).toBe(false)
    expect(
      notificationRequestDraftSchema.safeParse({
        ...base,
        payload: { number: 'ПЕТ-0001', count: 3, tags: ['тест'] },
      }).success,
    ).toBe(true)
  })

  it('requires paired SMTP credentials and returns no implicit secret', () => {
    expect(() =>
      readSmtpNotificationConfig({
        DOSVIT_SMTP_HOST: 'mail.example.test',
        DOSVIT_SMTP_FROM_ADDRESS: 'no-reply@example.test',
        DOSVIT_SMTP_USERNAME: 'dosvit',
      }),
    ).toThrow(/username and password/u)

    expect(
      readSmtpNotificationConfig({
        DOSVIT_SMTP_HOST: 'mail.example.test',
        DOSVIT_SMTP_FROM_ADDRESS: 'NO-REPLY@EXAMPLE.TEST',
        DOSVIT_SMTP_USERNAME: ' ',
        DOSVIT_SMTP_PASSWORD: '',
      }),
    ).toEqual({
      host: 'mail.example.test',
      port: 587,
      secure: false,
      tlsRejectUnauthorized: true,
      username: null,
      password: null,
      fromAddress: 'no-reply@example.test',
      fromName: 'DOSVIT',
      messageIdDomain: 'notifications.dosvit.local',
    })

    expect(() =>
      readSmtpNotificationConfig({
        DOSVIT_SMTP_HOST: 'mail.example.test',
        DOSVIT_SMTP_FROM_ADDRESS: 'no-reply@example.test',
        DOSVIT_SMTP_TLS_REJECT_UNAUTHORIZED: 'false',
      }),
    ).toThrow(/loopback test server/u)
  })
})
