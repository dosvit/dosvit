import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { broadcastsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${broadcastsFeatureDefinition.key}/public`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${broadcastsFeatureDefinition.key}-public-index`,
          path: broadcastsFeatureDefinition.publicPath,
          file: resolver.resolve(
            '../runtime/app/pages/PublicBroadcastsIndexPage.vue',
          ),
        },
        {
          name: `${broadcastsFeatureDefinition.key}-public-detail`,
          path: `${broadcastsFeatureDefinition.publicPath}/:broadcastId`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicBroadcastDetailPage.vue',
          ),
        },
      )
    })
  },
})
