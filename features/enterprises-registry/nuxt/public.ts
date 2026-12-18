import { resolveMapTileRuntimeConfig } from '@dosvit/map-ui/runtime-config'
import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { enterprisesRegistryFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${enterprisesRegistryFeatureDefinition.key}/public`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup(_options, nuxt) {
    nuxt.options.runtimeConfig.public.dosvitMapTiles =
      resolveMapTileRuntimeConfig(process.env)
    extendPages((pages) => {
      pages.push(
        {
          name: `${enterprisesRegistryFeatureDefinition.key}-public-index`,
          path: enterprisesRegistryFeatureDefinition.publicPath,
          file: resolver.resolve(
            '../runtime/app/pages/PublicEnterprisesDirectoryPage.vue',
          ),
        },
        {
          name: `${enterprisesRegistryFeatureDefinition.key}-public-detail`,
          path: `${enterprisesRegistryFeatureDefinition.publicPath}/:enterpriseSlug`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicEnterpriseDetailPage.vue',
          ),
        },
      )
    })
  },
})
