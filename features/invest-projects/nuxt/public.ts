import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { investmentProjectsFeatureDefinition } from '../definition'
import { resolveMapTileRuntimeConfig } from './map-runtime-config'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${investmentProjectsFeatureDefinition.key}/public`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup(_options, nuxt) {
    nuxt.options.runtimeConfig.public.dosvitMapTiles =
      resolveMapTileRuntimeConfig(process.env)
    extendPages((pages) => {
      pages.push(
        {
          name: `${investmentProjectsFeatureDefinition.key}-public-index`,
          path: investmentProjectsFeatureDefinition.publicPath,
          file: resolver.resolve(
            '../runtime/app/pages/PublicInvestmentProjectsPage.vue',
          ),
        },
        {
          name: `${investmentProjectsFeatureDefinition.key}-public-detail`,
          path: `${investmentProjectsFeatureDefinition.publicPath}/:slug`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicInvestmentProjectDetailPage.vue',
          ),
        },
      )
    })
  },
})
