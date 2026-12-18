import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { publicDiscussionsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${publicDiscussionsFeatureDefinition.key}/public`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    const base = publicDiscussionsFeatureDefinition.publicPath
    extendPages((pages) => {
      pages.push(
        {
          name: 'public-discussions-public-overview',
          path: base,
          file: resolver.resolve(
            '../runtime/app/pages/PublicDiscussionsOverviewPage.vue',
          ),
        },
        {
          name: 'public-discussions-public-acts',
          path: `${base}/list`,
          alias: `${base}/acts`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicDiscussionsActsPage.vue',
          ),
        },
        {
          name: 'public-discussions-public-about',
          path: `${base}/about`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicDiscussionsAboutPage.vue',
          ),
        },
        {
          name: 'public-discussions-public-act',
          path: `${base}/show/:id`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicDiscussionActPage.vue',
          ),
        },
        {
          name: 'public-discussions-public-consultations',
          path: `${base}/consultations`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicDiscussionConsultationsPage.vue',
          ),
        },
        {
          name: 'public-discussions-public-consultation',
          path: `${base}/consultation/:id`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicDiscussionConsultationPage.vue',
          ),
        },
      )
    })
  },
})
