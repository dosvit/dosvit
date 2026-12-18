import {
  addComponent,
  createResolver,
  defineNuxtModule,
  extendPages,
} from '@nuxt/kit'

import { landingFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${landingFeatureDefinition.key}/public`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    addComponent({
      name: 'LandingPageSurface',
      filePath: resolver.resolve(
        '../runtime/app/components/LandingPageSurface.vue',
      ),
    })
    extendPages((pages) => {
      pages.push({
        name: `${landingFeatureDefinition.key}-public-index`,
        path: landingFeatureDefinition.publicPath,
        file: resolver.resolve('../runtime/app/pages/PublicLandingPage.vue'),
      })
    })
  },
})
