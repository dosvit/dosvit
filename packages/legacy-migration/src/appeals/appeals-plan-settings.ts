import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type { VerifiedAppealsTransformDecisions } from './appeals-decisions'
import { AppealsImportError } from './appeals-error'
import type { AppealsPlanRecord } from './appeals-model'
import {
  type AppealsIssues,
  appealsIdentity,
  exactAppealsText,
} from './appeals-plan-issues'
import { convertAppealsRichText } from './appeals-rich-text'
import type { VerifiedAppealsSourceExport } from './appeals-source'

type SourceRecords = VerifiedAppealsSourceExport['source']['records']

const targetIdentity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({ entityType, legacyId })

const requiredBoolean = (input: {
  readonly value: boolean | null
  readonly identity: ReturnType<typeof appealsIdentity>
  readonly path: string
  readonly issues: AppealsIssues
}): boolean => {
  if (input.value !== null) return input.value
  input.issues.add(input.identity, {
    severity: 'blocker',
    code: 'invalid-target-value',
    path: input.path,
    message: 'Nullable legacy restriction requires a reviewed exact value',
  })
  return false
}

const addUnselectedGraphIssues = (input: {
  readonly records: SourceRecords
  readonly selectedIds: ReadonlySet<string>
  readonly issues: AppealsIssues
}): void => {
  for (const value of [
    ...input.records.settings.map(({ id }) => ({ type: 'settings', id })),
    ...input.records.restrictions.map(({ id }) => ({
      type: 'restrictions',
      id,
    })),
    ...input.records.addressRequirements.map(({ id }) => ({
      type: 'address-restrictions',
      id,
    })),
    ...input.records.userDataRestrictions.map(({ id }) => ({
      type: 'user-data-restrictions',
      id,
    })),
  ]) {
    if (!input.selectedIds.has(value.id)) {
      input.issues.add(appealsIdentity(value.type, value.id), {
        severity: 'warning',
        code: 'orphan-source-row',
        path: 'selectedSettingsId',
        message: 'Legacy Settings graph row is outside the reviewed selection',
      })
    }
  }
}

export const buildAppealsSettings = (input: {
  readonly records: SourceRecords
  readonly decisions: VerifiedAppealsTransformDecisions
  readonly issues: AppealsIssues
}): readonly AppealsPlanRecord[] => {
  const selected = input.records.settings.find(
    ({ id }) => id === input.decisions.selectedSettingsId,
  )
  if (!selected) {
    throw new AppealsImportError(
      'APPEALS_SELECTED_SETTINGS_UNKNOWN',
      'Reviewed Appeals Settings selection does not exist in the export',
    )
  }
  if (input.records.settings.length > 1) {
    input.issues.add(appealsIdentity('settings', selected.id), {
      severity: 'warning',
      code: 'duplicate-settings',
      path: 'settings',
      message:
        'Multiple legacy Settings rows were resolved by reviewed selection',
    })
  }
  if (Date.parse(selected.updatedAt) < Date.parse(selected.createdAt)) {
    input.issues.add(appealsIdentity('settings', selected.id), {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'updatedAt',
      message: 'Legacy Settings timestamps do not fit target order',
    })
  }
  const restriction = selected.restrictionsId
    ? input.records.restrictions.find(
        ({ id }) => id === selected.restrictionsId,
      )
    : undefined
  if (!restriction || restriction.settingsId !== selected.id) {
    input.issues.add(appealsIdentity('settings', selected.id), {
      severity: 'blocker',
      code: 'relation-conflict',
      path: 'restrictionsId',
      message: 'Selected Appeals Settings restriction relation is incomplete',
    })
  }
  const address = restriction?.addressRequirementsId
    ? input.records.addressRequirements.find(
        ({ id }) => id === restriction.addressRequirementsId,
      )
    : undefined
  const userData = restriction?.userDataRestrictionsId
    ? input.records.userDataRestrictions.find(
        ({ id }) => id === restriction.userDataRestrictionsId,
      )
    : undefined
  if (!address || address.appealsRestrictionsId !== restriction?.id) {
    input.issues.add(appealsIdentity('settings', selected.id), {
      severity: 'blocker',
      code: 'relation-conflict',
      path: 'restrictions.addressRequirementsId',
      message: 'Selected Appeals address restriction relation is incomplete',
    })
  }
  if (!userData || userData.appealsRestrictionsId !== restriction?.id) {
    input.issues.add(appealsIdentity('settings', selected.id), {
      severity: 'blocker',
      code: 'relation-conflict',
      path: 'restrictions.userDataRestrictionsId',
      message: 'Selected Appeals user-data restriction relation is incomplete',
    })
  }
  if (!address?.appliesTo) {
    input.issues.add(appealsIdentity('settings', selected.id), {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'restrictions.appliesTo',
      message:
        'Appeals address-mode restriction requires a reviewed exact value',
    })
  }
  const addressMode = {
    ADDRESS_REGISTRATION: 'registration',
    ADDRESS_LIVING: 'living',
    ANY: 'either',
    BOTH: 'both',
    NONE: 'none',
  }[address?.appliesTo ?? 'NONE']
  const restrictionIdentity = appealsIdentity(
    'settings-restrictions',
    restriction?.id ?? selected.id,
  )
  const profileRequirements: JsonValue = {
    addressMode,
    requireBirthDate: requiredBoolean({
      value: userData?.birth ?? null,
      identity: restrictionIdentity,
      path: 'birth',
      issues: input.issues,
    }),
    requirePhone: requiredBoolean({
      value: userData?.phone ?? null,
      identity: restrictionIdentity,
      path: 'phone',
      issues: input.issues,
    }),
    requireEmail: requiredBoolean({
      value: userData?.email ?? null,
      identity: restrictionIdentity,
      path: 'email',
      issues: input.issues,
    }),
    requireSocialStatus: input.decisions.profilePolicy.requireSocialStatus,
    requirePreferentialCategory:
      input.decisions.profilePolicy.requirePreferentialCategory,
  }
  const rules = convertAppealsRichText(
    input.decisions.rules.contentHtml,
    appealsIdentity('reviewed-policy', 'rules'),
    'rules.contentHtml',
    input.issues,
  )
  const terms = convertAppealsRichText(
    input.decisions.terms.contentHtml,
    appealsIdentity('reviewed-policy', 'terms'),
    'terms.contentHtml',
    input.issues,
  )
  const selectedMappings = selected.documentsTag
    ? input.records.relatedDocumentMappings.filter(
        ({ legacyTagId }) => legacyTagId === selected.documentsTag,
      )
    : []
  if (selected.documentsTag && selectedMappings.length === 0) {
    input.issues.add(appealsIdentity('settings', selected.id), {
      severity: 'blocker',
      code: 'unresolved-cross-feature-reference',
      path: 'documentsTag',
      message: 'Appeals Documents tag has no reviewed target projection',
    })
  }
  const documentIds = new Set<string>()
  const documents: AppealsPlanRecord[] = []
  for (const [position, mapping] of [...selectedMappings]
    .sort((left, right) => left.targetId.localeCompare(right.targetId))
    .entries()) {
    if (documentIds.has(mapping.targetId)) {
      input.issues.add(appealsIdentity('settings', selected.id), {
        severity: 'blocker',
        code: 'relation-conflict',
        path: 'documentsTag',
        message: 'Appeals Documents projection contains a duplicate target',
      })
      continue
    }
    documentIds.add(mapping.targetId)
    documents.push({
      identity: targetIdentity(
        'appeal-settings-document',
        `${selected.id}:${mapping.targetId}`,
      ),
      value: {
        kind: 'settings-document',
        documentId: mapping.targetId,
        position,
      },
    })
  }
  addUnselectedGraphIssues({
    records: input.records,
    selectedIds: new Set(
      [selected.id, restriction?.id, address?.id, userData?.id].filter(
        (value): value is string => Boolean(value),
      ),
    ),
    issues: input.issues,
  })
  return [
    {
      identity: targetIdentity('appeal-settings', selected.id),
      value: {
        kind: 'settings',
        profileRequirements,
        rules: {
          content: rules.content,
          contentHtml: rules.html,
          version: exactAppealsText(input.decisions.rules.version, {
            identity: appealsIdentity('reviewed-policy', 'rules'),
            path: 'rules.version',
            maximum: 100,
            issues: input.issues,
          }),
          effectiveAt: input.decisions.rules.effectiveAt,
        },
        terms: {
          content: terms.content,
          contentHtml: terms.html,
          version: exactAppealsText(input.decisions.terms.version, {
            identity: appealsIdentity('reviewed-policy', 'terms'),
            path: 'terms.version',
            maximum: 100,
            issues: input.issues,
          }),
          effectiveAt: input.decisions.terms.effectiveAt,
        },
        reminderAfterHours: input.decisions.reminderAfterHours,
        revision: 0,
        createdAt: selected.createdAt,
        updatedAt: selected.updatedAt,
      },
    },
    ...documents,
  ]
}
