export const participationBudgetFeatureDefinition = {
  key: 'participation-budget',
  legacyKey: 'pb-integration',
  label: 'Бюджет участі',
  publicPath: '/participation-budget',
  adminPath: '/participation-budget',
  permissions: {
    read: 'participation-budget:read',
    write: 'participation-budget:write',
  },
  authoritativeLegacyVersion: '0.0.3-beta.3',
  provider: {
    embedding: 'external-link-only',
    contentSecurityPolicy: "frame-src 'none'; child-src 'none'",
  },
} as const
