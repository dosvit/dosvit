import { createNotificationTemplateRegistry } from '@dosvit/notification-delivery'
import { describe, expect, it } from 'vitest'

import {
  jobsNotificationPayloadSchema,
  jobsNotificationTemplates,
} from './notification-templates'

describe('Jobs notification templates', () => {
  it('registers the two retained workflows with a strict PII-free payload', () => {
    const registry = createNotificationTemplateRegistry(
      jobsNotificationTemplates,
    )

    expect(registry.identities).toEqual([
      'jobs:jobs-new-application:v1',
      'jobs:jobs-stale-vacancy-reminder:v1',
    ])
    expect(
      jobsNotificationPayloadSchema.safeParse({
        vacancyTitle: 'Головний спеціаліст',
        publicPath: '/jobs/show/vacancy-id',
        applicantEmail: 'private@example.test',
      }).success,
    ).toBe(false)
    expect(
      jobsNotificationPayloadSchema.safeParse({
        vacancyTitle: 'Головний спеціаліст',
        publicPath: '/jobs/applications/application-id',
      }).success,
    ).toBe(false)
  })

  it('renders municipality-aware Ukrainian copy and escapes vacancy input', () => {
    const registry = createNotificationTemplateRegistry(
      jobsNotificationTemplates,
    )
    const rendered = registry.render(
      {
        id: '10000000-0000-4000-8000-000000000001',
        municipalityId: '20000000-0000-4000-8000-000000000001',
        featureKey: 'jobs',
        templateKey: 'jobs-new-application',
        templateVersion: 1,
        recipient: { email: 'staff@example.test', displayName: null },
        payload: {
          vacancyTitle: 'Фахівець <script>',
          publicPath: '/jobs/show/30000000-0000-4000-8000-000000000001',
        },
        idempotencyKey: 'jobs-outbox:10000000-0000-4000-8000-000000000001',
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

    expect(rendered.subject).toContain('Фахівець <script>')
    expect(rendered.html).toContain('Фахівець &lt;script&gt;')
    expect(rendered.html).not.toContain('<script>')
    expect(rendered.html).toContain(
      'https://test-hromada.example.test/jobs/show/',
    )
  })
})
