export const appealsFeatureDefinition = {
  key: 'appeals',
  label: 'Звернення громадян',
  publicPath: '/appeals',
  adminPath: '/appeals',
  objectOwnerFeature: 'appeals',
  permissions: {
    submit: 'appeals:submit',
    readAdmin: 'appeals:read-admin',
    moderate: 'appeals:moderate',
    dictionaries: 'appeals:manage-dictionaries',
    configure: 'appeals:configure',
    exportSensitive: 'appeals:export-sensitive',
    replayNotifications: 'appeals:replay-notifications',
  },
} as const
