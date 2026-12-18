import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { documentsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${documentsFeatureDefinition.key}/public`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: 'documents-public-index',
          path: documentsFeatureDefinition.publicPath,
          file: resolver.resolve(
            '../runtime/app/pages/PublicDocumentsIndexPage.vue',
          ),
        },
        {
          name: 'documents-public-archive',
          path: `${documentsFeatureDefinition.publicPath}/archives/:archiveSlug`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicDocumentArchivePage.vue',
          ),
        },
        {
          name: 'documents-public-detail',
          path: `${documentsFeatureDefinition.publicPath}/:documentId`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicDocumentDetailPage.vue',
          ),
        },
      )
    })
  },
})
