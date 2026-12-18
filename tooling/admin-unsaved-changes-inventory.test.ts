import { readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourceRoots = [
  resolve(workspaceRoot, 'apps/admin-web/app/pages'),
  resolve(workspaceRoot, 'features'),
]

const collectVueFiles = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (['node_modules', '.nuxt', '.output', '.turbo'].includes(entry.name)) {
      return []
    }
    const path = resolve(directory, entry.name)
    return entry.isDirectory()
      ? collectVueFiles(path)
      : entry.isFile() && entry.name.endsWith('.vue')
        ? [path]
        : []
  })

const workspacePath = (path: string): string => relative(workspaceRoot, path)
const readSource = (path: string): string => readFileSync(path, 'utf8')
const protectionPattern =
  /useUnsavedChanges|provideUnsavedChangesRegistry|useRegisteredUnsavedChanges|onBeforeRouteLeave|beforeunload/u
const mutableFieldPattern = /v-model|@update:model-value|@input\s*=/u
const persistenceSignalPattern =
  /@submit|Зберегти|Додати|Створити|Оновити|\b(?:save|create|update|replace|attach)[A-Z][A-Za-z0-9]*\b|\.(?:create|update|replace|save|attach)\s*\(/u

const sourceFiles = sourceRoots.flatMap(collectVueFiles)
const adminDraftCandidates = sourceFiles.filter((path) => {
  const source = readSource(path)
  const relativePath = workspacePath(path)
  const isAdminSurface =
    relativePath.startsWith('apps/admin-web/app/pages/') ||
    basename(path).startsWith('Admin') ||
    basename(path) === 'StaffProfilePage.vue' ||
    protectionPattern.test(source)

  return (
    isAdminSurface &&
    mutableFieldPattern.test(source) &&
    persistenceSignalPattern.test(source)
  )
})

/**
 * Mutable admin surfaces that intentionally do not own a retained server draft.
 * Keeping this list explicit makes a newly introduced unguarded editor fail CI.
 */
const intentionalNonDrafts = {
  'apps/admin-web/app/pages/support.vue':
    'Builds and copies a local support report; it does not persist a server draft.',
  'features/appeals/runtime/app/pages/AdminAppealsListPage.vue':
    'List filters, selection, and explicit immediate bulk actions only.',
  'features/broadcasts/runtime/app/pages/AdminBroadcastsListPage.vue':
    'List filters and explicit immediate row actions only.',
  'features/calendar/runtime/app/pages/AdminCalendarListPage.vue':
    'List filters and explicit immediate row actions only.',
  'features/community-structure/runtime/app/pages/AdminCommunityStructureListPage.vue':
    'List filters and explicit immediate row actions only.',
  'features/documents/runtime/app/pages/AdminDocumentsListPage.vue':
    'List filters, selection, and explicit immediate bulk actions only.',
  'features/economic-profile/runtime/app/components/AdminAddressEditor.vue':
    'Delegates its value to the registered Economic Profile section payload draft.',
  'features/economic-profile/runtime/app/components/AdminEconomicProfilePayloadEditor.vue':
    'Delegates its value to the registered Economic Profile section payload draft.',
  'features/economic-profile/runtime/app/components/AdminRichTextField.vue':
    'Delegates its value to the registered Economic Profile section payload draft.',
  'features/enterprises-registry/runtime/app/pages/AdminEnterprisesListPage.vue':
    'List filters and explicit immediate row actions only.',
  'features/invest-projects/runtime/app/pages/AdminInvestmentProjectsPage.vue':
    'List filters and explicit immediate publication actions only.',
  'features/jobs/runtime/app/pages/AdminJobApplicationsPage.vue':
    'List filters and explicit immediate row actions only.',
  'features/jobs/runtime/app/pages/AdminJobVacanciesPage.vue':
    'List filters and explicit immediate row actions only.',
  'features/municipality-profile/runtime/app/pages/AdminMunicipalityFeedbackListPage.vue':
    'List filters and explicit immediate row actions only.',
  'features/news/runtime/app/pages/AdminNewsListPage.vue':
    'List filters and explicit immediate publication actions only.',
  'features/petitions/runtime/app/pages/AdminPetitionNotificationsPage.vue':
    'Delivery-state filters and an explicit immediate retry action only.',
  'features/petitions/runtime/app/pages/AdminPetitionSignersPage.vue':
    'Search filters and explicit export actions only.',
  'features/petitions/runtime/app/pages/AdminPetitionsPage.vue':
    'List filters and explicit immediate lifecycle actions only.',
  'features/public-discussions/runtime/app/pages/AdminPublicDiscussionModerationPage.vue':
    'List filters and explicit immediate moderation actions only.',
  'features/public-discussions/runtime/app/pages/AdminPublicDiscussionsPage.vue':
    'List filters and explicit immediate publication actions only.',
  'features/services/runtime/app/pages/AdminServiceSectionsPage.vue':
    'List filters and explicit immediate ordering/actions only.',
  'features/services/runtime/app/pages/AdminServicesListPage.vue':
    'List filters and explicit immediate row actions only.',
  'features/static-pages/runtime/app/pages/AdminStaticPagesListPage.vue':
    'List filters and explicit immediate publication actions only.',
  'features/survey/runtime/app/pages/AdminSurveyCommentsPage.vue':
    'Comment filters and explicit immediate moderation actions only.',
  'features/survey/runtime/app/pages/AdminSurveySubmissionsPage.vue':
    'Submission filters and explicit export actions only.',
  'features/survey/runtime/app/pages/AdminSurveysListPage.vue':
    'List filters and explicit immediate publication actions only.',
} satisfies Record<string, string>

const legacyManualBoundaries = [
  'features/broadcasts/runtime/app/pages/AdminBroadcastFormPage.vue',
  'features/broadcasts/runtime/app/pages/AdminBroadcastsAboutPage.vue',
  'features/calendar/runtime/app/pages/AdminCalendarFormPage.vue',
  'features/community-structure/runtime/app/pages/AdminCommunityStructureFormPage.vue',
  'features/enterprises-registry/runtime/app/pages/AdminEnterpriseFormPage.vue',
  'features/invest-projects/runtime/app/pages/AdminInvestmentProjectFormPage.vue',
  'features/news/runtime/app/pages/AdminNewsFormPage.vue',
  'features/services/runtime/app/pages/AdminServiceFormPage.vue',
  'features/services/runtime/app/pages/AdminServiceSectionFormPage.vue',
  'features/services/runtime/app/pages/AdminServicesAboutPage.vue',
  'features/static-pages/runtime/app/pages/AdminStaticPageFormPage.vue',
  'features/survey/runtime/app/pages/AdminSurveyEditorPage.vue',
] as const

const requiredSharedBoundaries = [
  'apps/admin-web/app/pages/platform.vue',
  'apps/admin-web/app/pages/settings/features.vue',
  'apps/admin-web/app/pages/team.vue',
  'features/appeals/runtime/app/pages/AdminAppealSettingsPage.vue',
  'features/appeals/runtime/app/pages/AdminAppealWorkflowPage.vue',
  'features/budget-simulator/runtime/app/pages/AdminBudgetSimulatorPage.vue',
  'features/e-data-spending/runtime/app/pages/AdminEDataSpendingAboutPage.vue',
  'features/economic-profile/runtime/app/pages/AdminEconomicProfileSectionPage.vue',
  'features/gender-equality/runtime/app/pages/AdminGenderEqualityPage.vue',
  'features/landing/runtime/app/pages/AdminLandingPage.vue',
  'features/links/runtime/app/pages/AdminLinksPage.vue',
  'features/open-budget/runtime/app/pages/AdminOpenBudgetPage.vue',
  'features/participation-budget/runtime/app/pages/AdminParticipationBudgetPage.vue',
  'features/prozorro-tenders/runtime/app/pages/AdminProzorroTendersSettingsPage.vue',
  'features/public-discussions/runtime/app/pages/AdminPublicDiscussionSettingsPage.vue',
  'features/survey/runtime/app/pages/AdminSurveyAboutPage.vue',
] as const

const registeredEditorGroups = {
  'features/economic-profile/runtime/app/pages/AdminEconomicProfileSectionPage.vue':
    [
      'features/economic-profile/runtime/app/components/AdminEconomicProfileAssetsPanel.vue',
    ],
  'features/landing/runtime/app/pages/AdminLandingPage.vue': [
    'features/landing/runtime/app/components/AdminAppearancePanel.vue',
    'features/landing/runtime/app/components/AdminCompositionPanel.vue',
    'features/landing/runtime/app/components/AdminInformersPanel.vue',
    'features/landing/runtime/app/components/AdminPartnersPanel.vue',
    'features/landing/runtime/app/components/AdminUsefulLinksPanel.vue',
  ],
} satisfies Record<string, readonly string[]>

describe('admin unsaved-change source inventory', () => {
  it('requires every detected retained admin draft to own or delegate to a boundary', () => {
    const uncovered = adminDraftCandidates
      .filter((path) => !protectionPattern.test(readSource(path)))
      .map(workspacePath)
      .filter((path) => !(path in intentionalNonDrafts))
      .sort()

    expect(uncovered).toEqual([])
  })

  it('keeps every non-draft exemption explicit, current, and documented', () => {
    const candidatePaths = new Set(adminDraftCandidates.map(workspacePath))
    const staleExemptions = Object.entries(intentionalNonDrafts)
      .filter(
        ([path, rationale]) => !candidatePaths.has(path) || !rationale.trim(),
      )
      .map(([path]) => path)
      .sort()

    expect(staleExemptions).toEqual([])
  })

  it('keeps the required rewrite owners on the shared boundary', () => {
    const missing = requiredSharedBoundaries.filter((path) => {
      const source = readSource(resolve(workspaceRoot, path))
      return !/useUnsavedChanges|provideUnsavedChangesRegistry/u.test(source)
    })

    expect(missing).toEqual([])
  })

  it('pairs every registered child editor with a page registry provider', () => {
    const invalidGroups = Object.entries(registeredEditorGroups).flatMap(
      ([owner, editors]) => {
        const ownerProvidesRegistry = readSource(
          resolve(workspaceRoot, owner),
        ).includes('provideUnsavedChangesRegistry')
        const unregisteredEditors = editors.filter(
          (editor) =>
            !readSource(resolve(workspaceRoot, editor)).includes(
              'useRegisteredUnsavedChanges',
            ),
        )
        return ownerProvidesRegistry
          ? unregisteredEditors
          : [owner, ...unregisteredEditors]
      },
    )

    expect(invalidGroups).toEqual([])
  })

  it('does not add another duplicated route/beforeunload implementation', () => {
    const manualBoundaries = sourceFiles
      .filter((path) => {
        const source = readSource(path)
        return (
          source.includes('onBeforeRouteLeave') ||
          source.includes("addEventListener('beforeunload'")
        )
      })
      .map(workspacePath)
      .sort()

    expect(manualBoundaries).toEqual([...legacyManualBoundaries].sort())
  })
})
