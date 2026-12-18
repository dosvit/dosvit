import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { landingFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${landingFeatureDefinition.key}/admin`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push({
        name: `${landingFeatureDefinition.key}-admin-index`,
        path: landingFeatureDefinition.adminPath,
        file: resolver.resolve('../runtime/app/pages/AdminLandingPage.vue'),
      })
    })
  },
})
