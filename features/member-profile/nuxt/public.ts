import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: '@dosvit/member-profile/public',
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push({
        name: 'member-profile-self',
        path: '/profile',
        file: resolver.resolve(
          '../runtime/app/pages/PublicMemberProfilePage.vue',
        ),
      })
    })
  },
})
