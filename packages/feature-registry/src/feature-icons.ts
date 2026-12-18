/**
 * Canonical feature iconography, shared by both hosts.
 *
 * Names are stored in Iconify form (`lucide:<name>`). The administration host
 * renders Nuxt UI, which expects the `i-lucide-<name>` component form, so it
 * adapts these names rather than keeping a second list that can drift.
 */
const featureIconByKey = {
  appeals: 'lucide:inbox',
  broadcasts: 'lucide:video',
  'budget-simulator': 'lucide:calculator',
  calendar: 'lucide:calendar-days',
  'community-structure': 'lucide:network',
  documents: 'lucide:files',
  'e-data-spending': 'lucide:receipt-text',
  'economic-profile': 'lucide:chart-no-axes-combined',
  'enterprises-registry': 'lucide:building-2',
  'gender-equality': 'lucide:equal',
  'invest-projects': 'lucide:chart-spline',
  jobs: 'lucide:briefcase-business',
  landing: 'lucide:panels-top-left',
  links: 'lucide:link',
  'municipality-profile': 'lucide:landmark',
  news: 'lucide:newspaper',
  'open-budget': 'lucide:chart-pie',
  'participation-budget': 'lucide:vote',
  petitions: 'lucide:signature',
  'prozorro-tenders': 'lucide:shopping-cart',
  'public-discussions': 'lucide:messages-square',
  services: 'lucide:hand-platter',
  'static-pages': 'lucide:file-text',
  survey: 'lucide:clipboard-list',
} as const satisfies Readonly<Record<string, string>>

export const fallbackFeatureIconName = 'lucide:layout-grid'

/** Resolves the Iconify icon name for a feature key. */
export const featureIconName = (featureKey: string): string =>
  featureIconByKey[featureKey as keyof typeof featureIconByKey] ??
  fallbackFeatureIconName

export const featureIconKeys = Object.freeze(Object.keys(featureIconByKey))

/** Every icon name a host must bundle, including the fallback. */
export const featureIconNames = Object.freeze([
  ...new Set([...Object.values(featureIconByKey), fallbackFeatureIconName]),
])
