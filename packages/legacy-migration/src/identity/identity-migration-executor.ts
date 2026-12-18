import type { MigrationManifest } from '../migration-manifest'
import type {
  IdentityMigrationPlan,
  IdentityMigrationPlanEntry,
} from './identity-migration-plan'

export type IdentityDirectoryResolution =
  | {
      readonly status: 'ready'
      readonly logtoUserId: string
      readonly invitationId: string | null
    }
  | {
      readonly status: 'invitation-pending'
      readonly invitationId: string
    }

export type IdentityMigrationDirectoryPort = {
  resolveEntry(input: {
    readonly logtoOrganizationId: string
    readonly entry: IdentityMigrationPlanEntry
  }): Promise<IdentityDirectoryResolution>
  verifyProviderIdentity(input: {
    readonly logtoUserId: string
    readonly providerKey: IdentityMigrationPlanEntry['providerMappingIntents'][number]['providerKey']
    readonly connectorTarget: string
    readonly expectedSubjectFingerprint: string
  }): Promise<'verified' | 'link-pending'>
}

export type ResolvedIdentityProjection = {
  readonly targetActorId: string
  readonly sourceKeys: readonly string[]
  readonly logtoSubject: string
  readonly logtoOrganizationId: string
  readonly organizationRole: 'member' | 'manager' | 'admin'
  readonly profileKind: 'staff' | 'citizen'
  readonly displayName: string
  readonly email: string | null
}

export type IdentityProjectionReport = {
  readonly inserted: number
  readonly updated: number
  readonly unchanged: number
  readonly reconciliation: 'matched'
}

export type IdentityMigrationProjectionTarget = {
  applyAndReconcile(input: {
    readonly manifest: MigrationManifest
    readonly municipalityId: string
    readonly projections: readonly ResolvedIdentityProjection[]
  }): Promise<IdentityProjectionReport>
}

export type IdentityMigrationExecutionResult = {
  readonly status: 'dry-run' | 'blocked' | 'completed'
  readonly counts: {
    readonly planned: number
    readonly skippedDisabled: number
    readonly manualReview: number
    readonly invitationPending: number
    readonly providerLinkPending: number
    readonly projected: number
  }
  readonly projection: IdentityProjectionReport | null
}

type ActorGroup = {
  readonly representative: IdentityMigrationPlanEntry
  readonly entries: readonly IdentityMigrationPlanEntry[]
}

const actionableEntriesByActor = (
  plan: IdentityMigrationPlan,
): readonly ActorGroup[] => {
  const entriesByActor = new Map<string, IdentityMigrationPlanEntry[]>()
  for (const entry of plan.entries) {
    if (entry.action === 'manual-review' || entry.action === 'skip-disabled') {
      continue
    }
    const entries = entriesByActor.get(entry.targetActorId) ?? []
    entries.push(entry)
    entriesByActor.set(entry.targetActorId, entries)
  }

  return [...entriesByActor.values()]
    .map((entries) => ({
      entries: [...entries].sort((left, right) =>
        left.sourceKey.localeCompare(right.sourceKey),
      ),
      representative:
        entries.find(({ profileAuthority }) => profileAuthority) ?? entries[0],
    }))
    .map((group) => {
      if (!group.representative) {
        throw new Error('Identity migration actor group is unexpectedly empty.')
      }
      return group as ActorGroup
    })
    .sort((left, right) =>
      left.representative.targetActorId.localeCompare(
        right.representative.targetActorId,
      ),
    )
}

const uniqueProviderIntents = (
  entries: readonly IdentityMigrationPlanEntry[],
): readonly IdentityMigrationPlanEntry['providerMappingIntents'][number][] => {
  const byIdentity = new Map<
    string,
    IdentityMigrationPlanEntry['providerMappingIntents'][number]
  >()
  for (const intent of entries.flatMap(
    ({ providerMappingIntents }) => providerMappingIntents,
  )) {
    byIdentity.set(
      `${intent.providerKey}\u001f${intent.subjectFingerprint}`,
      intent,
    )
  }
  return [...byIdentity.values()].sort((left, right) =>
    `${left.providerKey}\u001f${left.subjectFingerprint}`.localeCompare(
      `${right.providerKey}\u001f${right.subjectFingerprint}`,
    ),
  )
}

export const executeIdentityMigration = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly manifest: MigrationManifest
  readonly plan: IdentityMigrationPlan
  readonly providerConnectors: Readonly<Partial<Record<string, string>>>
  readonly directory: IdentityMigrationDirectoryPort
  readonly target: IdentityMigrationProjectionTarget
}): Promise<IdentityMigrationExecutionResult> => {
  const manualReview = options.plan.counts['manual-review']
  const baseCounts = {
    planned: options.plan.entries.length,
    skippedDisabled: options.plan.counts['skip-disabled'],
    manualReview,
  }
  if (options.mode === 'dry-run') {
    return {
      status: 'dry-run',
      counts: {
        ...baseCounts,
        invitationPending: 0,
        providerLinkPending: 0,
        projected: 0,
      },
      projection: null,
    }
  }
  if (manualReview > 0) {
    return {
      status: 'blocked',
      counts: {
        ...baseCounts,
        invitationPending: 0,
        providerLinkPending: 0,
        projected: 0,
      },
      projection: null,
    }
  }

  let invitationPending = 0
  let providerLinkPending = 0
  const projections: ResolvedIdentityProjection[] = []
  for (const group of actionableEntriesByActor(options.plan)) {
    const entry = group.representative
    const resolution = await options.directory.resolveEntry({
      logtoOrganizationId: options.plan.logtoOrganizationId,
      entry,
    })
    if (resolution.status === 'invitation-pending') {
      invitationPending += 1
      continue
    }

    for (const intent of uniqueProviderIntents(group.entries)) {
      const connectorTarget = options.providerConnectors[intent.providerKey]
      if (!connectorTarget) {
        throw new Error(
          `Identity migration connector target is missing for ${intent.providerKey}.`,
        )
      }
      const providerStatus = await options.directory.verifyProviderIdentity({
        logtoUserId: resolution.logtoUserId,
        providerKey: intent.providerKey,
        connectorTarget,
        expectedSubjectFingerprint: intent.subjectFingerprint,
      })
      if (providerStatus === 'link-pending') {
        providerLinkPending += 1
      }
    }

    if (!entry.organizationRole) {
      throw new Error('Actionable identity is missing an organization role.')
    }
    projections.push({
      targetActorId: entry.targetActorId,
      sourceKeys: group.entries.map(({ sourceKey }) => sourceKey).sort(),
      logtoSubject: resolution.logtoUserId,
      logtoOrganizationId: options.plan.logtoOrganizationId,
      organizationRole: entry.organizationRole,
      profileKind: entry.profileKind,
      displayName: entry.projection.displayName,
      email: entry.projection.email,
    })
  }

  if (invitationPending > 0 || providerLinkPending > 0) {
    return {
      status: 'blocked',
      counts: {
        ...baseCounts,
        invitationPending,
        providerLinkPending,
        projected: 0,
      },
      projection: null,
    }
  }

  const projection = await options.target.applyAndReconcile({
    manifest: options.manifest,
    municipalityId: options.plan.municipalityId,
    projections,
  })
  return {
    status: 'completed',
    counts: {
      ...baseCounts,
      invitationPending,
      providerLinkPending,
      projected: projections.length,
    },
    projection,
  }
}
