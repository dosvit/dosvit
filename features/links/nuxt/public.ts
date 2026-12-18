import {
  addComponent,
  createResolver,
  defineNuxtModule,
  extendPages,
} from '@nuxt/kit'

import { linksFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${linksFeatureDefinition.key}/public`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    addComponent({
      name: 'LinksExternalLinks',
      filePath: resolver.resolve(
        '../runtime/app/components/LinksExternalLinks.vue',
      ),
    })
    extendPages((pages) => {
      pages.push({
        name: `${linksFeatureDefinition.key}-public-index`,
        path: linksFeatureDefinition.publicPath,
        file: resolver.resolve('../runtime/app/pages/PublicLinksPage.vue'),
      })
    })
  },
})
