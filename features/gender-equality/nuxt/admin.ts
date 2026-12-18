import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { genderEqualityFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${genderEqualityFeatureDefinition.key}/admin`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push({
        name: `${genderEqualityFeatureDefinition.key}-admin`,
        path: genderEqualityFeatureDefinition.adminPath,
        file: resolver.resolve(
          '../runtime/app/pages/AdminGenderEqualityPage.vue',
        ),
      })
    })
  },
})
