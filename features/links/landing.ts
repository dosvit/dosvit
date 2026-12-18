import { linksFeatureDefinition } from './definition'

export type LinksLandingContribution = {
  readonly key: 'links.external-links'
  readonly featureKey: 'links'
  readonly label: 'Сторонні сервіси'
  readonly componentName: 'LinksExternalLinks'
  readonly dataProcedure: 'links.list'
  readonly legacyWidget: {
    readonly applicationName: 'links'
    readonly name: 'external_links'
  }
}

/**
 * Compile-time replacement for the missing legacy widget script. Landing owns
 * placement; Links owns this key, its data procedure, and its card component.
 */
export const linksExternalLinksLandingContribution = {
  key: 'links.external-links',
  featureKey: linksFeatureDefinition.key,
  label: linksFeatureDefinition.label,
  componentName: 'LinksExternalLinks',
  dataProcedure: 'links.list',
  legacyWidget: {
    applicationName: 'links',
    name: 'external_links',
  },
} as const satisfies LinksLandingContribution
