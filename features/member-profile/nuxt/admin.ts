import { addComponent, createResolver, defineNuxtModule } from '@nuxt/kit'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: '@dosvit/member-profile/admin',
    compatibility: { nuxt: '>=4.5.1' },
  },
  setup() {
    addComponent({
      name: 'MemberPicker',
      filePath: resolver.resolve('../runtime/app/components/MemberPicker.vue'),
    })
  },
})
