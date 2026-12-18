import { featureIconNames } from './app/platform/feature-icons'
import { adminFeatureNuxtModules } from './app/platform/features'
import { loadAdminProxyAuthConfig } from './auth/proxy-auth-config'
import { loadAdminSupportUrl } from './support/support-config'

const dosvitApiBaseUrl =
  process.env.NUXT_PUBLIC_DOSVIT_API_BASE_URL ?? 'http://127.0.0.1:4000'
const adminAuth = loadAdminProxyAuthConfig(process.env)
const dosvitSupportUrl = loadAdminSupportUrl(process.env)
const adminIconNames = [
  ...new Set([
    ...featureIconNames,
    'i-lucide-arrow-down',
    'i-lucide-arrow-left',
    'i-lucide-arrow-right',
    'i-lucide-arrow-up',
    'i-lucide-bell',
    'i-lucide-briefcase-business',
    'i-lucide-circle-plus',
    'i-lucide-clipboard-list',
    'i-lucide-copy',
    'i-lucide-download',
    'i-lucide-external-link',
    'i-lucide-file-down',
    'i-lucide-file-plus-2',
    'i-lucide-file-signature',
    'i-lucide-folder-search',
    'i-lucide-house',
    'i-lucide-id-card',
    'i-lucide-image-off',
    'i-lucide-images',
    'i-lucide-info',
    'i-lucide-landmark',
    'i-lucide-layout-grid',
    'i-lucide-life-buoy',
    'i-lucide-list-tree',
    'i-lucide-log-out',
    'i-lucide-map-pin',
    'i-lucide-menu',
    'i-lucide-message-circle',
    'i-lucide-message-square-text',
    'i-lucide-paperclip',
    'i-lucide-plus',
    'i-lucide-search',
    'i-lucide-thumbs-down',
    'i-lucide-thumbs-up',
    'i-lucide-upload',
    'i-lucide-users',
    'i-lucide-users-round',
    'i-lucide-x',
  ]),
]

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  experimental: {
    // DOSVIT feature enablement is resolved from platform bootstrap, not from
    // Nuxt deployment manifests.
    appManifest: false,
  },
  modules: [
    '@nuxt/ui',
    '@dosvit/member-profile/nuxt/admin',
    '@dosvit/staff-profile/nuxt/admin',
    ...adminFeatureNuxtModules,
  ],
  ui: {
    fonts: false,
    colorMode: false,
  },
  icon: {
    clientBundle: {
      // The shared rail resolves feature icons from a TypeScript registry and
      // uses UIcon directly. Nuxt Icon's default component-prop discovery does
      // not see those names, so ship every locally referenced icon with the
      // admin host instead of leaving first render dependent on an icon API.
      icons: adminIconNames.map((name) =>
        name.replace(/^i-lucide-/u, 'lucide:'),
      ),
      scan: true,
    },
  },
  css: ['~/assets/css/main.css'],
  vite: {
    resolve: {
      dedupe: ['@orpc/contract', 'zod'],
    },
    ssr: {
      noExternal: ['@orpc/contract', 'zod'],
    },
  },
  runtimeConfig: {
    dosvitApiBaseUrl,
    dosvitBrowserRegressionRoleTokens:
      process.env.DOSVIT_BROWSER_REGRESSION === 'true'
        ? {
            manager: process.env.DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN ?? '',
            member: process.env.DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN ?? '',
            admin: process.env.DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN ?? '',
            platformOperator:
              process.env.DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN ??
              '',
          }
        : { manager: '', member: '', admin: '', platformOperator: '' },
    dosvitAdminHostMap: process.env.NUXT_DOSVIT_ADMIN_HOST_MAP ?? '{}',
    dosvitMunicipalityHost:
      process.env.NUXT_PUBLIC_DOSVIT_MUNICIPALITY_HOST ?? '',
    dosvitAdminProxyAuthEnabled: adminAuth.enabled,
    public: {
      dosvitApiBaseUrl,
      // Marks the host for the shared transport, which confirms saves here
      // whether or not sign-in is enabled.
      dosvitAdministration: true,
      dosvitAdminAuthEnabled: adminAuth.enabled,
      dosvitMunicipalityHost:
        process.env.NUXT_PUBLIC_DOSVIT_MUNICIPALITY_HOST ?? '',
      dosvitSupportUrl,
    },
  },
  devtools: {
    enabled: process.env.DOSVIT_BROWSER_REGRESSION !== 'true',
  },
  app: {
    head: {
      htmlAttrs: {
        lang: 'uk',
      },
      title: 'Керування · DOSVIT',
      meta: [
        {
          name: 'description',
          content: 'Панель керування громадою на платформі DOSVIT.',
        },
      ],
    },
  },
  typescript: {
    strict: true,
    typeCheck: true,
  },
})
