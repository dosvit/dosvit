import {
  featureIconName,
  featureIconKeys as sharedFeatureIconKeys,
  featureIconNames as sharedFeatureIconNames,
} from '@dosvit/feature-registry/feature-icons'

/**
 * Nuxt UI resolves icons through component names (`i-lucide-<name>`), while the
 * shared registry stores Iconify names (`lucide:<name>`). Adapt rather than
 * keeping a second list that can silently diverge from the public host.
 */
const toNuxtUiIconName = (iconifyName: string): string =>
  `i-${iconifyName.replace(':', '-')}`

export const featureIcon = (featureKey: string): string =>
  toNuxtUiIconName(featureIconName(featureKey))

export const featureIconKeys = sharedFeatureIconKeys

export const featureIconNames = Object.freeze(
  sharedFeatureIconNames.map(toNuxtUiIconName),
)
