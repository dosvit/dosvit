import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { appealsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${appealsFeatureDefinition.key}/public`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    const base = appealsFeatureDefinition.publicPath
    extendPages((pages) => {
      pages.push(
        {
          name: 'appeals-public-overview',
          path: base,
          file: resolver.resolve(
            '../runtime/app/pages/PublicAppealsOverviewPage.vue',
          ),
        },
        {
          name: 'appeals-public-list',
          path: `${base}/list`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicAppealsListPage.vue',
          ),
        },
        {
          name: 'appeals-public-detail',
          path: `${base}/list/:id`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicAppealDetailPage.vue',
          ),
        },
        {
          name: 'appeals-public-submit',
          path: `${base}/submit`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicAppealSubmitPage.vue',
          ),
        },
        {
          name: 'appeals-public-rules',
          path: `${base}/rules`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicAppealsRulesPage.vue',
          ),
        },
        {
          name: 'appeals-public-terms',
          path: `${base}/terms`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicAppealsTermsPage.vue',
          ),
        },
      )
    })
  },
})
