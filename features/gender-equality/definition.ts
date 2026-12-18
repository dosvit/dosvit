export const genderEqualityFeatureDefinition = {
  key: 'gender-equality',
  label: 'Гендерна рівність',
  publicPath: '/gender-equality',
  adminPath: '/gender-equality',
  permissions: {
    read: 'gender-equality:read',
    write: 'gender-equality:write',
  },
  authoritativeLegacyVersion: '0.0.1-beta.2',
} as const
