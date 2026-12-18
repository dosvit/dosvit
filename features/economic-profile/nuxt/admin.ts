import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { economicProfileFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${economicProfileFeatureDefinition.key}/admin`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${economicProfileFeatureDefinition.key}-admin-index`,
          path: economicProfileFeatureDefinition.adminPath,
          file: resolver.resolve(
            '../runtime/app/pages/AdminEconomicProfileSectionsPage.vue',
          ),
        },
        {
          name: `${economicProfileFeatureDefinition.key}-admin-section`,
          path: `${economicProfileFeatureDefinition.adminPath}/:section`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminEconomicProfileSectionPage.vue',
          ),
        },
      )
    })
  },
})
