import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { documentsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${documentsFeatureDefinition.key}/admin`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: 'documents-admin-index',
          path: documentsFeatureDefinition.adminPath,
          file: resolver.resolve(
            '../runtime/app/pages/AdminDocumentsListPage.vue',
          ),
        },
        {
          name: 'documents-admin-create',
          path: `${documentsFeatureDefinition.adminPath}/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminDocumentFormPage.vue',
          ),
        },
        {
          name: 'documents-admin-archives',
          path: `${documentsFeatureDefinition.adminPath}/archives`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminDocumentArchivesPage.vue',
          ),
        },
        {
          name: 'documents-admin-dictionaries',
          path: `${documentsFeatureDefinition.adminPath}/dictionaries`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminDocumentDictionariesPage.vue',
          ),
        },
        {
          name: 'documents-admin-statistics',
          path: `${documentsFeatureDefinition.adminPath}/statistics`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminDocumentStatisticsPage.vue',
          ),
        },
        {
          name: 'documents-admin-bulk',
          path: `${documentsFeatureDefinition.adminPath}/bulk`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminDocumentBulkPage.vue',
          ),
        },
        {
          name: 'documents-admin-archive-create',
          path: `${documentsFeatureDefinition.adminPath}/archives/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminDocumentArchiveFormPage.vue',
          ),
        },
        {
          name: 'documents-admin-archive-edit',
          path: `${documentsFeatureDefinition.adminPath}/archives/:archiveSlug`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminDocumentArchiveFormPage.vue',
          ),
        },
        {
          name: 'documents-admin-edit',
          path: `${documentsFeatureDefinition.adminPath}/:documentId`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminDocumentFormPage.vue',
          ),
        },
      )
    })
  },
})
