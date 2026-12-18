import { createNotificationTemplateRegistry } from '@dosvit/notification-delivery'
import { describe, expect, it } from 'vitest'

import {
  petitionNotificationPayloadSchema,
  petitionNotificationTemplates,
} from './notification-templates'

describe('Petitions notification templates', () => {
  it('registers every retained lifecycle template with bounded public payload', () => {
    const registry = createNotificationTemplateRegistry(
      petitionNotificationTemplates,
    )
    expect(registry.identities).toEqual([
      'petitions:petition-answered:v1',
      'petitions:petition-awaiting-response:v1',
      'petitions:petition-insufficient-support:v1',
      'petitions:petition-published:v1',
      'petitions:petition-rejected:v1',
      'petitions:petition-submitted:v1',
    ])
    expect(
      petitionNotificationPayloadSchema.safeParse({
        number: 'ПЕТ-000001',
        publicPath: '/petitions/pet-000001',
        authorEmail: 'private@example.test',
      }).success,
    ).toBe(false)
  })

  it('renders municipality-aware Ukrainian text without raw HTML input', () => {
    const registry = createNotificationTemplateRegistry(
      petitionNotificationTemplates,
    )
    const rendered = registry.render(
      {
        id: '10000000-0000-4000-8000-000000000001',
        municipalityId: '20000000-0000-4000-8000-000000000001',
        featureKey: 'petitions',
        templateKey: 'petition-published',
        templateVersion: 1,
        recipient: { email: 'citizen@example.test', displayName: null },
        payload: {
          number: 'ПЕТ-<001>',
          publicPath: '/petitions/pet-001',
        },
        idempotencyKey: 'petition:published:event-1',
        state: 'pending',
        attemptCount: 0,
        availableAt: new Date('2026-07-31T10:00:00.000Z'),
        createdAt: new Date('2026-07-31T10:00:00.000Z'),
      },
      {
        id: '20000000-0000-4000-8000-000000000001',
        title: 'Вигадана тестова громада',
        canonicalBaseUrl: 'https://test-hromada.example.test',
      },
    )
    expect(rendered.subject).toContain('ПЕТ-<001>')
    expect(rendered.html).toContain('ПЕТ-&lt;001&gt;')
    expect(rendered.html).toContain(
      'https://test-hromada.example.test/petitions/pet-001',
    )
  })
})
