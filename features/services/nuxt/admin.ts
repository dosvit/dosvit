import { createResolver, defineNuxtModule, extendPages } from '@nuxt/kit'

import { servicesFeatureDefinition } from '../definition'

const resolver = createResolver(import.meta.url)

export default defineNuxtModule({
  meta: {
    name: `@dosvit/${servicesFeatureDefinition.key}/admin`,
    compatibility: {
      nuxt: '>=4.5.1',
    },
  },
  setup() {
    extendPages((pages) => {
      pages.push(
        {
          name: `${servicesFeatureDefinition.key}-admin-index`,
          path: servicesFeatureDefinition.adminPath,
          file: resolver.resolve(
            '../runtime/app/pages/AdminServicesListPage.vue',
          ),
        },
        {
          name: `${servicesFeatureDefinition.key}-admin-create`,
          path: `${servicesFeatureDefinition.adminPath}/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminServiceFormPage.vue',
          ),
        },
        {
          name: `${servicesFeatureDefinition.key}-admin-sections`,
          path: `${servicesFeatureDefinition.adminPath}/sections`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminServiceSectionsPage.vue',
          ),
        },
        {
          name: `${servicesFeatureDefinition.key}-admin-section-create`,
          path: `${servicesFeatureDefinition.adminPath}/sections/new`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminServiceSectionFormPage.vue',
          ),
        },
        {
          name: `${servicesFeatureDefinition.key}-admin-section-edit`,
          path: `${servicesFeatureDefinition.adminPath}/sections/:sectionId`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminServiceSectionFormPage.vue',
          ),
        },
        {
          name: `${servicesFeatureDefinition.key}-admin-about`,
          path: `${servicesFeatureDefinition.adminPath}/about`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminServicesAboutPage.vue',
          ),
        },
        {
          name: `${servicesFeatureDefinition.key}-admin-edit`,
          path: `${servicesFeatureDefinition.adminPath}/:serviceId`,
          file: resolver.resolve(
            '../runtime/app/pages/AdminServiceFormPage.vue',
          ),
        },
      )
    })
  },
})
