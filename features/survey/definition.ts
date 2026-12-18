export const surveyFeatureDefinition = {
  key: 'survey',
  label: 'Опитування',
  publicPath: '/survey',
  adminPath: '/survey',
  permissions: {
    read: 'survey:read',
    write: 'survey:write',
    publish: 'survey:publish',
    moderate: 'survey:moderate',
    dictionaries: 'survey:dictionaries',
    export: 'survey:export',
  },
  authoritativeLegacyVersion: '0.1.1-beta.18',
} as const
