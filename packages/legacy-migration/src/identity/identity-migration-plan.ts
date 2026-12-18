import { v5 as uuidV5 } from 'uuid'
import { z } from 'zod'

import { dosvitLegacyMigrationNamespace } from '../migration-identity'

const organizationRoleSchema = z.enum(['member', 'manager', 'admin'])

const sourceIdentitySchema = z.strictObject({
  kind: z.enum(['admin', 'citizen']),
  legacyId: z.string().trim().min(1).max(255),
  email: z.email().nullable(),
  displayName: z.string().trim().min(1).max(500),
  active: z.boolean(),
  providerIdentities: z
    .array(
      z.strictObject({
        providerKey: z.enum([
          'bankid-nbu',
          'id-gov-ua',
          'bankid-privat',
          'facebook',
        ]),
        subjectFingerprint: z.string().regex(/^hmac-sha256:[0-9a-f]{64}$/u),
      }),
    )
    .default([]),
})

export type LegacyIdentitySource = z.output<typeof sourceIdentitySchema>

const sourceKeySchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^(?:admin|citizen):.+$/u)

const identityDecisionSchema = z.discriminatedUnion('action', [
  z.strictObject({
    sourceKey: sourceKeySchema,
    action: z.literal('invite-new'),
    organizationRole: organizationRoleSchema,
  }),
  z.strictObject({
    sourceKey: sourceKeySchema,
    action: z.literal('link-existing-logto-user'),
    organizationRole: organizationRoleSchema,
    logtoUserId: z.string().trim().min(1).max(255),
    collisionReviewReference: z.string().trim().min(1).max(500).optional(),
    profileAuthority: z.boolean().optional(),
  }),
  z.strictObject({
    sourceKey: sourceKeySchema,
    action: z.literal('manual-review'),
    reason: z.string().trim().min(1).max(1_000),
  }),
  z.strictObject({
    sourceKey: sourceKeySchema,
    action: z.literal('skip-disabled'),
    reason: z.string().trim().min(1).max(1_000),
  }),
])

export type LegacyIdentityDecision = z.output<typeof identityDecisionSchema>

export const parseLegacyIdentitySource = (
  input: unknown,
): readonly LegacyIdentitySource[] => z.array(sourceIdentitySchema).parse(input)

export const parseLegacyIdentityDecisions = (
  input: unknown,
): readonly LegacyIdentityDecision[] =>
  z.array(identityDecisionSchema).parse(input)

export type IdentityMigrationPlanInput = {
  readonly municipalityId: string
  readonly logtoOrganizationId: string
  readonly source: readonly LegacyIdentitySource[]
  readonly decisions: readonly LegacyIdentityDecision[]
}

export type IdentityMigrationPlanEntry = {
  readonly sourceKey: string
  readonly targetActorId: string
  readonly profileKind: 'staff' | 'citizen'
  readonly action: LegacyIdentityDecision['action']
  readonly organizationRole: 'member' | 'manager' | 'admin' | null
  readonly projection: {
    readonly displayName: string
    readonly email: string | null
  }
  readonly profileAuthority: boolean
  readonly invitation: {
    readonly email: string
    readonly displayName: string
  } | null
  readonly existingLogtoUserId: string | null
  readonly providerMappingIntents: readonly {
    readonly providerKey:
      | 'bankid-nbu'
      | 'id-gov-ua'
      | 'bankid-privat'
      | 'facebook'
    readonly subjectFingerprint: string
    readonly status: 'verify-after-explicit-logto-link'
  }[]
  readonly reviewReason: string | null
}

export type IdentityMigrationPlan = {
  readonly municipalityId: string
  readonly logtoOrganizationId: string
  readonly entries: readonly IdentityMigrationPlanEntry[]
  readonly counts: Readonly<Record<LegacyIdentityDecision['action'], number>>
}

export const createLegacyIdentitySourceKey = (
  source: Pick<LegacyIdentitySource, 'kind' | 'legacyId'>,
): string => `${source.kind}:${source.legacyId}`

const normalizedEmail = (value: string): string =>
  value.trim().toLocaleLowerCase('en-US')

const groupsBy = <Item>(
  items: readonly Item[],
  keyFor: (item: Item) => string | null,
): ReadonlyMap<string, readonly Item[]> => {
  const groups = new Map<string, Item[]>()
  for (const item of items) {
    const key = keyFor(item)
    if (key === null) continue
    const group = groups.get(key) ?? []
    group.push(item)
    groups.set(key, group)
  }
  return groups
}

const duplicateKeys = <Item>(
  items: readonly Item[],
  keyFor: (item: Item) => string | null,
): ReadonlySet<string> =>
  new Set(
    [...groupsBy(items, keyFor)]
      .filter(([, group]) => group.length > 1)
      .map(([key]) => key),
  )

const decisionRole = (
  source: LegacyIdentitySource,
  decision: LegacyIdentityDecision,
): 'member' | 'manager' | 'admin' | null => {
  if (
    decision.action === 'manual-review' ||
    decision.action === 'skip-disabled'
  ) {
    return null
  }
  if (source.kind === 'citizen' && decision.organizationRole !== 'member') {
    throw new Error(
      `Citizen identity ${decision.sourceKey} may migrate only as member.`,
    )
  }
  if (source.kind === 'admin' && decision.organizationRole === 'member') {
    throw new Error(
      `Staff identity ${decision.sourceKey} requires an explicit manager or admin role.`,
    )
  }
  return decision.organizationRole
}

const assertReviewedCollision = (
  sourceKey: string,
  decision: LegacyIdentityDecision,
  collisionLabel: string,
): void => {
  if (decision.action === 'manual-review') return
  if (
    decision.action !== 'link-existing-logto-user' ||
    !decision.collisionReviewReference?.trim()
  ) {
    throw new Error(
      `${sourceKey} has a duplicate ${collisionLabel}; use manual review or an explicit reviewed Logto-user link.`,
    )
  }
}

const assertCollisionGroupsConverge = (
  source: readonly LegacyIdentitySource[],
  decisions: ReadonlyMap<string, LegacyIdentityDecision>,
  duplicateValues: ReadonlySet<string>,
  keyFor: (source: LegacyIdentitySource) => string | null,
  label: string,
): void => {
  for (const [value, group] of groupsBy(source, keyFor)) {
    if (!duplicateValues.has(value)) continue
    const nonManual = group
      .map((item) => decisions.get(createLegacyIdentitySourceKey(item)))
      .filter(
        (
          decision,
        ): decision is Extract<
          LegacyIdentityDecision,
          { action: 'link-existing-logto-user' }
        > => decision?.action === 'link-existing-logto-user',
      )
    if (nonManual.length === 0) continue
    const userIds = new Set(nonManual.map(({ logtoUserId }) => logtoUserId))
    const references = new Set(
      nonManual.map(({ collisionReviewReference }) => collisionReviewReference),
    )
    if (userIds.size !== 1 || references.size !== 1) {
      throw new Error(
        `Reviewed duplicate ${label} decisions must converge on one Logto user and one review reference.`,
      )
    }
  }
}

const actorIdFor = (
  municipalityId: string,
  sourceKey: string,
  decision: LegacyIdentityDecision,
): string => {
  const identityKey =
    decision.action === 'link-existing-logto-user'
      ? `logto-user:${decision.logtoUserId}`
      : `legacy-source:${sourceKey}`
  return uuidV5(
    [municipalityId, 'identity', identityKey].join('\u001f'),
    dosvitLegacyMigrationNamespace,
  )
}

/**
 * Creates a deterministic, write-free identity plan. Every source row needs a
 * reviewed decision; email and provider collisions can never merge accounts
 * implicitly. Password hashes and raw external subjects are outside the input
 * model by construction.
 */
export const buildIdentityMigrationPlan = (
  input: IdentityMigrationPlanInput,
): IdentityMigrationPlan => {
  const municipalityId = z.uuid().parse(input.municipalityId)
  const logtoOrganizationId = z
    .string()
    .trim()
    .min(1)
    .max(80)
    .parse(input.logtoOrganizationId)
  const source = parseLegacyIdentitySource(input.source)
  const sourceKeys = source.map(createLegacyIdentitySourceKey)
  if (new Set(sourceKeys).size !== sourceKeys.length) {
    throw new Error('Legacy identity source keys must be unique.')
  }
  const parsedDecisions = parseLegacyIdentityDecisions(input.decisions)
  const decisionKeys = parsedDecisions.map(({ sourceKey }) => sourceKey)
  if (new Set(decisionKeys).size !== decisionKeys.length) {
    throw new Error('Legacy identity decisions must have unique source keys.')
  }
  const decisions = new Map(
    parsedDecisions.map((decision) => [decision.sourceKey, decision]),
  )
  const missing = sourceKeys.filter((key) => !decisions.has(key))
  const unexpected = decisionKeys.filter((key) => !sourceKeys.includes(key))
  if (missing.length > 0 || unexpected.length > 0) {
    throw new Error(
      `Identity decisions must cover the source exactly (missing: ${missing.join(', ') || 'none'}; unexpected: ${unexpected.join(', ') || 'none'}).`,
    )
  }

  const duplicateEmails = duplicateKeys(source, ({ email }) =>
    email ? normalizedEmail(email) : null,
  )
  const duplicateProviderSubjects = duplicateKeys(
    source.flatMap((item) =>
      item.providerIdentities.map((provider) => ({ item, provider })),
    ),
    ({ provider }) => `${provider.providerKey}:${provider.subjectFingerprint}`,
  )

  for (const item of source) {
    const sourceKey = createLegacyIdentitySourceKey(item)
    const decision = decisions.get(sourceKey)
    if (!decision)
      throw new Error(`Missing identity decision for ${sourceKey}.`)
    if (decision.action === 'skip-disabled' && item.active) {
      throw new Error(`Active identity ${sourceKey} cannot be skipped.`)
    }
    if (decision.action === 'invite-new' && !item.email) {
      throw new Error(`Invitation identity ${sourceKey} requires an email.`)
    }
    if (
      decision.action === 'link-existing-logto-user' &&
      !decision.logtoUserId.trim()
    ) {
      throw new Error(`Linked identity ${sourceKey} requires a Logto user ID.`)
    }
    if (item.email && duplicateEmails.has(normalizedEmail(item.email))) {
      assertReviewedCollision(sourceKey, decision, 'normalized email')
    }
    if (
      item.providerIdentities.some(({ providerKey, subjectFingerprint }) =>
        duplicateProviderSubjects.has(`${providerKey}:${subjectFingerprint}`),
      )
    ) {
      assertReviewedCollision(sourceKey, decision, 'provider identity')
    }
    decisionRole(item, decision)
  }

  assertCollisionGroupsConverge(
    source,
    decisions,
    duplicateEmails,
    ({ email }) => (email ? normalizedEmail(email) : null),
    'email',
  )
  const providerSources = source.flatMap((item) =>
    item.providerIdentities.map((provider) => ({ item, provider })),
  )
  for (const [value, group] of groupsBy(
    providerSources,
    ({ provider }) => `${provider.providerKey}:${provider.subjectFingerprint}`,
  )) {
    if (!duplicateProviderSubjects.has(value)) continue
    assertCollisionGroupsConverge(
      group.map(({ item }) => item),
      decisions,
      new Set([value]),
      (item) => {
        const match = item.providerIdentities.find(
          ({ providerKey, subjectFingerprint }) =>
            `${providerKey}:${subjectFingerprint}` === value,
        )
        return match ? value : null
      },
      'provider identity',
    )
  }

  const entries = source
    .map((item): IdentityMigrationPlanEntry => {
      const sourceKey = createLegacyIdentitySourceKey(item)
      const decision = decisions.get(sourceKey)
      if (!decision)
        throw new Error(`Missing identity decision for ${sourceKey}.`)
      const organizationRole = decisionRole(item, decision)

      return {
        sourceKey,
        targetActorId: actorIdFor(municipalityId, sourceKey, decision),
        profileKind: item.kind === 'admin' ? 'staff' : 'citizen',
        action: decision.action,
        organizationRole,
        projection: {
          displayName: item.displayName,
          email: item.email ? normalizedEmail(item.email) : null,
        },
        profileAuthority:
          decision.action === 'link-existing-logto-user' &&
          decision.profileAuthority === true,
        invitation:
          decision.action === 'invite-new' && item.email
            ? {
                email: normalizedEmail(item.email),
                displayName: item.displayName,
              }
            : null,
        existingLogtoUserId:
          decision.action === 'link-existing-logto-user'
            ? decision.logtoUserId
            : null,
        providerMappingIntents: item.providerIdentities.map((provider) => ({
          ...provider,
          status: 'verify-after-explicit-logto-link' as const,
        })),
        reviewReason:
          decision.action === 'manual-review' ||
          decision.action === 'skip-disabled'
            ? decision.reason
            : null,
      }
    })
    .sort((left, right) => left.sourceKey.localeCompare(right.sourceKey))

  const actionableByActor = groupsBy(
    entries.filter(
      ({ action }) => action !== 'manual-review' && action !== 'skip-disabled',
    ),
    ({ targetActorId }) => targetActorId,
  )
  for (const [targetActorId, actorEntries] of actionableByActor) {
    const rolesAndKinds = new Set(
      actorEntries.map(({ profileKind, organizationRole }) =>
        JSON.stringify({ profileKind, organizationRole }),
      ),
    )
    if (rolesAndKinds.size !== 1) {
      throw new Error(
        `Reviewed identities converging on actor ${targetActorId} require one consistent role and profile kind.`,
      )
    }
    const projections = new Set(
      actorEntries.map(({ projection }) => JSON.stringify(projection)),
    )
    const authorities = actorEntries.filter(({ profileAuthority }) =>
      Boolean(profileAuthority),
    )
    if (projections.size > 1 && authorities.length !== 1) {
      throw new Error(
        `Reviewed identities converging on actor ${targetActorId} require exactly one profile authority.`,
      )
    }
    if (projections.size === 1 && authorities.length > 1) {
      throw new Error(
        `Reviewed identities converging on actor ${targetActorId} contain redundant profile authorities.`,
      )
    }
  }

  const counts = {
    'invite-new': 0,
    'link-existing-logto-user': 0,
    'manual-review': 0,
    'skip-disabled': 0,
  } satisfies Record<LegacyIdentityDecision['action'], number>
  for (const { action } of entries) counts[action] += 1

  return {
    municipalityId,
    logtoOrganizationId,
    entries,
    counts,
  }
}
