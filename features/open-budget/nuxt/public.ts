import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { openBudgetFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${openBudgetFeatureDefinition.key}/public`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push({
        name: `${openBudgetFeatureDefinition.key}-public-index`,
        path: openBudgetFeatureDefinition.publicPath,
        file: resolver.resolve('../runtime/app/pages/PublicOpenBudgetPage.vue'),
      })
    })
  },
})
