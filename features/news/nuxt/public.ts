import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { newsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${newsFeatureDefinition.key}/public`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${newsFeatureDefinition.key}-public-index`,
          path: newsFeatureDefinition.publicPath,
          file: resolver.resolve(
            '../runtime/app/pages/PublicNewsIndexPage.vue',
          ),
        },
        {
          name: `${newsFeatureDefinition.key}-public-detail`,
          path: `${newsFeatureDefinition.publicPath}/:articleSlug`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicNewsArticlePage.vue',
          ),
        },
      )
    })
  },
})
