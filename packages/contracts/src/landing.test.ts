import { describe, expect, it } from 'vitest'

import {
  landingAppearanceWriteSchema,
  landingContributionKeys,
  landingExternalUrlSchema,
  landingGalleryReplaceSchema,
  landingSectionsReplaceSchema,
  landingShortcutsReplaceSchema,
} from './landing'

const appearance = {
  emblemSize: 'large',
  titleSize: 'large',
  emblemAlignment: 'left',
  identitySurface: 'cover',
  informersSurface: 'separate',
  coverMode: 'slider',
  coverObjectId: '91000000-0000-4000-8000-000000000001',
  showCommunityHead: true,
  informerSize: 'medium',
  informerCardsHaveBackground: true,
  welcomeEnabled: true,
  welcomeText: '  Вигадана тестова громада  ',
  shortcutCorner: 'rounded',
  shortcutShape: 'square',
  shortcutSize: 'small',
  youtubeVideoId: 'TestVideo01',
} as const

describe('Landing contract schemas', () => {
  it('keeps the seven observed contribution identities explicit', () => {
    expect(landingContributionKeys).toEqual([
      'documents.latest-documents',
      'news.latest-news',
      'services.latest-services',
      'calendar.latest-events',
      'links.external-links',
      'survey.latest-surveys',
      'participation-budget.participation-budget',
    ])
    expect(
      landingSectionsReplaceSchema.safeParse({
        contributionKeys: ['links.external-links', 'unknown.external-links'],
      }).success,
    ).toBe(false)
  })

  it('normalizes valid appearance input and retains dormant video data', () => {
    expect(landingAppearanceWriteSchema.parse(appearance)).toMatchObject({
      welcomeText: 'Вигадана тестова громада',
      coverMode: 'slider',
      youtubeVideoId: 'TestVideo01',
    })
  })

  it.each([
    {
      ...appearance,
      emblemAlignment: 'center',
      showCommunityHead: true,
    },
    {
      ...appearance,
      identitySurface: 'separate',
      informersSurface: 'separate',
    },
    {
      ...appearance,
      shortcutShape: 'rectangular',
      shortcutSize: 'small',
    },
    {
      ...appearance,
      coverMode: 'video',
      youtubeVideoId: null,
    },
    {
      ...appearance,
      welcomeEnabled: true,
      welcomeText: null,
    },
  ])('rejects an impossible appearance state', (input) => {
    expect(landingAppearanceWriteSchema.safeParse(input).success).toBe(false)
  })

  it('accepts only safe absolute external links', () => {
    expect(
      landingExternalUrlSchema.parse(
        ' https://partner.example.test/resources ',
      ),
    ).toBe('https://partner.example.test/resources')

    for (const url of [
      '/relative',
      'javascript:alert(1)',
      'https://user:secret@example.test',
      'https:///missing-host',
    ]) {
      expect(landingExternalUrlSchema.safeParse(url).success).toBe(false)
    }
  })

  it('requires unique bounded replacement sets', () => {
    expect(
      landingShortcutsReplaceSchema.safeParse({
        featureKeys: ['news', 'news'],
      }).success,
    ).toBe(false)
    expect(
      landingGalleryReplaceSchema.safeParse({
        items: [
          {
            id: '91000000-0000-4000-8000-000000000010',
            objectId: '91000000-0000-4000-8000-000000000020',
            altText: null,
          },
          {
            id: '91000000-0000-4000-8000-000000000011',
            objectId: '91000000-0000-4000-8000-000000000020',
            altText: null,
          },
        ],
      }).success,
    ).toBe(false)
  })
})
