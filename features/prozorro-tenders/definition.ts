export const prozorroTendersFeatureDefinition = {
  key: 'prozorro-tenders',
  label: 'Закупівлі Prozorro',
  publicPath: '/prozorro-tenders',
  adminPath: '/prozorro-tenders',
  permissions: {
    readAdmin: 'prozorro-tenders:read-admin',
    configure: 'prozorro-tenders:configure',
    synchronize: 'prozorro-tenders:synchronize',
  },
  authoritativeLegacyVersions: ['1.0.3-beta.2', '1.0.3-beta.3'],
} as const
