import type { JsonValue } from '../migration-model'
import type { VerifiedAppealsTransformDecisions } from './appeals-decisions'
import type { AppealsImportedActor } from './appeals-model'
import {
  type AppealsIssues,
  appealsDecisionMap,
  appealsIdentity,
} from './appeals-plan-issues'
import type { VerifiedAppealsSourceExport } from './appeals-source'

type SourceRecords = VerifiedAppealsSourceExport['source']['records']
type SourceAppeal = SourceRecords['appeals'][number]

const unresolvedActor: AppealsImportedActor = {
  actorId: '00000000-0000-4000-8000-000000000000',
  displayName: 'Unresolved legacy actor',
  email: null,
  phone: null,
}

const actorFromMapping = (
  mapping: SourceRecords['actorMappings'][number] | undefined,
  appealId: string,
  path: string,
  issues: AppealsIssues,
): AppealsImportedActor => {
  if (!mapping) {
    issues.add(appealsIdentity('appeal', appealId), {
      severity: 'blocker',
      code: 'unresolved-actor',
      path,
      message: 'Legacy identity does not resolve to one reviewed target actor',
    })
    return unresolvedActor
  }
  const validName =
    mapping.displayName.trim() === mapping.displayName &&
    mapping.displayName.length <= 300
  const validEmail =
    mapping.email === null ||
    (mapping.email.trim() === mapping.email &&
      mapping.email.length <= 320 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(mapping.email))
  const validPhone =
    mapping.phone === null ||
    (mapping.phone.length > 0 &&
      mapping.phone.length <= 100 &&
      mapping.phone.trim() === mapping.phone)
  if (!validName || !validEmail || !validPhone) {
    issues.add(appealsIdentity('appeal', appealId), {
      severity: 'blocker',
      code: 'invalid-target-value',
      path,
      message: 'Reviewed Appeals actor snapshot does not fit the target',
    })
  }
  return {
    actorId: mapping.targetActorId,
    displayName: validName ? mapping.displayName : unresolvedActor.displayName,
    email: validEmail ? mapping.email : null,
    phone: validPhone ? mapping.phone : null,
  }
}

export type AppealsReferenceResolver = {
  readonly authorFor: (appeal: SourceAppeal) => AppealsImportedActor
  readonly submitterFor: (
    appeal: SourceAppeal,
    author: AppealsImportedActor,
  ) => AppealsImportedActor
  readonly addressFor: (appeal: SourceAppeal) => JsonValue | null
  readonly responsibleFor: (appeal: SourceAppeal) => {
    readonly kind: 'community-structure-unit' | 'enterprise'
    readonly referenceId: string
    readonly title: string
    readonly publicPath: string | null
    readonly isHistorical: boolean
  } | null
  readonly addOrphanIssues: () => void
}

const nullableAddressText = (input: {
  readonly value: string | null
  readonly maximum: number
  readonly appealId: string
  readonly path: string
  readonly issues: AppealsIssues
}): string | null => {
  if (input.value === null) return null
  if (
    input.value.length === 0 ||
    input.value.length > input.maximum ||
    input.value.trim() !== input.value
  ) {
    input.issues.add(appealsIdentity('appeal', input.appealId), {
      severity: 'blocker',
      code: 'invalid-address',
      path: input.path,
      message: 'Legacy address text does not fit the Appeals target',
    })
    return null
  }
  return input.value
}

export const createAppealsReferenceResolver = (input: {
  readonly records: SourceRecords
  readonly decisions: VerifiedAppealsTransformDecisions
  readonly issues: AppealsIssues
}): AppealsReferenceResolver => {
  const adminSubmitters = appealsDecisionMap(
    input.decisions.adminSubmitters,
    ({ appealId }) => appealId,
    'admin submitter',
  )
  const adminAppealIds = new Set(
    input.records.appeals
      .filter(({ source }) => source === 'ADMIN')
      .map(({ id }) => id),
  )
  for (const appealId of adminAppealIds) {
    if (!adminSubmitters.has(appealId)) {
      input.issues.add(appealsIdentity('appeal', appealId), {
        severity: 'blocker',
        code: 'unresolved-actor',
        path: 'adminSubmitters',
        message: 'ADMIN Appeal lacks a reviewed acting submitter',
      })
    }
  }
  for (const appealId of adminSubmitters.keys()) {
    if (!adminAppealIds.has(appealId)) {
      input.issues.add(appealsIdentity('reviewed-decision', appealId), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'adminSubmitters',
        message: 'ADMIN submitter decision does not match an ADMIN Appeal',
      })
    }
  }

  const usedAddressIds = new Set<string>()
  const usedResponsibilityKeys = new Set<string>()
  const usedActorMappings = new Set<number>()

  const uniqueActorCandidate = (
    candidates: readonly {
      readonly mapping: SourceRecords['actorMappings'][number]
      readonly index: number
    }[],
    appealId: string,
    path: string,
  ): SourceRecords['actorMappings'][number] | undefined => {
    if (candidates.length !== 1) {
      input.issues.add(appealsIdentity('appeal', appealId), {
        severity: 'blocker',
        code: 'unresolved-actor',
        path,
        message:
          'Legacy identity does not resolve to one reviewed target actor',
      })
      return undefined
    }
    const candidate = candidates[0]
    if (candidate) usedActorMappings.add(candidate.index)
    return candidate?.mapping
  }

  const authorFor = (appeal: SourceAppeal): AppealsImportedActor => {
    const user = appeal.userEntityId
      ? input.records.users.filter(
          ({ entityId }) => entityId === appeal.userEntityId,
        )
      : []
    if (appeal.userEntityId && user.length !== 1) {
      input.issues.add(appealsIdentity('appeal', appeal.id), {
        severity: 'blocker',
        code: 'unresolved-actor',
        path: 'userEntityId',
        message: 'Appeals user relation does not resolve to one local user row',
      })
    }
    const resolvedUser = user[0]
    if (
      resolvedUser &&
      appeal.userTemp &&
      resolvedUser.externalId !== appeal.userTemp
    ) {
      input.issues.add(appealsIdentity('appeal', appeal.id), {
        severity: 'blocker',
        code: 'relation-user-temp-conflict',
        path: 'userTemp',
        message: 'Appeals user relation and transitional identifier disagree',
      })
    }
    const externalId = resolvedUser?.externalId ?? appeal.userTemp
    const candidates = input.records.actorMappings
      .map((mapping, index) => ({ mapping, index }))
      .filter(({ mapping }) =>
        resolvedUser
          ? mapping.userEntityId === resolvedUser.entityId &&
            mapping.externalId === resolvedUser.externalId
          : externalId !== null && mapping.externalId === externalId,
      )
    const mapping = uniqueActorCandidate(candidates, appeal.id, 'actorMapping')
    return actorFromMapping(mapping, appeal.id, 'actorMapping', input.issues)
  }

  const submitterFor = (
    appeal: SourceAppeal,
    author: AppealsImportedActor,
  ): AppealsImportedActor => {
    if (appeal.source === 'CLIENT') return author
    const decision = adminSubmitters.get(appeal.id)
    const candidates = decision
      ? input.records.actorMappings
          .map((mapping, index) => ({ mapping, index }))
          .filter(
            ({ mapping }) => mapping.targetActorId === decision.targetActorId,
          )
      : []
    const mapping = uniqueActorCandidate(
      candidates,
      appeal.id,
      'adminSubmitters',
    )
    return actorFromMapping(mapping, appeal.id, 'adminSubmitters', input.issues)
  }

  const addressFor = (appeal: SourceAppeal): JsonValue | null => {
    if (!appeal.addressId) return null
    const matches = input.records.addresses.filter(
      ({ id }) => id === appeal.addressId,
    )
    const address = matches[0]
    if (matches.length !== 1 || !address) {
      input.issues.add(appealsIdentity('appeal', appeal.id), {
        severity: 'blocker',
        code: 'invalid-address',
        path: 'addressId',
        message: 'Appeals address relation does not resolve to one row',
      })
      return null
    }
    usedAddressIds.add(address.id)
    const hasPair = (address.lat === null) === (address.lon === null)
    const inBounds =
      (address.lat === null || (address.lat >= -90 && address.lat <= 90)) &&
      (address.lon === null || (address.lon >= -180 && address.lon <= 180))
    if (!hasPair || !inBounds) {
      input.issues.add(appealsIdentity('appeal', appeal.id), {
        severity: 'blocker',
        code: 'invalid-address',
        path: 'address.coordinates',
        message: 'Legacy Appeals address coordinates are incomplete or invalid',
      })
    }
    if (address.lat === 47.444606 && address.lon === 31.545425) {
      input.issues.add(appealsIdentity('appeal', appeal.id), {
        severity: 'warning',
        code: 'synthetic-coordinate-cluster',
        path: 'address.coordinates',
        message:
          'Legacy Appeals address uses the known synthetic coordinate cluster',
      })
    }
    if (address.cityId !== null) {
      input.issues.add(appealsIdentity('appeal', appeal.id), {
        severity: 'warning',
        code: 'invalid-address',
        path: 'address.cityId',
        message:
          'Legacy locality identifier is retained only in source evidence',
      })
    }
    const text = {
      country: nullableAddressText({
        value: address.country,
        maximum: 200,
        appealId: appeal.id,
        path: 'address.country',
        issues: input.issues,
      }),
      region: nullableAddressText({
        value: address.state,
        maximum: 300,
        appealId: appeal.id,
        path: 'address.state',
        issues: input.issues,
      }),
      district: nullableAddressText({
        value: address.district,
        maximum: 300,
        appealId: appeal.id,
        path: 'address.district',
        issues: input.issues,
      }),
      locality: nullableAddressText({
        value: address.city,
        maximum: 300,
        appealId: appeal.id,
        path: 'address.city',
        issues: input.issues,
      }),
      street: nullableAddressText({
        value: address.street,
        maximum: 300,
        appealId: appeal.id,
        path: 'address.street',
        issues: input.issues,
      }),
      building: nullableAddressText({
        value: address.building,
        maximum: 80,
        appealId: appeal.id,
        path: 'address.building',
        issues: input.issues,
      }),
      apartment: nullableAddressText({
        value: address.apartment,
        maximum: 80,
        appealId: appeal.id,
        path: 'address.apartment',
        issues: input.issues,
      }),
      postcode: nullableAddressText({
        value: address.postcode,
        maximum: 20,
        appealId: appeal.id,
        path: 'address.postcode',
        issues: input.issues,
      }),
    }
    const displayLabel = [
      text.street,
      text.building,
      text.apartment,
      text.locality,
      text.region,
      text.country,
      text.postcode,
    ]
      .filter((part): part is string => part !== null)
      .join(', ')
    if (!displayLabel || displayLabel.length > 1_000) {
      input.issues.add(appealsIdentity('appeal', appeal.id), {
        severity: 'blocker',
        code: 'invalid-address',
        path: 'address.displayLabel',
        message: 'Legacy Appeals address cannot produce a valid display label',
      })
    }
    const countryCode =
      address.countryCode !== null && /^[A-Z]{2}$/u.test(address.countryCode)
        ? address.countryCode
        : null
    if (address.countryCode !== null && countryCode === null) {
      input.issues.add(appealsIdentity('appeal', appeal.id), {
        severity: 'blocker',
        code: 'invalid-address',
        path: 'address.countryCode',
        message: 'Legacy Appeals country code does not fit the target',
      })
    }
    return {
      displayLabel: displayLabel || 'Invalid legacy address',
      provider: 'legacy-unverified',
      providerPlaceId: null,
      ...text,
      countryCode,
      latitude: hasPair && inBounds ? address.lat : null,
      longitude: hasPair && inBounds ? address.lon : null,
      territorialUnitId: null,
    }
  }

  const responsibleFor = (appeal: SourceAppeal) => {
    if (appeal.responsibleType === null && appeal.responsible === null) {
      return null
    }
    if (appeal.responsibleType === null || appeal.responsible === null) {
      input.issues.add(appealsIdentity('appeal', appeal.id), {
        severity: 'blocker',
        code: 'unresolved-cross-feature-reference',
        path: 'responsible',
        message: 'Legacy Appeals responsibility relation is incomplete',
      })
      return null
    }
    const key = `${appeal.responsibleType}\u001f${appeal.responsible}`
    const matches = input.records.responsibilityMappings.filter(
      ({ legacyType, legacyId }) =>
        legacyType === appeal.responsibleType &&
        legacyId === appeal.responsible,
    )
    const mapping = matches[0]
    if (matches.length !== 1 || !mapping) {
      input.issues.add(appealsIdentity('appeal', appeal.id), {
        severity: 'blocker',
        code: 'unresolved-cross-feature-reference',
        path: 'responsible',
        message:
          'Legacy Appeals responsibility lacks one reviewed target mapping',
      })
      return null
    }
    usedResponsibilityKeys.add(key)
    const validSnapshot =
      mapping.title.length > 0 &&
      mapping.title.length <= 500 &&
      mapping.title.trim() === mapping.title &&
      (mapping.publicPath === null || mapping.publicPath.startsWith('/'))
    if (!validSnapshot) {
      input.issues.add(appealsIdentity('appeal', appeal.id), {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'responsibleSnapshot',
        message: 'Reviewed Appeals responsibility snapshot is invalid',
      })
    }
    return {
      kind: mapping.kind,
      referenceId: mapping.targetId,
      title: validSnapshot ? mapping.title : 'Invalid legacy responsibility',
      publicPath: validSnapshot ? mapping.publicPath : null,
      isHistorical: mapping.isHistorical,
    }
  }

  const addOrphanIssues = (): void => {
    for (const address of input.records.addresses) {
      if (!usedAddressIds.has(address.id)) {
        input.issues.add(appealsIdentity('address', address.id), {
          severity: 'warning',
          code: 'orphan-source-row',
          path: 'appealId',
          message: 'Legacy Appeals address is not connected to an Appeal',
        })
      }
    }
    for (const mapping of input.records.responsibilityMappings) {
      const key = `${mapping.legacyType}\u001f${mapping.legacyId}`
      if (!usedResponsibilityKeys.has(key)) {
        input.issues.add(
          appealsIdentity('responsibility-mapping', mapping.legacyId),
          {
            severity: 'warning',
            code: 'orphan-source-row',
            path: 'appeal',
            message: 'Reviewed Appeals responsibility mapping is unused',
          },
        )
      }
    }
    for (const [index, mapping] of input.records.actorMappings.entries()) {
      if (!usedActorMappings.has(index)) {
        input.issues.add(
          appealsIdentity('actor-mapping', mapping.userEntityId),
          {
            severity: 'warning',
            code: 'orphan-source-row',
            path: 'appeal',
            message: 'Reviewed Appeals actor mapping is unused',
          },
        )
      }
    }
  }

  return {
    authorFor,
    submitterFor,
    addressFor,
    responsibleFor,
    addOrphanIssues,
  }
}
