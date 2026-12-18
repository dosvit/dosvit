import { featureIconNames } from '@dosvit/feature-registry/feature-icons'
import tailwindcss from '@tailwindcss/vite'

import { publicFeatureNuxtModules } from './app/platform/features'
import { loadPublicAuthConfig } from './auth/logto-config'

const dosvitApiBaseUrl =
  process.env.NUXT_PUBLIC_DOSVIT_API_BASE_URL ?? 'http://127.0.0.1:4000'
const publicAuth = loadPublicAuthConfig(process.env)
const authModules = publicAuth.enabled ? ['@logto/nuxt'] : []
/*
 * Icons used inside @dosvit/ui. Nuxt Icon's `scan` only walks this project's
 * own sources, so icons rendered from a workspace package are never bundled
 * and silently render as nothing.
 */
const uiKitIconNames = [
  'lucide:calendar',
  'lucide:check',
  'lucide:chevron-down',
  'lucide:chevron-left',
  'lucide:chevron-right',
  'lucide:chevron-up',
  'lucide:chevrons-up-down',
  'lucide:minus',
  'lucide:search',
  'lucide:x',
]

const publicIconNames = [
  'lucide:a-arrow-down',
  'lucide:a-arrow-up',
  'lucide:archive',
  'lucide:arrow-left',
  'lucide:arrow-right',
  'lucide:arrow-up-right',
  'lucide:building-2',
  'lucide:calendar-x',
  'lucide:check',
  'lucide:circle-alert',
  'lucide:circle-check-big',
  'lucide:circle-play',
  'lucide:circle-stop',
  'lucide:contrast',
  'lucide:download',
  'lucide:equal',
  'lucide:external-link',
  'lucide:folder-open',
  'lucide:image-off',
  'lucide:inbox',
  'lucide:info',
  'lucide:loader-circle',
  'lucide:menu',
  'lucide:message-circle',
  'lucide:monitor',
  'lucide:moon',
  'lucide:plus',
  'lucide:search',
  'lucide:search-x',
  'lucide:share-2',
  'lucide:sun',
  'lucide:thumbs-down',
  'lucide:thumbs-up',
  'lucide:triangle-alert',
  'lucide:user-round',
  'lucide:x',
] as const

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  experimental: {
    // Feature availability comes from the municipality bootstrap contract;
    // Nuxt's deploy-manifest polling is redundant and produces a dev-only
    // request for a non-existent builds/meta/dev.json asset.
    appManifest: false,
  },
  modules: [
    'shadcn-nuxt',
    '@nuxt/icon',
    ...authModules,
    '@dosvit/member-profile/nuxt/public',
    ...publicFeatureNuxtModules,
  ],
  css: ['~/assets/css/main.css'],
  shadcn: {
    prefix: '',
    componentDir: './app/components/ui',
  },
  icon: {
    /*
     * Render icons as inline <svg>, not as a masked <span>.
     *
     * The kit styles its icons through descendant selectors — `[&_svg]:size-4`
     * on Button, `has-[>svg]` on Alert — so with the default CSS mode every
     * one of those rules silently misses: unsized icons, and an Alert icon
     * laid into a zero-width column on top of its own title.
     */
    mode: 'svg',
    clientBundle: {
      // Landing shortcuts resolve feature icons from the shared TypeScript
      // registry, which Nuxt Icon's component-prop discovery cannot see, so
      // ship them explicitly alongside the chrome icons.
      icons: [
        ...new Set([
          ...publicIconNames,
          ...featureIconNames,
          ...uiKitIconNames,
        ]),
      ],
      scan: true,
    },
  },
  vite: {
    plugins: [tailwindcss()],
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
    dosvitMunicipalityHost:
      process.env.NUXT_PUBLIC_DOSVIT_MUNICIPALITY_HOST ?? '',
    dosvitApiResource: publicAuth.enabled ? publicAuth.logto.resources[0] : '',
    dosvitSystemOrganizationId: publicAuth.enabled
      ? publicAuth.systemOrganizationId
      : '',
    ...(publicAuth.enabled ? { logto: publicAuth.logto } : {}),
    public: {
      dosvitApiBaseUrl,
      dosvitLogtoAccountCenterEndpoint: publicAuth.enabled
        ? publicAuth.logto.endpoint
        : '',
      dosvitLogtoAccountCenterReturnOrigin: publicAuth.enabled
        ? publicAuth.logto.customRedirectBaseUrl
        : '',
      dosvitPublicAuthEnabled: publicAuth.enabled,
      dosvitMunicipalityHost:
        process.env.NUXT_PUBLIC_DOSVIT_MUNICIPALITY_HOST ?? '',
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
      title: 'DOSVIT',
      meta: [
        {
          name: 'description',
          content: 'Цифровий простір громади на платформі DOSVIT.',
        },
      ],
      link: [
        {
          rel: 'sitemap',
          type: 'application/xml',
          href: '/sitemap.xml',
        },
      ],
    },
  },
  typescript: {
    strict: true,
    typeCheck: true,
  },
})
