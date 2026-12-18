import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { surveyFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${surveyFeatureDefinition.key}/public`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    const base = surveyFeatureDefinition.publicPath
    extendPages((pages) => {
      pages.push(
        {
          name: 'survey-public-overview',
          path: base,
          file: resolver.resolve(
            '../runtime/app/pages/PublicSurveyOverviewPage.vue',
          ),
        },
        {
          name: 'survey-public-about',
          path: `${base}/about`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicSurveyAboutPage.vue',
          ),
        },
        {
          name: 'survey-public-list',
          path: `${base}/all`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicSurveyListPage.vue',
          ),
        },
        {
          name: 'survey-public-results',
          path: `${base}/show/:id/results`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicSurveyResultsPage.vue',
          ),
        },
        {
          name: 'survey-public-detail',
          path: `${base}/show/:id`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicSurveyDetailPage.vue',
          ),
        },
      )
    })
  },
})
