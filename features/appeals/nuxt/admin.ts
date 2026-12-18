import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { appealsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${appealsFeatureDefinition.key}/admin`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    const base = appealsFeatureDefinition.adminPath
    extendPages((pages) => {
      pages.push(
        {
          name: 'appeals-admin-dashboard',
          path: base,
          file: resolver.resolve(
            '../runtime/app/pages/AdminAppealsDashboardPage.vue',
          ),
        },
        {
          name: 'appeals-admin-list',
          path: `${base}/list`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminAppealsListPage.vue',
          ),
        },
        {
          name: 'appeals-admin-create',
          path: `${base}/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminAppealCreatePage.vue',
          ),
        },
        {
          name: 'appeals-admin-settings',
          path: `${base}/settings`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminAppealSettingsPage.vue',
          ),
        },
        {
          name: 'appeals-admin-workflow',
          path: `${base}/workflow`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminAppealWorkflowPage.vue',
          ),
        },
        {
          name: 'appeals-admin-dictionaries',
          path: `${base}/topics`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminAppealDictionariesPage.vue',
          ),
        },
        {
          name: 'appeals-admin-detail',
          path: `${base}/:id`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminAppealDetailPage.vue',
          ),
        },
      )
    })
  },
})
