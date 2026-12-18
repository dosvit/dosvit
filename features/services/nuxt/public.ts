import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { servicesFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${servicesFeatureDefinition.key}/public`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${servicesFeatureDefinition.key}-public-index`,
          path: servicesFeatureDefinition.publicPath,
          file: resolver.resolve(
            '../runtime/app/pages/PublicServicesCatalogPage.vue',
          ),
        },
        {
          name: `${servicesFeatureDefinition.key}-public-section`,
          path: `${servicesFeatureDefinition.publicPath}/:sectionSlug`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicServicesSectionPage.vue',
          ),
        },
        {
          name: `${servicesFeatureDefinition.key}-public-detail`,
          path: `${servicesFeatureDefinition.publicPath}/:sectionSlug/:serviceSlug`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicCitizenServicePage.vue',
          ),
        },
      )
    })
  },
})
