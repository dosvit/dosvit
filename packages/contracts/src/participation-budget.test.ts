import { describe, expect, it } from 'vitest'

import {
  participationBudgetDecimalSchema,
  participationBudgetPageSchema,
  participationBudgetProviderBaseUrlSchema,
} from './participation-budget'

describe('Participation Budget contract', () => {
  it('accepts public HTTPS origin roots and rejects SSRF-shaped values', () => {
    expect(
      participationBudgetProviderBaseUrlSchema.parse(
        'https://participation.example.test/',
      ),
    ).toBe('https://participation.example.test/')

    for (const value of [
      'http://participation.example.test/',
      'https://localhost/',
      'https://127.0.0.1/',
      'https://participation.example.test',
      'https://PARTICIPATION.example.test/',
      'https://person:secret@participation.example.test/',
      'https://participation.example.test/path',
      'https://participation.example.test/?next=elsewhere',
    ]) {
      expect(() =>
        participationBudgetProviderBaseUrlSchema.parse(value),
      ).toThrow()
    }
  })

  it('keeps provider money exact', () => {
    expect(participationBudgetDecimalSchema.parse('1250000.00')).toBe(
      '1250000.00',
    )
    expect(() => participationBudgetDecimalSchema.parse(1_250_000)).toThrow()
    expect(() => participationBudgetDecimalSchema.parse('-1.00')).toThrow()
  })

  it('caps the public projection at four project cards', () => {
    const project = {
      id: '13000000-0000-4000-8000-000000000001',
      code: 'PB-001',
      name: 'Вигаданий проєкт',
      createdAt: '2026-01-01T00:00:00.000Z',
      category: null,
      status: 'participant' as const,
      authorDisplayName: null,
      budget: '1.00',
      externalUrl: 'https://participation.example.test/projects/pb-001',
    }
    expect(() =>
      participationBudgetPageSchema.parse({
        settings: {
          providerBaseUrl: 'https://participation.example.test/',
          revision: 1,
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        presentation: {
          status: 'cached-summary',
          links: {
            home: 'https://participation.example.test/',
            projects: 'https://participation.example.test/projects',
            submitProject: 'https://participation.example.test/projects/create',
          },
          snapshot: {
            providerBaseUrl: 'https://participation.example.test/',
            sessionStartsAt: null,
            projectsCount: 5,
            budget: '5.00',
            capturedAt: '2026-01-01T00:00:00.000Z',
            stages: [],
            projects: Array.from({ length: 5 }, (_, index) => ({
              ...project,
              id: `13000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
            })),
          },
        },
      }),
    ).toThrow()
  })
})
