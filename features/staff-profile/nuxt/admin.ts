import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: '@dosvit/staff-profile/admin',
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    extendPages((pages) => {
      pages.push({
        name: 'staff-profile-self',
        path: '/staff-profile',
        file: resolver.resolve('../runtime/app/pages/StaffProfilePage.vue'),
      })
    })
  },
})
