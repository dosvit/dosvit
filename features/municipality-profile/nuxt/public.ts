import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { municipalityProfileFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${municipalityProfileFeatureDefinition.key}/public`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      const file = resolver.resolve(
        '../runtime/app/pages/PublicMunicipalityProfilePage.vue',
      )
      pages.push(
        {
          name: `${municipalityProfileFeatureDefinition.key}-public`,
          path: municipalityProfileFeatureDefinition.publicPath,
          file,
        },
        {
          name: `${municipalityProfileFeatureDefinition.key}-contacts-legacy`,
          path: '/contacts',
          file,
        },
      )
    })
  },
})
