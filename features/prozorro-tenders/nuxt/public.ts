import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { prozorroTendersFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${prozorroTendersFeatureDefinition.key}/public`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${prozorroTendersFeatureDefinition.key}-public-index`,
          path: prozorroTendersFeatureDefinition.publicPath,
          file: resolver.resolve(
            '../runtime/app/pages/PublicProzorroTendersPage.vue',
          ),
        },
        {
          name: `${prozorroTendersFeatureDefinition.key}-public-information`,
          path: `${prozorroTendersFeatureDefinition.publicPath}/information`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicProzorroTendersInformationPage.vue',
          ),
        },
        {
          name: `${prozorroTendersFeatureDefinition.key}-public-statistics`,
          path: `${prozorroTendersFeatureDefinition.publicPath}/statistics`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicProzorroTendersStatisticsPage.vue',
          ),
        },
      )
    })
  },
})
