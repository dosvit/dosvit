import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { eDataSpendingFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${eDataSpendingFeatureDefinition.key}/admin`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${eDataSpendingFeatureDefinition.key}-admin-index`,
          path: eDataSpendingFeatureDefinition.adminPath,
          file: resolver.resolve(
            '../runtime/app/pages/AdminEDataSpendingOverviewPage.vue',
          ),
        },
        {
          name: `${eDataSpendingFeatureDefinition.key}-admin-statistics`,
          path: `${eDataSpendingFeatureDefinition.adminPath}/statistics`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminEDataSpendingOverviewPage.vue',
          ),
        },
        {
          name: `${eDataSpendingFeatureDefinition.key}-admin-about`,
          path: `${eDataSpendingFeatureDefinition.adminPath}/about`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminEDataSpendingAboutPage.vue',
          ),
        },
      )
    })
  },
})
