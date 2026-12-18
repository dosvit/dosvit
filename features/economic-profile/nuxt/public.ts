import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { economicProfileFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${economicProfileFeatureDefinition.key}/public`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${economicProfileFeatureDefinition.key}-public-index`,
          path: economicProfileFeatureDefinition.publicPath,
          file: resolver.resolve(
            '../runtime/app/pages/PublicEconomicProfilePage.vue',
          ),
        },
        {
          name: `${economicProfileFeatureDefinition.key}-public-category`,
          path: `${economicProfileFeatureDefinition.publicPath}/:category`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicEconomicProfilePage.vue',
          ),
        },
      )
    })
  },
})
