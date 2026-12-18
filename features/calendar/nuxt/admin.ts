import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { calendarFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${calendarFeatureDefinition.key}/admin`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${calendarFeatureDefinition.key}-admin-index`,
          path: calendarFeatureDefinition.adminPath,
          file: resolver.resolve(
            '../runtime/app/pages/AdminCalendarListPage.vue',
          ),
        },
        {
          name: `${calendarFeatureDefinition.key}-admin-create`,
          path: `${calendarFeatureDefinition.adminPath}/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminCalendarFormPage.vue',
          ),
        },
        {
          name: `${calendarFeatureDefinition.key}-admin-dictionaries`,
          path: `${calendarFeatureDefinition.adminPath}/dictionaries`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminCalendarDictionariesPage.vue',
          ),
        },
        {
          name: `${calendarFeatureDefinition.key}-admin-edit`,
          path: `${calendarFeatureDefinition.adminPath}/:eventId`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminCalendarFormPage.vue',
          ),
        },
      )
    })
  },
})
