import { v5 as uuidV5 } from 'uuid'

import type { MigrationManifest } from './migration-manifest'
import type { LegacyRecordIdentity } from './migration-model'

// This namespace is permanent migration infrastructure. Changing it would
// remap every imported legacy identity to a different target UUID.
export const dosvitLegacyMigrationNamespace =
  'c247ee4c-004b-5d3c-9751-21a7c3e51012'

export const createLegacyMappingKey = (
  manifest: MigrationManifest,
  identity: LegacyRecordIdentity,
): string =>
  [
    manifest.municipalityId,
    manifest.featureKey,
    manifest.source.system,
    manifest.source.database,
    manifest.source.version,
    identity.entityType,
    identity.legacyId,
  ].join('\u001f')

export const createDeterministicTargetId = (
  manifest: MigrationManifest,
  identity: LegacyRecordIdentity,
): string =>
  uuidV5(
    createLegacyMappingKey(manifest, identity),
    dosvitLegacyMigrationNamespace,
  )
