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
    name: `@dosvit/${participationBudgetFeatureDefinition.key}/public`,
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push({
        name: `${participationBudgetFeatureDefinition.key}-public-index`,
        path: participationBudgetFeatureDefinition.publicPath,
        file: resolver.resolve(
          '../runtime/app/pages/PublicParticipationBudgetPage.vue',
        ),
      })
    })
    extendRouteRules(participationBudgetFeatureDefinition.publicPath, {
      headers: {
        'content-security-policy':
          participationBudgetFeatureDefinition.provider.contentSecurityPolicy,
      },
    })
  },
})
