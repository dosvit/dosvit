import { createHash } from 'node:crypto'

import { z } from 'zod'

import { MigrationOperationalError } from '../migration-error'
import type { MigrationManifest } from '../migration-manifest'

import {
  type LegacyIdentityDecision,
  type LegacyIdentitySource,
  parseLegacyIdentityDecisions,
  parseLegacyIdentitySource,
} from './identity-migration-plan'

const providerConnectorSchema = z.string().trim().min(1).max(120)

export const identityMigrationFeatureKey = 'identity'
export const identityMigrationImporterVersion = 'identity/1'
export const identityMigrationSourceSystem = 'legacy-identity'
export const identityMigrationSourceVersion = 'identity-export/1'

const envelopeSchema = z
  .object({
    version: z.literal(1),
    municipalityId: z.string().uuid(),
    municipalityKey: z
      .string()
      .min(1)
      .max(120)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
    logtoOrganizationId: z.string().trim().min(1).max(80),
    identities: z.array(z.unknown()),
    decisions: z.array(z.unknown()),
    providerConnectors: z
      .object({
        'bankid-nbu': providerConnectorSchema.optional(),
        'id-gov-ua': providerConnectorSchema.optional(),
        'bankid-privat': providerConnectorSchema.optional(),
        facebook: providerConnectorSchema.optional(),
      })
      .strict(),
  })
  .strict()

export type IdentityMigrationSourceEnvelope = {
  readonly version: 1
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly logtoOrganizationId: string
  readonly identities: readonly LegacyIdentitySource[]
  readonly decisions: readonly LegacyIdentityDecision[]
  readonly providerConnectors: Readonly<
    Partial<
      Record<
        LegacyIdentitySource['providerIdentities'][number]['providerKey'],
        string
      >
    >
  >
}

export type VerifiedIdentityMigrationSourceEnvelope = {
  readonly rawChecksum: string
  readonly source: IdentityMigrationSourceEnvelope
}

export const parseIdentityMigrationSourceEnvelope = (
  input: unknown,
): IdentityMigrationSourceEnvelope => {
  const parsed = envelopeSchema.parse(input)
  const identities = parseLegacyIdentitySource(parsed.identities)
  const decisions = parseLegacyIdentityDecisions(parsed.decisions)
  const usedProviders = new Set(
    identities.flatMap(({ providerIdentities }) =>
      providerIdentities.map(({ providerKey }) => providerKey),
    ),
  )
  for (const providerKey of usedProviders) {
    if (!parsed.providerConnectors[providerKey]) {
      throw new Error(
        `Identity migration source is missing the Logto connector target for ${providerKey}.`,
      )
    }
  }

  const providerConnectors = Object.fromEntries(
    Object.entries(parsed.providerConnectors).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  ) as IdentityMigrationSourceEnvelope['providerConnectors']

  return {
    version: parsed.version,
    municipalityId: parsed.municipalityId,
    municipalityKey: parsed.municipalityKey,
    logtoOrganizationId: parsed.logtoOrganizationId,
    identities,
    decisions,
    providerConnectors,
  }
}

export const parseIdentityMigrationSourceEnvelopeJson = (
  rawJson: string,
): VerifiedIdentityMigrationSourceEnvelope => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new MigrationOperationalError(
      'IDENTITY_EXPORT_JSON_INVALID',
      'Identity migration source export is not valid JSON',
    )
  }

  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseIdentityMigrationSourceEnvelope(input),
  }
}

export const assertIdentityMigrationManifestMetadata = (
  manifest: MigrationManifest,
): void => {
  if (
    manifest.featureKey !== identityMigrationFeatureKey ||
    manifest.importerVersion !== identityMigrationImporterVersion ||
    manifest.source.system !== identityMigrationSourceSystem ||
    manifest.source.version !== identityMigrationSourceVersion
  ) {
    throw new MigrationOperationalError(
      'IDENTITY_MANIFEST_UNSUPPORTED',
      'Identity migration requires the strict identity/1 legacy-identity manifest',
    )
  }
}

export const assertIdentityMigrationManifest = (input: {
  readonly manifest: MigrationManifest
  readonly source: IdentityMigrationSourceEnvelope
  readonly rawChecksum: string
}): void => {
  assertIdentityMigrationManifestMetadata(input.manifest)
  if (
    input.manifest.municipalityId !== input.source.municipalityId ||
    input.manifest.municipalityKey !== input.source.municipalityKey
  ) {
    throw new MigrationOperationalError(
      'IDENTITY_MANIFEST_MUNICIPALITY_MISMATCH',
      'Identity source and manifest name different municipalities',
    )
  }
  if (input.manifest.source.exportChecksum !== input.rawChecksum) {
    throw new MigrationOperationalError(
      'IDENTITY_SOURCE_CHECKSUM_MISMATCH',
      'Identity source bytes do not match the manifest checksum',
    )
  }
}
