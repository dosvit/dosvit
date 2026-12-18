import {
  type GenderEqualityAdminSection,
  genderEqualitySectionKeys,
  genderEqualitySectionTitles,
} from '@dosvit/contracts/gender-equality'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { sanitizeRichText } from '@dosvit/rich-text'

import type { GenderEqualityRepositorySeed } from './repository'

export type GenderEqualityTestFixture = GenderEqualityRepositorySeed & {
  readonly municipalityId: string
  readonly featureEnabled: boolean
  readonly scenario: 'rich' | 'sparse' | 'disabled-retained'
}

type FixtureConfiguration = {
  readonly scenario: GenderEqualityTestFixture['scenario']
  readonly featureEnabled: boolean
  readonly newsTagId: string | null
  readonly documentsTagId: string | null
  readonly newsPrefix: string
  readonly documentsPrefix: string
}

const configurations = {
  '00000000-0000-4000-8000-000000000001': {
    scenario: 'rich',
    featureEnabled: true,
    newsTagId: '51000000-0000-4000-8000-000000000040',
    documentsTagId: '61000000-0000-4000-8000-000000000031',
    newsPrefix: '51000000',
    documentsPrefix: '61000000',
  },
  '00000000-0000-4000-8000-000000000101': {
    scenario: 'sparse',
    featureEnabled: true,
    newsTagId: null,
    documentsTagId: null,
    newsPrefix: '52000000',
    documentsPrefix: '62000000',
  },
  '00000000-0000-4000-8000-000000000201': {
    scenario: 'disabled-retained',
    featureEnabled: false,
    newsTagId: '53000000-0000-4000-8000-000000000040',
    documentsTagId: '63000000-0000-4000-8000-000000000031',
    newsPrefix: '53000000',
    documentsPrefix: '63000000',
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

const emptyDocument: TiptapDocument = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
}

const contentDocument = (text: string): TiptapDocument => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text }],
    },
  ],
})

const publishedKeys = (scenario: GenderEqualityTestFixture['scenario']) => {
  if (scenario === 'rich') {
    return new Set([
      'what-is-gender-equality',
      'ukrainian-legislation',
      'international-obligations',
      'gender-passport-of-the-community',
      'videos',
      'action-plan-to-improve-gender-equality',
      'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
      'useful-resources',
    ])
  }
  if (scenario === 'sparse') {
    return new Set([
      'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
    ])
  }
  return new Set(['useful-resources'])
}

export const createGenderEqualityTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): GenderEqualityTestFixture => {
  const configuration =
    configurations[municipalityId as keyof typeof configurations]
  if (!configuration) {
    throw new Error(
      `No Gender Equality test fixture is defined for ${municipalityId}.`,
    )
  }
  const timestamp = seededAt.toISOString()
  const published = publishedKeys(configuration.scenario)
  const sections: GenderEqualityAdminSection[] = genderEqualitySectionKeys.map(
    (key) => {
      const isPublished = published.has(key)
      const body = isPublished
        ? contentDocument(
            `${genderEqualitySectionTitles[key]}. Повністю вигаданий матеріал для ${municipalityName}.`,
          )
        : structuredClone(emptyDocument)
      const sanitized = sanitizeRichText(body)
      return {
        key,
        title: genderEqualitySectionTitles[key],
        body: sanitized.document,
        bodyHtml: sanitized.html,
        isPublished,
        revision: 1,
        updatedAt: timestamp,
      }
    },
  )

  const newsTagId = configuration.newsTagId
  const documentsTagId = configuration.documentsTagId
  return {
    municipalityId,
    featureEnabled: configuration.featureEnabled,
    scenario: configuration.scenario,
    sections,
    settings: {
      newsTagId,
      documentsTagId,
      revision: 1,
      updatedAt: timestamp,
    },
    newsTags: newsTagId
      ? [
          {
            id: newsTagId,
            label: 'Вигадані новини про рівність',
            isActive: true,
          },
        ]
      : [],
    documentTags: documentsTagId
      ? [
          {
            id: documentsTagId,
            label: 'Вигадані документи про рівність',
            isActive: true,
          },
        ]
      : [],
    relatedNews: newsTagId
      ? [
          {
            id: `${configuration.newsPrefix}-0000-4000-8000-000000000011`,
            title: `Вигадана новина про рівність · ${municipalityName}`,
            teaser: 'Матеріал існує лише у повторюваному тестовому наборі.',
            publishedAt: timestamp,
            publicPath: '/news/fictional-gender-equality-news',
          },
        ]
      : [],
    relatedDocuments: documentsTagId
      ? [
          {
            id: `${configuration.documentsPrefix}-0000-4000-8000-000000000101`,
            number: 'ТЕСТ-7/2026',
            title: `Вигадане рішення про рівність · ${municipalityName}`,
            publicationDate: '2026-01-15',
            publicPath: `${'/documents/'}${configuration.documentsPrefix}-0000-4000-8000-000000000101`,
          },
        ]
      : [],
  }
}
