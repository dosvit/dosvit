import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { enterprisesRegistryFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${enterprisesRegistryFeatureDefinition.key}/admin`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${enterprisesRegistryFeatureDefinition.key}-admin-index`,
          path: enterprisesRegistryFeatureDefinition.adminPath,
          file: resolver.resolve(
            '../runtime/app/pages/AdminEnterprisesListPage.vue',
          ),
        },
        {
          name: `${enterprisesRegistryFeatureDefinition.key}-admin-create`,
          path: `${enterprisesRegistryFeatureDefinition.adminPath}/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminEnterpriseFormPage.vue',
          ),
        },
        {
          name: `${enterprisesRegistryFeatureDefinition.key}-admin-dictionaries`,
          path: `${enterprisesRegistryFeatureDefinition.adminPath}/dictionaries`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminEnterpriseDictionariesPage.vue',
          ),
        },
        {
          name: `${enterprisesRegistryFeatureDefinition.key}-admin-edit`,
          path: `${enterprisesRegistryFeatureDefinition.adminPath}/:enterpriseId`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminEnterpriseFormPage.vue',
          ),
        },
      )
    })
  },
})
