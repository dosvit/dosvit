import type {
  PublicCitizenServiceSummary,
  ServiceCatalogRoot,
} from '@dosvit/contracts/services'
import { describe, expect, it } from 'vitest'

import {
  citizenServiceLink,
  createServicesCatalogPreview,
  formatServicesFileSize,
} from './services-view'

const root = {
  section: {
    id: 'a8000000-0000-4000-8000-000000000001',
    slug: 'root',
    title: 'Кореневий розділ',
    iconKey: 1,
    sortOrder: 0,
    publicPath: '/services/root',
  },
  services: [],
  children: Array.from({ length: 5 }, (_, index) => ({
    section: {
      id: `a8000000-0000-4000-8000-${String(index + 2).padStart(12, '0')}`,
      slug: `child-${index}`,
      title: `Підрозділ ${index}`,
      iconKey: 1,
      sortOrder: index,
      publicPath: `/services/child-${index}`,
    },
    services: [],
  })),
} satisfies ServiceCatalogRoot

describe('Services public presentation', () => {
  it('preserves the three-subsection legacy preview and reports overflow', () => {
    expect(createServicesCatalogPreview(root)).toMatchObject({
      children: root.children.slice(0, 3),
      remainingChildren: 2,
    })
  })

  it('keeps external destinations distinct from internal routes', () => {
    const external = {
      id: 'a8000000-0000-4000-8000-000000000099',
      kind: 'external',
      title: 'Зовнішня послуга',
      sortOrder: 0,
      externalUrl: 'https://example.test/service',
    } satisfies PublicCitizenServiceSummary

    expect(citizenServiceLink(external)).toEqual({
      href: 'https://example.test/service',
      external: true,
    })
  })

  it('formats file sizes without exposing implementation units', () => {
    expect(formatServicesFileSize(900)).toBe('900 Б')
    expect(formatServicesFileSize(2_048)).toBe('2 КБ')
    expect(formatServicesFileSize(1_572_864)).toBe('1,5 МБ')
  })
})
