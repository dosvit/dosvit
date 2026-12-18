import type { LinksAdminItem } from '@dosvit/contracts/links'

type FixtureIds = {
  readonly httpsActive: string
  readonly httpActive: string
  readonly inactive: string
  readonly token: string
}

const fixtureIdsByMunicipality = {
  '00000000-0000-4000-8000-000000000001': {
    httpsActive: '61000000-0000-4000-8000-000000000011',
    httpActive: '61000000-0000-4000-8000-000000000012',
    inactive: '61000000-0000-4000-8000-000000000013',
    token: 'hromada',
  },
  '00000000-0000-4000-8000-000000000101': {
    httpsActive: '62000000-0000-4000-8000-000000000011',
    httpActive: '62000000-0000-4000-8000-000000000012',
    inactive: '62000000-0000-4000-8000-000000000013',
    token: 'veselka',
  },
  '00000000-0000-4000-8000-000000000201': {
    httpsActive: '63000000-0000-4000-8000-000000000011',
    httpActive: '63000000-0000-4000-8000-000000000012',
    inactive: '63000000-0000-4000-8000-000000000013',
    token: 'obrii',
  },
} as const satisfies Readonly<Record<string, FixtureIds>>

export type LinksTestFixture = {
  readonly links: readonly LinksAdminItem[]
}

/**
 * Three fixed rows per fictional municipality: two visible destinations (one
 * HTTPS and one HTTP) and one inactive destination. IDs and timestamps never
 * depend on execution order or wall-clock time.
 */
export const createLinksTestFixture = (
  municipalityId: string,
  municipalityName: string,
): LinksTestFixture => {
  const ids =
    fixtureIdsByMunicipality[
      municipalityId as keyof typeof fixtureIdsByMunicipality
    ]
  if (!ids) {
    throw new Error(`No Links test fixture is defined for ${municipalityId}`)
  }

  return {
    links: [
      {
        id: ids.httpsActive,
        label: `Електронні послуги · ${municipalityName}`,
        url: `https://services-${ids.token}.example.test/catalogue`,
        colorToken: 'BlueGreen',
        isActive: true,
        createdAt: '2026-01-01T08:00:00.000Z',
        updatedAt: '2026-01-01T08:00:00.000Z',
      },
      {
        id: ids.httpActive,
        label: `Тестовий архів · ${municipalityName}`,
        url: `http://archive-${ids.token}.example.test/resources`,
        colorToken: 'Orange',
        isActive: true,
        createdAt: '2026-01-01T09:00:00.000Z',
        updatedAt: '2026-01-01T09:00:00.000Z',
      },
      {
        id: ids.inactive,
        label: `Неактивний сервіс · ${municipalityName}`,
        url: `https://inactive-${ids.token}.example.test`,
        colorToken: 'GreyDark',
        isActive: false,
        createdAt: '2026-01-01T10:00:00.000Z',
        updatedAt: '2026-01-01T10:00:00.000Z',
      },
    ],
  }
}
