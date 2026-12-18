import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { genderEqualityFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)
const page = resolver.resolve(
  '../runtime/app/pages/PublicGenderEqualityPage.vue',
)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${genderEqualityFeatureDefinition.key}/public`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${genderEqualityFeatureDefinition.key}-public-index`,
          path: genderEqualityFeatureDefinition.publicPath,
          file: page,
        },
        {
          name: `${genderEqualityFeatureDefinition.key}-public-section`,
          path: `${genderEqualityFeatureDefinition.publicPath}/:primary`,
          file: page,
        },
        {
          name: `${genderEqualityFeatureDefinition.key}-public-subsection`,
          path: `${genderEqualityFeatureDefinition.publicPath}/:primary/:secondary`,
          file: page,
        },
      )
    })
  },
})
