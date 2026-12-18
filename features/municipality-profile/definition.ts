export const municipalityProfileFeatureDefinition = {
  key: 'municipality-profile',
  label: 'Профіль громади',
  publicPath: '/about',
  adminPath: '/municipality-profile',
  writePermission: 'municipality-profile:write',
  permissions: {
    profileWrite: 'municipality-profile:write',
    feedbackRead: 'municipality-profile:feedback:read',
    feedbackManage: 'municipality-profile:feedback:manage',
  },
} as const
