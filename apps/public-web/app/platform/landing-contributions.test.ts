import type { LandingSection } from '@dosvit/contracts/landing'
import { landingContributionDefinitions } from '@dosvit/landing/contributions'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

import LandingContributionSurface from '../../../../features/landing/runtime/app/components/LandingContributionSurface.vue'
import ParticipationBudgetLanding from '../components/landing/ParticipationBudgetLanding.vue'
import SurveyLandingLatest from '../components/landing/SurveyLandingLatest.vue'
import { publicLandingContributionComponents } from './landing-contributions'

const procedures = vi.hoisted(() => ({
  participationBudgetPage: vi.fn(),
  surveyOverview: vi.fn(),
}))

vi.mock('@dosvit/nuxt-orpc', () => ({
  useDosvitContractClient: () => ({
    participationBudget: {
      public: { page: procedures.participationBudgetPage },
    },
    survey: { public: { overview: procedures.surveyOverview } },
  }),
}))

vi.mock('nuxt/app', async () => {
  const { ref } = await import('vue')
  return {
    useAsyncData: async (_key: string, load: () => Promise<unknown>) => ({
      data: ref(await load()),
      error: ref(null),
      pending: ref(false),
    }),
  }
})

const NuxtLink = defineComponent({
  props: { to: { type: [String, Object], required: true } },
  setup(props, { slots }) {
    return () =>
      h(
        'a',
        { href: typeof props.to === 'string' ? props.to : '#' },
        slots.default?.(),
      )
  },
})

const Icon = defineComponent({
  props: { name: { type: String, required: true } },
  setup(props) {
    return () => h('span', { 'aria-hidden': 'true', 'data-icon': props.name })
  },
})

const renderContribution = async (
  component: typeof SurveyLandingLatest | typeof ParticipationBudgetLanding,
): Promise<string> => {
  const app = createSSRApp(component)
  app.component('NuxtLink', NuxtLink)
  app.component('Icon', Icon)
  return renderToString(app)
}

describe('public Landing contribution bindings', () => {
  beforeEach(() => {
    procedures.participationBudgetPage.mockReset()
    procedures.surveyOverview.mockReset()
  })

  it('provides one compiled component for every declared contribution key', () => {
    const declaredKeys = landingContributionDefinitions
      .map((definition) => definition.key)
      .sort()
    const componentKeys = Object.keys(
      publicLandingContributionComponents,
    ).sort()

    expect(componentKeys).toEqual(declaredKeys)
    expect(
      Object.values(publicLandingContributionComponents).every(Boolean),
    ).toBe(true)
  })

  it('renders the Survey contribution from survey.public.overview', async () => {
    procedures.surveyOverview.mockResolvedValue({
      about: {
        contentHtml: '<p>Про опитування</p>',
        updatedAt: '2026-08-01T09:00:00.000Z',
      },
      statistics: {
        publicSurveys: 1,
        activeSurveys: 1,
        finishedSurveys: 0,
        participants: 28,
      },
      categories: [],
      latest: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          legacyId: null,
          title: 'Яким має бути новий громадський простір?',
          category: {
            id: '22222222-2222-4222-8222-222222222222',
            slug: 'public-space',
            name: 'Міський простір',
            color: '#b6272f',
            isActive: true,
            revision: 1,
            createdAt: '2026-07-01T09:00:00.000Z',
            updatedAt: '2026-07-01T09:00:00.000Z',
            archivedAt: null,
          },
          startsAt: '2026-08-01T09:00:00.000Z',
          endsAt: '2026-08-31T20:59:59.000Z',
          commentsEnabled: true,
          collectsDemographics: false,
          participantCount: 28,
          commentsCount: 4,
          attachmentsCount: 0,
          publicPath: '/survey/show/11111111-1111-4111-8111-111111111111',
          lifecycle: 'active',
        },
      ],
    })

    const html = await renderContribution(SurveyLandingLatest)

    expect(procedures.surveyOverview).toHaveBeenCalledWith({})
    expect(html).toContain('Актуальні опитування')
    expect(html).toContain('Яким має бути новий громадський простір?')
    expect(html).toContain('/survey/show/11111111-1111-4111-8111-111111111111')
  })

  it('renders the Participation Budget contribution from participationBudget.public.page', async () => {
    procedures.participationBudgetPage.mockResolvedValue({
      settings: {
        providerBaseUrl: 'https://budget.example.org/',
        revision: 1,
        updatedAt: '2026-08-01T09:00:00.000Z',
      },
      presentation: {
        status: 'cached-summary',
        links: {
          home: 'https://budget.example.org/',
          projects: 'https://budget.example.org/projects',
          submitProject: 'https://budget.example.org/projects/create',
        },
        snapshot: {
          providerBaseUrl: 'https://budget.example.org/',
          sessionStartsAt: '2026-08-01T09:00:00.000Z',
          projectsCount: 17,
          budget: '2500000',
          capturedAt: '2026-08-01T09:00:00.000Z',
          stages: [],
          projects: [],
        },
      },
    })

    const html = await renderContribution(ParticipationBudgetLanding)

    expect(procedures.participationBudgetPage).toHaveBeenCalledWith({})
    expect(html).toContain('Бюджет участі')
    expect(html).toContain('17')
    expect(html).toMatch(/2[^<]*500[^<]*000[^<]*₴/u)
    expect(html).toContain('https://budget.example.org/projects')
  })

  it('renders a visible diagnostic when a persisted key lacks a component', async () => {
    const section = {
      id: '33333333-3333-4333-8333-333333333333',
      contributionKey: 'survey.latest-surveys',
      sortOrder: 0,
    } satisfies LandingSection
    const html = await renderToString(
      createSSRApp(LandingContributionSurface, {
        section,
        components: {},
      }),
    )

    expect(html).toContain('data-contribution-key="survey.latest-surveys"')
    expect(html).toContain('Опитування')
    expect(html).toContain('ще не підключено')
  })
})
