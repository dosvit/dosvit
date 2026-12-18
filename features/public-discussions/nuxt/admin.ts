import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { publicDiscussionsFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${publicDiscussionsFeatureDefinition.key}/admin`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    const base = publicDiscussionsFeatureDefinition.adminPath
    extendPages((pages) => {
      pages.push(
        {
          name: 'public-discussions-admin-index',
          path: base,
          file: resolver.resolve(
            '../runtime/app/pages/AdminPublicDiscussionsPage.vue',
          ),
        },
        {
          name: 'public-discussions-admin-act-create',
          path: `${base}/acts/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminPublicDiscussionActPage.vue',
          ),
        },
        {
          name: 'public-discussions-admin-act',
          path: `${base}/acts/:id`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminPublicDiscussionActPage.vue',
          ),
        },
        {
          name: 'public-discussions-admin-consultation-create',
          path: `${base}/consultations/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminPublicDiscussionConsultationPage.vue',
          ),
        },
        {
          name: 'public-discussions-admin-consultation',
          path: `${base}/consultations/:id`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminPublicDiscussionConsultationPage.vue',
          ),
        },
        {
          name: 'public-discussions-admin-settings',
          path: `${base}/settings`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminPublicDiscussionSettingsPage.vue',
          ),
        },
        {
          name: 'public-discussions-admin-moderation',
          path: `${base}/moderation`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminPublicDiscussionModerationPage.vue',
          ),
        },
        {
          name: 'public-discussions-admin-dictionaries',
          path: `${base}/dictionaries`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminPublicDiscussionDictionariesPage.vue',
          ),
        },
      )
    })
  },
})
