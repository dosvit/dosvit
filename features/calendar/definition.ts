/**
 * Production migration behavior is pinned to Calendar beta.20. Beta.21 only
 * added legacy File timestamps to action-log snapshots; it introduced no
 * product behavior, so this target slice retains no beta.21-only feature.
 */
export const calendarFeatureDefinition = {
  key: 'calendar',
  label: 'Календар подій',
  publicPath: '/calendar',
  adminPath: '/calendar',
  permissions: {
    read: 'calendar:read',
    write: 'calendar:write',
    publish: 'calendar:publish',
    dictionaries: 'calendar:dictionaries',
  },
  authoritativeLegacyVersion: '0.0.1-beta.20',
} as const
