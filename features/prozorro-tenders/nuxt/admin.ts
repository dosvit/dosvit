import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { prozorroTendersFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${prozorroTendersFeatureDefinition.key}/admin`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${prozorroTendersFeatureDefinition.key}-admin-index`,
          path: prozorroTendersFeatureDefinition.adminPath,
          file: resolver.resolve(
            '../runtime/app/pages/AdminProzorroTendersOverviewPage.vue',
          ),
        },
        {
          name: `${prozorroTendersFeatureDefinition.key}-admin-settings`,
          path: `${prozorroTendersFeatureDefinition.adminPath}/settings`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminProzorroTendersSettingsPage.vue',
          ),
        },
      )
    })
  },
})
