import { createNotificationTemplateRegistry } from '@dosvit/notification-delivery'
import { describe, expect, it } from 'vitest'

import {
  surveyNotificationPayloadSchema,
  surveyNotificationTemplates,
} from './notification-templates'

describe('Survey notification templates', () => {
  it('registers every retained lifecycle template with a bounded public payload', () => {
    const registry = createNotificationTemplateRegistry(
      surveyNotificationTemplates,
    )

    expect(registry.identities).toEqual([
      'survey:survey-comment-reply:v1',
      'survey:survey-finished:v1',
      'survey:survey-opened:v1',
    ])
    expect(
      surveyNotificationPayloadSchema.safeParse({
        title: 'Опитування',
        publicPath: '/survey/show/test',
        commentBody: 'private comment',
      }).success,
    ).toBe(false)
  })

  it('renders municipality-aware Ukrainian copy and escapes HTML', () => {
    const registry = createNotificationTemplateRegistry(
      surveyNotificationTemplates,
    )
    const rendered = registry.render(
      {
        id: '10000000-0000-4000-8000-000000000001',
        municipalityId: '20000000-0000-4000-8000-000000000001',
        featureKey: 'survey',
        templateKey: 'survey-comment-reply',
        templateVersion: 1,
        recipient: { email: 'citizen@example.test', displayName: null },
        payload: {
          title: 'Опитування <громади>',
          publicPath: '/survey/show/test',
        },
        idempotencyKey: 'survey:test',
        state: 'pending',
        attemptCount: 0,
        availableAt: new Date('2026-08-01T09:00:00.000Z'),
        createdAt: new Date('2026-08-01T09:00:00.000Z'),
      },
      {
        id: '20000000-0000-4000-8000-000000000001',
        title: 'Вигадана тестова громада',
        canonicalBaseUrl: 'https://test-hromada.example.test',
      },
    )

    expect(rendered.subject).toContain('Опитування <громади>')
    expect(rendered.html).toContain('Опитування &lt;громади&gt;')
    expect(rendered.html).toContain(
      'https://test-hromada.example.test/survey/show/test',
    )
    expect(rendered.text).not.toContain('private comment')
  })
})
