import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { staticPagesFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${staticPagesFeatureDefinition.key}/admin`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${staticPagesFeatureDefinition.key}-admin-index`,
          path: staticPagesFeatureDefinition.adminPath,
          file: resolver.resolve(
            '../runtime/app/pages/AdminStaticPagesListPage.vue',
          ),
        },
        {
          name: `${staticPagesFeatureDefinition.key}-admin-create`,
          path: `${staticPagesFeatureDefinition.adminPath}/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminStaticPageFormPage.vue',
          ),
        },
        {
          name: `${staticPagesFeatureDefinition.key}-admin-groups`,
          path: `${staticPagesFeatureDefinition.adminPath}/groups`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminStaticPageGroupsPage.vue',
          ),
        },
        {
          name: `${staticPagesFeatureDefinition.key}-admin-edit`,
          path: `${staticPagesFeatureDefinition.adminPath}/:pageId`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminStaticPageFormPage.vue',
          ),
        },
      )
    })
  },
})
