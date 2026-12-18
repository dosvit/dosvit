import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { eDataSpendingFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${eDataSpendingFeatureDefinition.key}/public`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${eDataSpendingFeatureDefinition.key}-public-index`,
          path: eDataSpendingFeatureDefinition.publicPath,
          file: resolver.resolve(
            '../runtime/app/pages/PublicEDataSpendingTransactionsPage.vue',
          ),
        },
        {
          name: `${eDataSpendingFeatureDefinition.key}-public-transactions`,
          path: `${eDataSpendingFeatureDefinition.publicPath}/transactions`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicEDataSpendingTransactionsPage.vue',
          ),
        },
        {
          name: `${eDataSpendingFeatureDefinition.key}-public-documents`,
          path: `${eDataSpendingFeatureDefinition.publicPath}/documents`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicEDataSpendingContractsPage.vue',
          ),
        },
        {
          name: `${eDataSpendingFeatureDefinition.key}-public-about`,
          path: `${eDataSpendingFeatureDefinition.publicPath}/about`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicEDataSpendingAboutPage.vue',
          ),
        },
      )
    })
  },
})
