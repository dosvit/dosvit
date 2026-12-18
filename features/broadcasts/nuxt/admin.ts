import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { broadcastsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${broadcastsFeatureDefinition.key}/admin`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${broadcastsFeatureDefinition.key}-admin-index`,
          path: broadcastsFeatureDefinition.adminPath,
          file: resolver.resolve(
            '../runtime/app/pages/AdminBroadcastsListPage.vue',
          ),
        },
        {
          name: `${broadcastsFeatureDefinition.key}-admin-about`,
          path: `${broadcastsFeatureDefinition.adminPath}/about`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminBroadcastsAboutPage.vue',
          ),
        },
        {
          name: `${broadcastsFeatureDefinition.key}-admin-create`,
          path: `${broadcastsFeatureDefinition.adminPath}/new/:videoKind`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminBroadcastFormPage.vue',
          ),
        },
        {
          name: `${broadcastsFeatureDefinition.key}-admin-edit`,
          path: `${broadcastsFeatureDefinition.adminPath}/:broadcastId`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminBroadcastFormPage.vue',
          ),
        },
      )
    })
  },
})
