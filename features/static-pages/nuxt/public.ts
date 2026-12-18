import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { staticPagesFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${staticPagesFeatureDefinition.key}/public`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${staticPagesFeatureDefinition.key}-public-index`,
          path: staticPagesFeatureDefinition.publicPath,
          file: resolver.resolve(
            '../runtime/app/pages/PublicStaticPagesIndexPage.vue',
          ),
        },
        {
          name: `${staticPagesFeatureDefinition.key}-public-group`,
          path: `${staticPagesFeatureDefinition.publicPath}/group/:groupSlug`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicStaticPagesGroupPage.vue',
          ),
        },
        {
          name: `${staticPagesFeatureDefinition.key}-public-detail`,
          path: `${staticPagesFeatureDefinition.publicPath}/:pageSlug`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicStaticPageDetailPage.vue',
          ),
        },
        {
          name: `${staticPagesFeatureDefinition.key}-legacy-index`,
          path: '/static-pages',
          file: resolver.resolve(
            '../runtime/app/pages/PublicStaticPagesLegacyRedirectPage.vue',
          ),
        },
        {
          name: `${staticPagesFeatureDefinition.key}-legacy-group`,
          path: '/static-pages/group/:groupSlug',
          file: resolver.resolve(
            '../runtime/app/pages/PublicStaticPagesLegacyRedirectPage.vue',
          ),
        },
        {
          name: `${staticPagesFeatureDefinition.key}-legacy-detail`,
          path: '/static-pages/:pageSlug',
          file: resolver.resolve(
            '../runtime/app/pages/PublicStaticPagesLegacyRedirectPage.vue',
          ),
        },
      )
    })
  },
})
