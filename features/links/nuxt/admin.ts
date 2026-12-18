import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { linksFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${linksFeatureDefinition.key}/admin`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push({
        name: `${linksFeatureDefinition.key}-admin-index`,
        path: linksFeatureDefinition.adminPath,
        file: resolver.resolve('../runtime/app/pages/AdminLinksPage.vue'),
      })
    })
  },
})
