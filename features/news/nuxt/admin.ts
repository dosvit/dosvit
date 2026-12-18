import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { newsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${newsFeatureDefinition.key}/admin`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${newsFeatureDefinition.key}-admin-index`,
          path: newsFeatureDefinition.adminPath,
          file: resolver.resolve('../runtime/app/pages/AdminNewsListPage.vue'),
        },
        {
          name: `${newsFeatureDefinition.key}-admin-create`,
          path: `${newsFeatureDefinition.adminPath}/new`,
          file: resolver.resolve('../runtime/app/pages/AdminNewsFormPage.vue'),
        },
        {
          name: `${newsFeatureDefinition.key}-admin-dictionaries`,
          path: `${newsFeatureDefinition.adminPath}/dictionaries`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminNewsDictionariesPage.vue',
          ),
        },
        {
          name: `${newsFeatureDefinition.key}-admin-edit`,
          path: `${newsFeatureDefinition.adminPath}/:articleId`,
          file: resolver.resolve('../runtime/app/pages/AdminNewsFormPage.vue'),
        },
      )
    })
  },
})
