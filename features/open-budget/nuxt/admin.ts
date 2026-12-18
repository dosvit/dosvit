import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { openBudgetFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${openBudgetFeatureDefinition.key}/admin`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push({
        name: `${openBudgetFeatureDefinition.key}-admin-index`,
        path: openBudgetFeatureDefinition.adminPath,
        file: resolver.resolve('../runtime/app/pages/AdminOpenBudgetPage.vue'),
      })
    })
  },
})
