import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { communityStructureFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${communityStructureFeatureDefinition.key}/public`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${communityStructureFeatureDefinition.key}-public-index`,
          path: communityStructureFeatureDefinition.publicPath,
          file: resolver.resolve(
            '../runtime/app/pages/PublicCommunityStructurePage.vue',
          ),
        },
        {
          name: `${communityStructureFeatureDefinition.key}-public-detail`,
          path: `${communityStructureFeatureDefinition.publicPath}/unit/:unitSlug`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicCommunityStructureUnitPage.vue',
          ),
        },
      )
    })
  },
})
