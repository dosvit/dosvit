import type { ParticipationBudgetRepositorySeed } from './repository'

export type ParticipationBudgetTestFixture =
  ParticipationBudgetRepositorySeed & {
    readonly featureEnabled: boolean
    readonly scenario: 'rich' | 'sparse' | 'disabled-retained'
  }

type MunicipalityConfiguration = {
  readonly featureEnabled: boolean
  readonly scenario: ParticipationBudgetTestFixture['scenario']
  readonly providerBaseUrl: string | null
  readonly revision: number
}

const configurations = {
  '00000000-0000-4000-8000-000000000001': {
    featureEnabled: true,
    scenario: 'rich',
    providerBaseUrl: 'https://participation.example.test/',
    revision: 2,
  },
  '00000000-0000-4000-8000-000000000101': {
    featureEnabled: true,
    scenario: 'sparse',
    providerBaseUrl: null,
    revision: 1,
  },
  '00000000-0000-4000-8000-000000000201': {
    featureEnabled: false,
    scenario: 'disabled-retained',
    providerBaseUrl: 'https://participation-archive.example.test/',
    revision: 3,
  },
} as const satisfies Readonly<Record<string, MunicipalityConfiguration>>

const richSnapshot = (capturedAt: string) => ({
  providerBaseUrl: 'https://participation.example.test/',
  sessionStartsAt: '2026-02-01T08:00:00.000Z',
  projectsCount: 17,
  budget: '3250000.00',
  capturedAt,
  stages: [
    { key: 'submission' as const, endsAt: '2026-03-15T21:59:59.000Z' },
    { key: 'review' as const, endsAt: '2026-04-30T21:59:59.000Z' },
    { key: 'voting' as const, endsAt: '2026-06-15T21:59:59.000Z' },
    { key: 'decision' as const, endsAt: '2026-07-01T21:59:59.000Z' },
    { key: 'implementation' as const, endsAt: '2026-12-31T21:59:59.000Z' },
  ],
  projects: [
    {
      id: '13000000-0000-4000-8000-000000000001',
      code: 'PB-101',
      name: 'Затишна набережна для громади',
      createdAt: '2026-02-12T10:15:00.000Z',
      category: { name: 'Громадський простір', color: '#E94F37' },
      status: 'participant' as const,
      authorDisplayName: 'Олена Вигадана',
      budget: '480000.00',
      externalUrl: 'https://participation.example.test/projects/pb-101',
    },
    {
      id: '13000000-0000-4000-8000-000000000002',
      code: 'PB-102',
      name: 'Майстерня велосипедного руху',
      createdAt: '2026-02-18T12:30:00.000Z',
      category: { name: 'Мобільність', color: '#2A9D8F' },
      status: 'implementation' as const,
      authorDisplayName: 'Тарас Тестовий',
      budget: '275500.00',
      externalUrl: 'https://participation.example.test/projects/pb-102',
    },
    {
      id: '13000000-0000-4000-8000-000000000003',
      code: 'PB-103',
      name: 'Відкрита лабораторія природничих наук',
      createdAt: '2026-02-22T09:45:00.000Z',
      category: { name: 'Освіта', color: '#3D5A80' },
      status: 'rejected' as const,
      authorDisplayName: null,
      budget: '630000.00',
      externalUrl: 'https://participation.example.test/projects/pb-103',
    },
    {
      id: '13000000-0000-4000-8000-000000000004',
      code: 'PB-104',
      name: 'Тиха кімната у молодіжному центрі',
      createdAt: '2026-02-25T16:00:00.000Z',
      category: null,
      status: 'unknown' as const,
      authorDisplayName: 'Марія Прикладна',
      budget: '198750.00',
      externalUrl: 'https://participation.example.test/projects/pb-104',
    },
  ],
})

const retainedSnapshot = (capturedAt: string) => ({
  providerBaseUrl: 'https://participation-archive.example.test/',
  sessionStartsAt: null,
  projectsCount: 1,
  budget: '125000.00',
  capturedAt,
  stages: [],
  projects: [
    {
      id: '13000000-0000-4000-8000-000000000201',
      code: 'ARCHIVE-1',
      name: 'Архівний вигаданий проєкт',
      createdAt: '2025-03-01T12:00:00.000Z',
      category: null,
      status: 'deleted' as const,
      authorDisplayName: null,
      budget: '125000.00',
      externalUrl:
        'https://participation-archive.example.test/projects/archive-1',
    },
  ],
})

export const createParticipationBudgetTestFixture = (
  municipalityId: string,
  seededAt: Date,
): ParticipationBudgetTestFixture => {
  const configuration =
    configurations[municipalityId as keyof typeof configurations]
  if (!configuration) {
    throw new Error(
      `No Participation Budget test fixture is defined for ${municipalityId}.`,
    )
  }
  const capturedAt = seededAt.toISOString()
  return {
    municipalityId,
    featureEnabled: configuration.featureEnabled,
    scenario: configuration.scenario,
    settings: {
      providerBaseUrl: configuration.providerBaseUrl,
      revision: configuration.revision,
      updatedAt: capturedAt,
    },
    snapshot:
      configuration.scenario === 'rich'
        ? richSnapshot(capturedAt)
        : configuration.scenario === 'disabled-retained'
          ? retainedSnapshot(capturedAt)
          : null,
  }
}
