export const openBudgetFeatureDefinition = {
  key: 'open-budget',
  label: 'Відкритий бюджет',
  publicPath: '/open-budget',
  adminPath: '/open-budget',
  permissions: {
    readAdmin: 'open-budget:read-admin',
    configure: 'open-budget:configure',
    manageData: 'open-budget:manage-data',
  },
  authoritativeLegacyVersions: ['1.1.0-beta.6'],
} as const
