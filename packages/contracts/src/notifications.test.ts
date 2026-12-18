import { describe, expect, it } from 'vitest'

import {
  notificationRequestDetailSchema,
  notificationRequestListInputSchema,
  notificationSuppressionCreateInputSchema,
} from './notifications'

const request = {
  id: '90000000-0000-4000-8000-000000000001',
  featureKey: 'petitions',
  templateKey: 'petition-published',
  templateVersion: 1,
  recipientEmail: 'citizen@example.test',
  recipientDisplayName: 'Тестова мешканка',
  state: 'delivered',
  attemptCount: 1,
  availableAt: '2026-08-01T08:00:00.000Z',
  lastErrorCode: null,
  deliveredAt: '2026-08-01T08:01:00.000Z',
  createdAt: '2026-08-01T08:00:00.000Z',
  updatedAt: '2026-08-01T08:01:00.000Z',
  providerMessageId: 'capture:test-delivery',
} as const

describe('notification administration contract', () => {
  it('applies bounded list defaults', () => {
    expect(notificationRequestListInputSchema.parse({})).toEqual({
      page: 1,
      pageSize: 25,
      recipientQuery: '',
    })
    expect(
      notificationRequestListInputSchema.safeParse({ pageSize: 101 }).success,
    ).toBe(false)
  })

  it('exposes delivery history without notification payloads', () => {
    expect(
      notificationRequestDetailSchema.parse({
        request,
        attempts: [
          {
            id: '90000000-0000-4000-8000-000000000002',
            attemptNumber: 1,
            outcome: 'delivered',
            errorCode: null,
            providerMessageId: 'capture:test-delivery',
            startedAt: '2026-08-01T08:00:30.000Z',
            completedAt: '2026-08-01T08:01:00.000Z',
          },
        ],
      }).request,
    ).not.toHaveProperty('payload')

    expect(
      notificationRequestDetailSchema.safeParse({
        request: { ...request, payload: { private: 'not-public' } },
        attempts: [],
      }).success,
    ).toBe(false)
  })

  it('requires a feature scope before a template scope', () => {
    expect(
      notificationSuppressionCreateInputSchema.safeParse({
        recipientEmail: 'citizen@example.test',
        featureKey: null,
        templateKey: 'petition-published',
        reasonCode: 'recipient-request',
      }).success,
    ).toBe(false)

    expect(
      notificationSuppressionCreateInputSchema.parse({
        recipientEmail: 'Citizen@Example.Test',
        featureKey: 'petitions',
        templateKey: 'petition-published',
      }),
    ).toEqual({
      recipientEmail: 'citizen@example.test',
      featureKey: 'petitions',
      templateKey: 'petition-published',
      reasonCode: 'manual-suppression',
    })
  })
})
