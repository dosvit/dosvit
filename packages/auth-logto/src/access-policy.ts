/**
 * Canonical DOSVIT API permissions requested by clients and assigned through
 * Logto organization roles. Identity/profile scopes owned by Logto itself are
 * deliberately kept in the Nuxt client configs.
 */
export const dosvitMemberApiScopes = [
  'member-profile:self',
  'appeals:submit',
  'petitions:submit',
  'petitions:sign',
  'jobs:applications',
] as const

/**
 * A manager can operate ordinary municipality features but cannot change
 * municipality feature enablement, manage membership, or trigger privileged
 * upstream synchronizations.
 */
export const dosvitManagerApiScopes = [
  'municipality-profile:write',
  'municipality-profile:feedback:read',
  'municipality-profile:feedback:manage',
  'member-profile:self',
  'member-profile:read-admin',
  'staff-profile:self',
  'notifications:manage',
  'appeals:submit',
  'appeals:read-admin',
  'appeals:moderate',
  'appeals:manage-dictionaries',
  'appeals:configure',
  'appeals:export-sensitive',
  'appeals:replay-notifications',
  'petitions:submit',
  'petitions:sign',
  'petitions:read-admin',
  'petitions:moderate',
  'petitions:answer',
  'petitions:configure',
  'petitions:manage-dictionaries',
  'petitions:read-signers',
  'petitions:export-sensitive',
  'petitions:replay-notifications',
  'jobs:read',
  'jobs:write',
  'jobs:publish',
  'jobs:applications',
  'jobs:dictionaries',
  'jobs:settings',
  'jobs:statistics',
  'prozorro-tenders:read-admin',
  'prozorro-tenders:configure',
  'open-budget:read-admin',
  'open-budget:configure',
  'open-budget:manage-data',
  'e-data-spending:read-admin',
  'e-data-spending:configure',
  'gender-equality:read',
  'gender-equality:write',
  'budget-simulator:read',
  'budget-simulator:write',
  'participation-budget:read',
  'participation-budget:write',
  'broadcasts:read',
  'broadcasts:write',
  'broadcasts:publish',
  'calendar:read',
  'calendar:write',
  'calendar:publish',
  'calendar:dictionaries',
  'community-structure:read',
  'community-structure:write',
  'community-structure:dictionaries',
  'enterprises-registry:read',
  'enterprises-registry:write',
  'enterprises-registry:dictionaries',
  'documents:read',
  'documents:write',
  'documents:publish',
  'documents:dictionaries',
  'documents:archives',
  'economic-profile:read',
  'economic-profile:write',
  'economic-profile:publish',
  'invest-projects:read',
  'invest-projects:write',
  'invest-projects:publish',
  'invest-projects:dictionaries',
  'links:read',
  'links:write',
  'landing:read',
  'landing:write',
  'news:read',
  'news:write',
  'news:publish',
  'news:dictionaries',
  'public-discussions:read',
  'public-discussions:write',
  'public-discussions:publish',
  'public-discussions:moderate',
  'public-discussions:dictionaries',
  'services:read',
  'services:write',
  'services:publish',
  'services:settings',
  'survey:read',
  'survey:write',
  'survey:publish',
  'survey:moderate',
  'survey:dictionaries',
  'survey:export',
  'static-pages:read',
  'static-pages:write',
  'static-pages:groups',
  'static-pages:publish',
] as const

export const dosvitAdminOnlyApiScopes = [
  'prozorro-tenders:synchronize',
  'e-data-spending:synchronize',
  'municipality-features:manage',
  'members:manage',
] as const

export const dosvitAdminApiScopes = [
  ...dosvitManagerApiScopes,
  ...dosvitAdminOnlyApiScopes,
] as const

/**
 * Platform operator scopes come only from the configured system organization:
 * a verified admin ID-token role attached to it, or an access token issued for
 * it. Municipality access tokens and municipality-local role assignments
 * cannot grant this policy.
 */
export const dosvitPlatformOperatorApiScopes = [
  ...dosvitAdminApiScopes,
  'platform:operate',
] as const

export const dosvitOrganizationRoleApiScopes = {
  member: dosvitMemberApiScopes,
  manager: dosvitManagerApiScopes,
  admin: dosvitAdminApiScopes,
  'platform-operator': dosvitPlatformOperatorApiScopes,
} as const

export type DosvitOrganizationRole =
  keyof typeof dosvitOrganizationRoleApiScopes
