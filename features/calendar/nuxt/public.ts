import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { calendarFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${calendarFeatureDefinition.key}/public`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${calendarFeatureDefinition.key}-public-index`,
          path: calendarFeatureDefinition.publicPath,
          file: resolver.resolve(
            '../runtime/app/pages/PublicCalendarIndexPage.vue',
          ),
        },
        {
          name: `${calendarFeatureDefinition.key}-public-detail`,
          path: `${calendarFeatureDefinition.publicPath}/:eventSlug`,
          file: resolver.resolve(
            '../runtime/app/pages/PublicCalendarEventPage.vue',
          ),
        },
      )
    })
  },
})
