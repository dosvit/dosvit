import { createNotificationTemplateRegistry } from '@dosvit/notification-delivery'
import { describe, expect, it } from 'vitest'

import {
  publicDiscussionsNotificationPayloadSchema,
  publicDiscussionsNotificationTemplates,
} from './notification-templates'

describe('Public Discussions notification templates', () => {
  it('registers all retained lifecycle templates with a bounded public payload', () => {
    const registry = createNotificationTemplateRegistry(
      publicDiscussionsNotificationTemplates,
    )

    expect(registry.identities).toEqual([
      'public-discussions:public-discussions-closed:v1',
      'public-discussions:public-discussions-comment-reply:v1',
      'public-discussions:public-discussions-opened:v1',
    ])
    expect(
      publicDiscussionsNotificationPayloadSchema.safeParse({
        title: 'Обговорення',
        publicPath: '/public-discussions/show/test',
        commentBody: 'private comment',
      }).success,
    ).toBe(false)
  })

  it('renders municipality-aware Ukrainian copy and escapes HTML', () => {
    const registry = createNotificationTemplateRegistry(
      publicDiscussionsNotificationTemplates,
    )
    const rendered = registry.render(
      {
        id: '10000000-0000-4000-8000-000000000001',
        municipalityId: '20000000-0000-4000-8000-000000000001',
        featureKey: 'public-discussions',
        templateKey: 'public-discussions-comment-reply',
        templateVersion: 1,
        recipient: { email: 'citizen@example.test', displayName: null },
        payload: {
          title: 'Обговорення <громади>',
          publicPath: '/public-discussions/show/test',
        },
        idempotencyKey: 'public-discussions:test',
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

    expect(rendered.subject).toContain('Обговорення <громади>')
    expect(rendered.html).toContain('Обговорення &lt;громади&gt;')
    expect(rendered.html).toContain(
      'https://test-hromada.example.test/public-discussions/show/test',
    )
    expect(rendered.text).not.toContain('private comment')
  })
})
