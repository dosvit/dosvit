import {
  createResolver,
  defineNuxtModule,
  extendPages,
  extendRouteRules,
} from '@nuxt/kit'

import { participationBudgetFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${participationBudgetFeatureDefinition.key}/admin`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push({
        name: `${participationBudgetFeatureDefinition.key}-admin-index`,
        path: participationBudgetFeatureDefinition.adminPath,
        file: resolver.resolve(
          '../runtime/app/pages/AdminParticipationBudgetPage.vue',
        ),
      })
    })
    extendRouteRules(participationBudgetFeatureDefinition.adminPath, {
      headers: {
        'content-security-policy':
          participationBudgetFeatureDefinition.provider.contentSecurityPolicy,
      },
    })
  },
})
