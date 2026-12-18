import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { communityStructureFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${communityStructureFeatureDefinition.key}/admin`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${communityStructureFeatureDefinition.key}-admin-index`,
          path: communityStructureFeatureDefinition.adminPath,
          file: resolver.resolve(
            '../runtime/app/pages/AdminCommunityStructureListPage.vue',
          ),
        },
        {
          name: `${communityStructureFeatureDefinition.key}-admin-create`,
          path: `${communityStructureFeatureDefinition.adminPath}/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminCommunityStructureFormPage.vue',
          ),
        },
        {
          name: `${communityStructureFeatureDefinition.key}-admin-dictionaries`,
          path: `${communityStructureFeatureDefinition.adminPath}/dictionaries`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminCommunityStructureDictionariesPage.vue',
          ),
        },
        {
          name: `${communityStructureFeatureDefinition.key}-admin-edit`,
          path: `${communityStructureFeatureDefinition.adminPath}/:unitId`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminCommunityStructureFormPage.vue',
          ),
        },
      )
    })
  },
})
