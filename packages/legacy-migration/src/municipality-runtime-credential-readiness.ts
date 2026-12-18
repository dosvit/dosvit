import { Buffer } from 'node:buffer'
import { createHash, createPublicKey, verify } from 'node:crypto'

import { Client, type ClientConfig, type QueryConfig } from 'pg'
import { z } from 'zod'

import { checksumJson } from './canonical-json'
import type { JsonValue } from './migration-model'
import {
  checksumMunicipalityFreshTargetBundle,
  type MunicipalityFreshTargetBundle,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'

const checksumPattern = /^[a-f0-9]{64}$/u
const transactionStatementPattern = /(?:^|;)\s*(?:begin|commit|rollback)\b/iu

export type MunicipalityRuntimeConsumer = 'api' | 'jobs'
export type MunicipalityCandidateAccess = 'preview' | 'writable'

const checksumSchema = z.string().regex(checksumPattern)
const runtimeConsumerSchema = z.enum(['api', 'jobs'])
const instantSchema = z.string().datetime({ offset: true })

export const municipalityRuntimeFleetReadinessAttestationPayloadSchema = z
  .object({
    kind: z.literal('dosvit-municipality-runtime-fleet-readiness/v1'),
    consumer: runtimeConsumerSchema,
    municipalityId: z.uuid(),
    bundleChecksum: checksumSchema,
    activationEvidenceDigest: checksumSchema,
    candidateRouteUpdatedAt: instantSchema,
    routeKeyChecksums: z
      .object({
        preview: checksumSchema,
        writable: checksumSchema,
      })
      .strict(),
    credentialRevisionChecksum: checksumSchema,
    deploymentRevisionChecksum: checksumSchema,
    readyInstanceSetChecksum: checksumSchema,
    readyInstanceCount: z.number().int().positive().max(10_000),
    desiredInstanceCount: z.number().int().positive().max(10_000),
    attestedAt: instantSchema,
  })
  .strict()

export type MunicipalityRuntimeFleetReadinessAttestationPayload = z.infer<
  typeof municipalityRuntimeFleetReadinessAttestationPayloadSchema
>

export const municipalityRuntimePreviewFleetReadinessAttestationPayloadSchema =
  z
    .object({
      kind: z.literal('dosvit-municipality-runtime-preview-fleet-readiness/v1'),
      consumer: runtimeConsumerSchema,
      municipalityId: z.uuid(),
      bundleChecksum: checksumSchema,
      completionChecksum: checksumSchema,
      importCompletedAt: instantSchema,
      previewRouteKeyChecksum: checksumSchema,
      credentialRevisionChecksum: checksumSchema,
      deploymentRevisionChecksum: checksumSchema,
      readyInstanceSetChecksum: checksumSchema,
      readyInstanceCount: z.number().int().positive().max(10_000),
      desiredInstanceCount: z.number().int().positive().max(10_000),
      attestedAt: instantSchema,
    })
    .strict()

export type MunicipalityRuntimePreviewFleetReadinessAttestationPayload =
  z.infer<
    typeof municipalityRuntimePreviewFleetReadinessAttestationPayloadSchema
  >

export type MunicipalityRuntimeFleetReadinessAttestation = {
  readonly payload: MunicipalityRuntimeFleetReadinessAttestationPayload
  readonly keyId: string
  readonly signatureBase64: string
}

export type MunicipalityRuntimePreviewFleetReadinessAttestation = {
  readonly payload: MunicipalityRuntimePreviewFleetReadinessAttestationPayload
  readonly keyId: string
  readonly signatureBase64: string
}

export type MunicipalityRuntimeFleetReadinessAuthority = {
  readonly consumer: MunicipalityRuntimeConsumer
  readonly keyId: string
  readonly publicKeySpkiBase64: string
}

const runtimeFleetReadinessAuthoritySchema = z
  .object({
    consumer: runtimeConsumerSchema,
    keyId: checksumSchema,
    publicKeySpkiBase64: z.string().min(1).max(1_024),
  })
  .strict()
  .superRefine((authority, context) => {
    try {
      const bytes = Buffer.from(authority.publicKeySpkiBase64, 'base64')
      const publicKey = createPublicKey({
        key: bytes,
        format: 'der',
        type: 'spki',
      })
      if (
        bytes.toString('base64') !== authority.publicKeySpkiBase64 ||
        publicKey.asymmetricKeyType !== 'ed25519' ||
        createHash('sha256').update(bytes).digest('hex') !== authority.keyId
      ) {
        throw new Error('authority key drifted')
      }
    } catch {
      context.addIssue({
        code: 'custom',
        message: 'Runtime fleet authority must be canonical Ed25519 evidence',
        path: ['publicKeySpkiBase64'],
      })
    }
  })

/** Canonical release-root checksum pinned by every municipality bundle. */
export const checksumMunicipalityRuntimeFleetAuthorities = (
  input: unknown,
): string => {
  const authorities = [
    ...z.array(runtimeFleetReadinessAuthoritySchema).length(2).parse(input),
  ].sort((left, right) => left.consumer.localeCompare(right.consumer))
  if (
    authorities[0]?.consumer !== 'api' ||
    authorities[1]?.consumer !== 'jobs'
  ) {
    throw new MunicipalityRuntimeCredentialReadinessError(
      'Exactly one API and one jobs fleet authority must be pinned',
    )
  }
  return checksumJson(asJson(authorities))
}

export type MunicipalityRuntimeCredentialRoute = {
  readonly municipalityId: string
  readonly clusterKey: string
  readonly databaseName: string
  readonly databaseRole: string
}

/**
 * A secret-bearing connection fragment resolved from the same inventory used
 * by one runtime consumer. Database and role are deliberately supplied by the
 * cutover verifier from the immutable route key rather than by the secret.
 */
export type MunicipalityRuntimeCredentialConnection = Omit<
  ClientConfig,
  'application_name' | 'connectionString' | 'database' | 'user'
>

export type MunicipalityRuntimeCredentialResolver = {
  readonly resolve: (input: {
    readonly consumer: MunicipalityRuntimeConsumer
    readonly access: MunicipalityCandidateAccess
    readonly route: MunicipalityRuntimeCredentialRoute
  }) =>
    | Promise<MunicipalityRuntimeCredentialConnection | null>
    | MunicipalityRuntimeCredentialConnection
    | null
}

export type MunicipalityRuntimeWriteProbeStatement = {
  readonly kind: 'insert' | 'update' | 'delete'
  readonly text: string
  readonly values?: readonly unknown[]
}

export type MunicipalityRuntimeWriteProbeContract = {
  /** A stable, side-effect-free SELECT against the designated probe relation. */
  readonly read: {
    readonly text: string
    readonly values?: readonly unknown[]
  }
  /**
   * INSERT, UPDATE and DELETE statements targeting the same designated probe
   * relation. Writable checks run all three in one transaction and roll it
   * back; preview checks prove each statement is denied.
   */
  readonly writes: readonly [
    MunicipalityRuntimeWriteProbeStatement & { readonly kind: 'insert' },
    MunicipalityRuntimeWriteProbeStatement & { readonly kind: 'update' },
    MunicipalityRuntimeWriteProbeStatement & { readonly kind: 'delete' },
  ]
}

export type MunicipalityRuntimeCredentialReadiness = {
  readonly kind: 'dosvit-municipality-runtime-credential-readiness/v1'
  readonly municipalityId: string
  readonly bundleChecksum: string
  readonly activationEvidenceDigest: string
  readonly candidateRouteUpdatedAt: string
  readonly probeContractChecksum: string
  readonly fleetAttestations: readonly {
    readonly consumer: MunicipalityRuntimeConsumer
    readonly credentialRevisionChecksum: string
    readonly deploymentRevisionChecksum: string
    readonly readyInstanceSetChecksum: string
    readonly readyInstanceCount: number
    readonly desiredInstanceCount: number
    readonly attestedAt: string
    readonly attestationChecksum: string
  }[]
  readonly checks: readonly {
    readonly consumer: MunicipalityRuntimeConsumer
    readonly access: MunicipalityCandidateAccess
    readonly routeKeyChecksum: string
    readonly connectedAsExpectedRole: true
    readonly tenantIdentityMatched: true
    readonly readAccepted: true
    readonly writeResult: 'denied' | 'rollback-passed'
  }[]
  readonly writeReadinessChecksum: string
}

export type MunicipalityRuntimePreviewReadiness = {
  readonly kind: 'dosvit-municipality-runtime-preview-readiness/v1'
  readonly municipalityId: string
  readonly bundleChecksum: string
  readonly completionChecksum: string
  readonly importCompletedAt: string
  readonly probeContractChecksum: string
  readonly fleetAttestations: MunicipalityRuntimeCredentialReadiness['fleetAttestations']
  readonly checks: readonly {
    readonly consumer: MunicipalityRuntimeConsumer
    readonly access: 'preview'
    readonly routeKeyChecksum: string
    readonly connectedAsExpectedRole: true
    readonly tenantIdentityMatched: true
    readonly readAccepted: true
    readonly writeResult: 'denied'
  }[]
  readonly previewReadinessChecksum: string
}

export type MunicipalityWritableCandidateProbe = {
  readonly verify: (input: {
    readonly bundle: unknown
    readonly activationEvidenceDigest: string
    readonly candidateRouteUpdatedAt: string
  }) => Promise<{ readonly writeReadinessChecksum: string }>
}

export type MunicipalityPreviewCandidateProbe = {
  readonly verify: (input: {
    readonly bundle: unknown
    readonly completionChecksum: string
    readonly importCompletedAt: string
  }) => Promise<{ readonly previewReadinessChecksum: string }>
}

type ProbeClient = Pick<Client, 'connect' | 'end' | 'query'>

export class MunicipalityRuntimeCredentialReadinessError extends Error {
  override readonly name = 'MunicipalityRuntimeCredentialReadinessError'

  constructor(message: string) {
    super(message)
  }
}

const asJson = (value: unknown): JsonValue => value as JsonValue

export const digestMunicipalityRuntimeFleetReadinessAttestation = (
  rawPayload: unknown,
): string =>
  checksumJson(
    asJson(
      municipalityRuntimeFleetReadinessAttestationPayloadSchema.parse(
        rawPayload,
      ),
    ),
  )

export const digestMunicipalityRuntimePreviewFleetReadinessAttestation = (
  rawPayload: unknown,
): string =>
  checksumJson(
    asJson(
      municipalityRuntimePreviewFleetReadinessAttestationPayloadSchema.parse(
        rawPayload,
      ),
    ),
  )

const assertProbeContract = (
  contract: MunicipalityRuntimeWriteProbeContract,
): void => {
  const statements = [contract.read, ...contract.writes]
  if (
    !/^\s*select\b/iu.test(contract.read.text) ||
    contract.writes.map(({ kind }) => kind).join('\u0000') !==
      'insert\u0000update\u0000delete' ||
    contract.writes.some(
      ({ kind, text }) => !new RegExp(`^\\s*${kind}\\b`, 'iu').test(text),
    ) ||
    statements.some(
      ({ text }) =>
        text.trim().length === 0 ||
        text.includes(';') ||
        transactionStatementPattern.test(text),
    )
  ) {
    throw new MunicipalityRuntimeCredentialReadinessError(
      'Runtime credential probe contract must contain one SELECT followed by INSERT, UPDATE and DELETE without transaction control',
    )
  }
}

const query = (
  client: ProbeClient,
  statement: { readonly text: string; readonly values?: readonly unknown[] },
) =>
  client.query({
    text: statement.text,
    ...(statement.values ? { values: [...statement.values] } : {}),
  } as QueryConfig)

const isInsufficientPrivilege = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === '42501'

const probeContractChecksum = (
  contract: MunicipalityRuntimeWriteProbeContract,
): string =>
  checksumJson(
    asJson({
      read: {
        textChecksum: createHash('sha256')
          .update(contract.read.text)
          .digest('hex'),
        parameterCount: contract.read.values?.length ?? 0,
      },
      writes: contract.writes.map(({ kind, text, values }) => ({
        kind,
        textChecksum: createHash('sha256').update(text).digest('hex'),
        parameterCount: values?.length ?? 0,
      })),
    }),
  )

const routeKeyChecksum = (route: MunicipalityRuntimeCredentialRoute): string =>
  checksumJson(
    asJson({
      clusterKey: route.clusterKey,
      databaseName: route.databaseName,
      databaseRole: route.databaseRole,
    }),
  )

const verifyFleetAttestations = (options: {
  readonly bundle: MunicipalityFreshTargetBundle
  readonly bundleChecksum: string
  readonly activationEvidenceDigest: string
  readonly candidateRouteUpdatedAt: string
  readonly attestations: readonly MunicipalityRuntimeFleetReadinessAttestation[]
  readonly authorities: readonly MunicipalityRuntimeFleetReadinessAuthority[]
  readonly now: Date
  readonly maximumAgeMilliseconds: number
}): MunicipalityRuntimeCredentialReadiness['fleetAttestations'] => {
  const trustedNow = options.now.getTime()
  if (
    !Number.isFinite(trustedNow) ||
    !Number.isSafeInteger(options.maximumAgeMilliseconds) ||
    options.maximumAgeMilliseconds < 1_000 ||
    options.maximumAgeMilliseconds > 3_600_000
  ) {
    throw new MunicipalityRuntimeCredentialReadinessError(
      'Runtime fleet attestation clock or freshness bound is invalid',
    )
  }
  let authorityChecksum: string
  try {
    authorityChecksum = checksumMunicipalityRuntimeFleetAuthorities(
      options.authorities,
    )
  } catch {
    throw new MunicipalityRuntimeCredentialReadinessError(
      'Runtime fleet readiness authorities are invalid',
    )
  }
  if (authorityChecksum !== options.bundle.runtimeFleetAuthorityChecksum) {
    throw new MunicipalityRuntimeCredentialReadinessError(
      'Runtime fleet readiness authorities differ from the reviewed bundle',
    )
  }
  const attestations = new Map(
    options.attestations.map((attestation) => [
      attestation.payload.consumer,
      attestation,
    ]),
  )
  const authorities = new Map(
    options.authorities.map((authority) => [authority.consumer, authority]),
  )
  if (
    options.attestations.length !== 2 ||
    attestations.size !== 2 ||
    options.authorities.length !== 2 ||
    authorities.size !== 2
  ) {
    throw new MunicipalityRuntimeCredentialReadinessError(
      'Exactly one API and one jobs fleet attestation authority are required',
    )
  }
  return (['api', 'jobs'] as const).map((consumer) => {
    const rawAttestation = attestations.get(consumer)
    const authority = authorities.get(consumer)
    if (!rawAttestation || !authority) {
      throw new MunicipalityRuntimeCredentialReadinessError(
        `${consumer} fleet readiness attestation is absent`,
      )
    }
    const parsed =
      municipalityRuntimeFleetReadinessAttestationPayloadSchema.safeParse(
        rawAttestation.payload,
      )
    if (!parsed.success) {
      throw new MunicipalityRuntimeCredentialReadinessError(
        `${consumer} fleet readiness attestation payload is invalid`,
      )
    }
    const payload = parsed.data
    const previewRoute: MunicipalityRuntimeCredentialRoute = {
      municipalityId: options.bundle.municipalityId,
      clusterKey: options.bundle.candidateRoute.clusterKey,
      databaseName: options.bundle.candidateRoute.databaseName,
      databaseRole: options.bundle.candidateRoute.databaseRole,
    }
    const writableRoute: MunicipalityRuntimeCredentialRoute = {
      ...previewRoute,
      databaseRole: options.bundle.candidateWritableRole,
    }
    const attestedAt = Date.parse(payload.attestedAt)
    if (
      payload.consumer !== consumer ||
      payload.municipalityId !== options.bundle.municipalityId ||
      payload.bundleChecksum !== options.bundleChecksum ||
      payload.activationEvidenceDigest !== options.activationEvidenceDigest ||
      payload.candidateRouteUpdatedAt !== options.candidateRouteUpdatedAt ||
      payload.routeKeyChecksums.preview !== routeKeyChecksum(previewRoute) ||
      payload.routeKeyChecksums.writable !== routeKeyChecksum(writableRoute) ||
      payload.readyInstanceCount !== payload.desiredInstanceCount ||
      attestedAt < Date.parse(options.candidateRouteUpdatedAt) ||
      attestedAt > trustedNow + 30_000 ||
      trustedNow - attestedAt > options.maximumAgeMilliseconds
    ) {
      throw new MunicipalityRuntimeCredentialReadinessError(
        `${consumer} fleet did not attest the exact live rollout and candidate route keys`,
      )
    }
    try {
      const publicKeyBytes = Buffer.from(
        authority.publicKeySpkiBase64,
        'base64',
      )
      const publicKey = createPublicKey({
        key: publicKeyBytes,
        format: 'der',
        type: 'spki',
      })
      const signature = Buffer.from(rawAttestation.signatureBase64, 'base64')
      if (
        authority.keyId !== rawAttestation.keyId ||
        authority.keyId !==
          createHash('sha256').update(publicKeyBytes).digest('hex') ||
        publicKeyBytes.toString('base64') !== authority.publicKeySpkiBase64 ||
        publicKey.asymmetricKeyType !== 'ed25519' ||
        signature.toString('base64') !== rawAttestation.signatureBase64 ||
        !verify(
          null,
          Buffer.from(
            digestMunicipalityRuntimeFleetReadinessAttestation(payload),
            'ascii',
          ),
          publicKey,
          signature,
        )
      ) {
        throw new Error('invalid fleet attestation')
      }
    } catch {
      throw new MunicipalityRuntimeCredentialReadinessError(
        `${consumer} fleet readiness attestation signature is invalid`,
      )
    }
    return {
      consumer,
      credentialRevisionChecksum: payload.credentialRevisionChecksum,
      deploymentRevisionChecksum: payload.deploymentRevisionChecksum,
      readyInstanceSetChecksum: payload.readyInstanceSetChecksum,
      readyInstanceCount: payload.readyInstanceCount,
      desiredInstanceCount: payload.desiredInstanceCount,
      attestedAt: payload.attestedAt,
      attestationChecksum:
        digestMunicipalityRuntimeFleetReadinessAttestation(payload),
    }
  })
}

const verifyPreviewFleetAttestations = (options: {
  readonly bundle: MunicipalityFreshTargetBundle
  readonly bundleChecksum: string
  readonly completionChecksum: string
  readonly importCompletedAt: string
  readonly attestations: readonly MunicipalityRuntimePreviewFleetReadinessAttestation[]
  readonly authorities: readonly MunicipalityRuntimeFleetReadinessAuthority[]
  readonly now: Date
  readonly maximumAgeMilliseconds: number
}): MunicipalityRuntimePreviewReadiness['fleetAttestations'] => {
  const trustedNow = options.now.getTime()
  const importCompletedAt = Date.parse(options.importCompletedAt)
  if (
    !Number.isFinite(trustedNow) ||
    !Number.isFinite(importCompletedAt) ||
    !checksumPattern.test(options.completionChecksum) ||
    !Number.isSafeInteger(options.maximumAgeMilliseconds) ||
    options.maximumAgeMilliseconds < 1_000 ||
    options.maximumAgeMilliseconds > 3_600_000
  ) {
    throw new MunicipalityRuntimeCredentialReadinessError(
      'Preview fleet attestation clock or completion binding is invalid',
    )
  }
  let authorityChecksum: string
  try {
    authorityChecksum = checksumMunicipalityRuntimeFleetAuthorities(
      options.authorities,
    )
  } catch {
    throw new MunicipalityRuntimeCredentialReadinessError(
      'Runtime preview fleet authorities are invalid',
    )
  }
  if (authorityChecksum !== options.bundle.runtimeFleetAuthorityChecksum) {
    throw new MunicipalityRuntimeCredentialReadinessError(
      'Runtime preview fleet authorities differ from the reviewed bundle',
    )
  }
  const attestations = new Map(
    options.attestations.map((attestation) => [
      attestation.payload.consumer,
      attestation,
    ]),
  )
  const authorities = new Map(
    options.authorities.map((authority) => [authority.consumer, authority]),
  )
  if (
    options.attestations.length !== 2 ||
    attestations.size !== 2 ||
    options.authorities.length !== 2 ||
    authorities.size !== 2
  ) {
    throw new MunicipalityRuntimeCredentialReadinessError(
      'Exactly one API and one jobs preview fleet attestation are required',
    )
  }
  const previewRoute: MunicipalityRuntimeCredentialRoute = {
    municipalityId: options.bundle.municipalityId,
    clusterKey: options.bundle.candidateRoute.clusterKey,
    databaseName: options.bundle.candidateRoute.databaseName,
    databaseRole: options.bundle.candidateRoute.databaseRole,
  }
  return (['api', 'jobs'] as const).map((consumer) => {
    const rawAttestation = attestations.get(consumer)
    const authority = authorities.get(consumer)
    if (!rawAttestation || !authority) {
      throw new MunicipalityRuntimeCredentialReadinessError(
        `${consumer} preview fleet readiness attestation is absent`,
      )
    }
    const parsed =
      municipalityRuntimePreviewFleetReadinessAttestationPayloadSchema.safeParse(
        rawAttestation.payload,
      )
    if (!parsed.success) {
      throw new MunicipalityRuntimeCredentialReadinessError(
        `${consumer} preview fleet readiness attestation payload is invalid`,
      )
    }
    const payload = parsed.data
    const attestedAt = Date.parse(payload.attestedAt)
    if (
      payload.consumer !== consumer ||
      payload.municipalityId !== options.bundle.municipalityId ||
      payload.bundleChecksum !== options.bundleChecksum ||
      payload.completionChecksum !== options.completionChecksum ||
      payload.importCompletedAt !== options.importCompletedAt ||
      payload.previewRouteKeyChecksum !== routeKeyChecksum(previewRoute) ||
      payload.readyInstanceCount !== payload.desiredInstanceCount ||
      attestedAt < importCompletedAt ||
      attestedAt > trustedNow + 30_000 ||
      trustedNow - attestedAt > options.maximumAgeMilliseconds
    ) {
      throw new MunicipalityRuntimeCredentialReadinessError(
        `${consumer} preview fleet did not attest the exact completion and live rollout`,
      )
    }
    try {
      const publicKeyBytes = Buffer.from(
        authority.publicKeySpkiBase64,
        'base64',
      )
      const publicKey = createPublicKey({
        key: publicKeyBytes,
        format: 'der',
        type: 'spki',
      })
      const signature = Buffer.from(rawAttestation.signatureBase64, 'base64')
      if (
        authority.keyId !== rawAttestation.keyId ||
        authority.keyId !==
          createHash('sha256').update(publicKeyBytes).digest('hex') ||
        publicKeyBytes.toString('base64') !== authority.publicKeySpkiBase64 ||
        publicKey.asymmetricKeyType !== 'ed25519' ||
        signature.toString('base64') !== rawAttestation.signatureBase64 ||
        !verify(
          null,
          Buffer.from(
            digestMunicipalityRuntimePreviewFleetReadinessAttestation(payload),
            'ascii',
          ),
          publicKey,
          signature,
        )
      ) {
        throw new Error('invalid preview fleet attestation')
      }
    } catch {
      throw new MunicipalityRuntimeCredentialReadinessError(
        `${consumer} preview fleet readiness attestation signature is invalid`,
      )
    }
    return {
      consumer,
      credentialRevisionChecksum: payload.credentialRevisionChecksum,
      deploymentRevisionChecksum: payload.deploymentRevisionChecksum,
      readyInstanceSetChecksum: payload.readyInstanceSetChecksum,
      readyInstanceCount: payload.readyInstanceCount,
      desiredInstanceCount: payload.desiredInstanceCount,
      attestedAt: payload.attestedAt,
      attestationChecksum:
        digestMunicipalityRuntimePreviewFleetReadinessAttestation(payload),
    }
  })
}

const rollback = async (client: ProbeClient): Promise<void> => {
  await client.query('rollback').catch(() => undefined)
}

const provePreviewWritesDenied = async (
  client: ProbeClient,
  statements: MunicipalityRuntimeWriteProbeContract['writes'],
): Promise<void> => {
  for (const statement of statements) {
    await client.query('begin')
    let denied = false
    try {
      await query(client, statement)
    } catch (error) {
      if (!isInsufficientPrivilege(error)) throw error
      denied = true
    } finally {
      await rollback(client)
    }
    if (!denied) {
      throw new MunicipalityRuntimeCredentialReadinessError(
        `Preview credential unexpectedly accepted ${statement.kind.toUpperCase()}`,
      )
    }
  }
}

const proveWritableDmlRollsBack = async (
  client: ProbeClient,
  statements: MunicipalityRuntimeWriteProbeContract['writes'],
): Promise<void> => {
  await client.query('begin')
  try {
    for (const statement of statements) {
      const result = await query(client, statement)
      if ((result.rowCount ?? 0) < 1) {
        throw new MunicipalityRuntimeCredentialReadinessError(
          `Writable credential ${statement.kind.toUpperCase()} probe did not affect a row`,
        )
      }
    }
  } finally {
    await rollback(client)
  }
}

type IdentityRow = {
  readonly currentDatabase: string
  readonly currentRole: string
  readonly identityCount: string
  readonly municipalityId: string | null
  readonly identityDatabaseName: string | null
}

const runCredentialCheck = async (options: {
  readonly bundle: MunicipalityFreshTargetBundle
  readonly consumer: MunicipalityRuntimeConsumer
  readonly access: MunicipalityCandidateAccess
  readonly resolver: MunicipalityRuntimeCredentialResolver
  readonly probe: MunicipalityRuntimeWriteProbeContract
  readonly clientFactory: (config: ClientConfig) => ProbeClient
}): Promise<MunicipalityRuntimeCredentialReadiness['checks'][number]> => {
  const route: MunicipalityRuntimeCredentialRoute = {
    municipalityId: options.bundle.municipalityId,
    clusterKey: options.bundle.candidateRoute.clusterKey,
    databaseName: options.bundle.candidateRoute.databaseName,
    databaseRole:
      options.access === 'preview'
        ? options.bundle.candidateRoute.databaseRole
        : options.bundle.candidateWritableRole,
  }
  const connection = await options.resolver.resolve({
    consumer: options.consumer,
    access: options.access,
    route,
  })
  if (!connection) {
    throw new MunicipalityRuntimeCredentialReadinessError(
      `${options.consumer}/${options.access} candidate credential is absent`,
    )
  }
  const client = options.clientFactory({
    ...connection,
    application_name: `dosvit-cutover-${options.consumer}-${options.access}`,
    database: route.databaseName,
    user: route.databaseRole,
  })
  try {
    await client.connect()
    const identity = await client.query<IdentityRow>({
      text: `
        select current_database() as "currentDatabase",
          current_user as "currentRole", count(*)::text as "identityCount",
          min(municipality_id::text) as "municipalityId",
          min(database_name) as "identityDatabaseName"
        from public.dosvit_tenant_identity
      `,
    })
    const row = identity.rows[0]
    if (
      !row ||
      row.currentDatabase !== route.databaseName ||
      row.currentRole !== route.databaseRole ||
      row.identityCount !== '1' ||
      row.municipalityId !== route.municipalityId ||
      row.identityDatabaseName !== route.databaseName
    ) {
      throw new MunicipalityRuntimeCredentialReadinessError(
        `${options.consumer}/${options.access} candidate credential resolved to the wrong database identity or role`,
      )
    }
    await query(client, options.probe.read)
    if (options.access === 'preview') {
      await provePreviewWritesDenied(client, options.probe.writes)
    } else {
      await proveWritableDmlRollsBack(client, options.probe.writes)
    }
    return {
      consumer: options.consumer,
      access: options.access,
      routeKeyChecksum: routeKeyChecksum(route),
      connectedAsExpectedRole: true,
      tenantIdentityMatched: true,
      readAccepted: true,
      writeResult: options.access === 'preview' ? 'denied' : 'rollback-passed',
    }
  } catch (error) {
    if (error instanceof MunicipalityRuntimeCredentialReadinessError) {
      throw error
    }
    throw new MunicipalityRuntimeCredentialReadinessError(
      `${options.consumer}/${options.access} candidate credential readiness failed`,
    )
  } finally {
    await client.end().catch(() => undefined)
  }
}

/**
 * Before the first route switch, proves that every live API/jobs instance has
 * the exact reviewed preview credential mounted and that direct use of each
 * credential can read the candidate while INSERT, UPDATE and DELETE fail.
 */
export const verifyMunicipalityRuntimePreviewReadiness = async (options: {
  readonly bundle: unknown
  readonly completionChecksum: string
  readonly importCompletedAt: string
  readonly resolver: MunicipalityRuntimeCredentialResolver
  readonly probe: MunicipalityRuntimeWriteProbeContract
  readonly fleetAttestations: readonly MunicipalityRuntimePreviewFleetReadinessAttestation[]
  readonly fleetAuthorities: readonly MunicipalityRuntimeFleetReadinessAuthority[]
  readonly now?: () => Date
  readonly maximumFleetAttestationAgeMilliseconds?: number
  readonly clientFactory?: (config: ClientConfig) => ProbeClient
}): Promise<MunicipalityRuntimePreviewReadiness> => {
  const bundle = parseMunicipalityFreshTargetBundle(options.bundle)
  if (
    !checksumPattern.test(options.completionChecksum) ||
    !Number.isFinite(Date.parse(options.importCompletedAt))
  ) {
    throw new MunicipalityRuntimeCredentialReadinessError(
      'Runtime preview readiness must bind a valid completed import',
    )
  }
  assertProbeContract(options.probe)
  const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)
  const fleetAttestations = verifyPreviewFleetAttestations({
    bundle,
    bundleChecksum,
    completionChecksum: options.completionChecksum,
    importCompletedAt: options.importCompletedAt,
    attestations: options.fleetAttestations,
    authorities: options.fleetAuthorities,
    now: (options.now ?? (() => new Date()))(),
    maximumAgeMilliseconds:
      options.maximumFleetAttestationAgeMilliseconds ?? 300_000,
  })
  const checks: MunicipalityRuntimePreviewReadiness['checks'][number][] = []
  for (const consumer of ['api', 'jobs'] as const) {
    const checked = await runCredentialCheck({
      bundle,
      consumer,
      access: 'preview',
      resolver: options.resolver,
      probe: options.probe,
      clientFactory: options.clientFactory ?? ((config) => new Client(config)),
    })
    if (checked.access !== 'preview' || checked.writeResult !== 'denied') {
      throw new MunicipalityRuntimeCredentialReadinessError(
        `${consumer} preview credential did not remain read-only`,
      )
    }
    checks.push({ ...checked, access: 'preview', writeResult: 'denied' })
  }
  const payload = {
    kind: 'dosvit-municipality-runtime-preview-readiness/v1' as const,
    municipalityId: bundle.municipalityId,
    bundleChecksum,
    completionChecksum: options.completionChecksum,
    importCompletedAt: options.importCompletedAt,
    probeContractChecksum: probeContractChecksum(options.probe),
    fleetAttestations,
    checks,
  }
  return {
    ...payload,
    previewReadinessChecksum: checksumJson(asJson(payload)),
  }
}

export const createMunicipalityPreviewCandidateProbe = (options: {
  readonly resolver: MunicipalityRuntimeCredentialResolver
  readonly probe: MunicipalityRuntimeWriteProbeContract
  readonly fleetAttestations: readonly MunicipalityRuntimePreviewFleetReadinessAttestation[]
  readonly fleetAuthorities: readonly MunicipalityRuntimeFleetReadinessAuthority[]
  readonly now?: () => Date
  readonly maximumFleetAttestationAgeMilliseconds?: number
  readonly clientFactory?: (config: ClientConfig) => ProbeClient
}): MunicipalityPreviewCandidateProbe => ({
  verify: async (input) => {
    const readiness = await verifyMunicipalityRuntimePreviewReadiness({
      ...input,
      resolver: options.resolver,
      probe: options.probe,
      fleetAttestations: options.fleetAttestations,
      fleetAuthorities: options.fleetAuthorities,
      ...(options.now ? { now: options.now } : {}),
      ...(options.maximumFleetAttestationAgeMilliseconds
        ? {
            maximumFleetAttestationAgeMilliseconds:
              options.maximumFleetAttestationAgeMilliseconds,
          }
        : {}),
      ...(options.clientFactory
        ? { clientFactory: options.clientFactory }
        : {}),
    })
    return { previewReadinessChecksum: readiness.previewReadinessChecksum }
  },
})

/**
 * Verifies fresh signed API/jobs rollout attestations for the exact mounted
 * credential revision and route keys, then independently logs in and probes
 * those four route-key credentials before the platform route changes. No
 * host, password, TLS material, pod identity or SQL value is copied into the
 * evidence artifact.
 */
export const verifyMunicipalityRuntimeCredentialReadiness = async (options: {
  readonly bundle: unknown
  readonly activationEvidenceDigest: string
  readonly candidateRouteUpdatedAt: string
  readonly resolver: MunicipalityRuntimeCredentialResolver
  readonly probe: MunicipalityRuntimeWriteProbeContract
  readonly fleetAttestations: readonly MunicipalityRuntimeFleetReadinessAttestation[]
  readonly fleetAuthorities: readonly MunicipalityRuntimeFleetReadinessAuthority[]
  readonly now?: () => Date
  readonly maximumFleetAttestationAgeMilliseconds?: number
  readonly clientFactory?: (config: ClientConfig) => ProbeClient
}): Promise<MunicipalityRuntimeCredentialReadiness> => {
  const bundle = parseMunicipalityFreshTargetBundle(options.bundle)
  if (
    !checksumPattern.test(options.activationEvidenceDigest) ||
    !Number.isFinite(Date.parse(options.candidateRouteUpdatedAt))
  ) {
    throw new MunicipalityRuntimeCredentialReadinessError(
      'Runtime credential readiness must bind a valid preview activation',
    )
  }
  assertProbeContract(options.probe)
  const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)
  const fleetAttestations = verifyFleetAttestations({
    bundle,
    bundleChecksum,
    activationEvidenceDigest: options.activationEvidenceDigest,
    candidateRouteUpdatedAt: options.candidateRouteUpdatedAt,
    attestations: options.fleetAttestations,
    authorities: options.fleetAuthorities,
    now: (options.now ?? (() => new Date()))(),
    maximumAgeMilliseconds:
      options.maximumFleetAttestationAgeMilliseconds ?? 300_000,
  })
  const combinations = [
    ['api', 'preview'],
    ['api', 'writable'],
    ['jobs', 'preview'],
    ['jobs', 'writable'],
  ] as const
  const checks: MunicipalityRuntimeCredentialReadiness['checks'][number][] = []
  for (const [consumer, access] of combinations) {
    checks.push(
      await runCredentialCheck({
        bundle,
        consumer,
        access,
        resolver: options.resolver,
        probe: options.probe,
        clientFactory:
          options.clientFactory ?? ((config) => new Client(config)),
      }),
    )
  }
  const payload = {
    kind: 'dosvit-municipality-runtime-credential-readiness/v1' as const,
    municipalityId: bundle.municipalityId,
    bundleChecksum,
    activationEvidenceDigest: options.activationEvidenceDigest,
    candidateRouteUpdatedAt: options.candidateRouteUpdatedAt,
    probeContractChecksum: probeContractChecksum(options.probe),
    fleetAttestations,
    checks,
  }
  return {
    ...payload,
    writeReadinessChecksum: checksumJson(asJson(payload)),
  }
}

export const createMunicipalityWritableCandidateProbe = (options: {
  readonly resolver: MunicipalityRuntimeCredentialResolver
  readonly probe: MunicipalityRuntimeWriteProbeContract
  readonly fleetAttestations: readonly MunicipalityRuntimeFleetReadinessAttestation[]
  readonly fleetAuthorities: readonly MunicipalityRuntimeFleetReadinessAuthority[]
  readonly now?: () => Date
  readonly maximumFleetAttestationAgeMilliseconds?: number
  readonly clientFactory?: (config: ClientConfig) => ProbeClient
}): MunicipalityWritableCandidateProbe => ({
  verify: async (input) => {
    const readiness = await verifyMunicipalityRuntimeCredentialReadiness({
      ...input,
      resolver: options.resolver,
      probe: options.probe,
      fleetAttestations: options.fleetAttestations,
      fleetAuthorities: options.fleetAuthorities,
      ...(options.now ? { now: options.now } : {}),
      ...(options.maximumFleetAttestationAgeMilliseconds
        ? {
            maximumFleetAttestationAgeMilliseconds:
              options.maximumFleetAttestationAgeMilliseconds,
          }
        : {}),
      ...(options.clientFactory
        ? { clientFactory: options.clientFactory }
        : {}),
    })
    return { writeReadinessChecksum: readiness.writeReadinessChecksum }
  },
})
