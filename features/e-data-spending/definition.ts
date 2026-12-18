export const eDataSpendingFeatureDefinition = {
  key: 'e-data-spending',
  label: 'Використання публічних коштів',
  publicPath: '/e-data-spending',
  adminPath: '/e-data-spending',
  permissions: {
    readAdmin: 'e-data-spending:read-admin',
    configure: 'e-data-spending:configure',
    synchronize: 'e-data-spending:synchronize',
  },
  authoritativeLegacyVersions: ['0.0.3-beta.7'],
} as const
