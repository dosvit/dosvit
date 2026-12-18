import { PetitionsImportError } from './petitions-error'

export const supportedPetitionsSourceVersions = [
  '0.1.1-beta.9',
  '0.1.1-beta.11',
] as const

export type PetitionsSourceVersion =
  (typeof supportedPetitionsSourceVersions)[number]

export type PetitionsSourceAdapter =
  | 'prisma-0.1.1-beta.9'
  | 'prisma-0.1.1-beta.11'

export type PetitionsAuditSnapshotFormat = 'basic' | 'file-snapshot'

/** Only serving versions proven by the Core assignment inventory are valid. */
export const selectPetitionsSourceAdapter = (
  version: string,
): {
  readonly adapter: PetitionsSourceAdapter
  readonly auditSnapshotFormat: PetitionsAuditSnapshotFormat
} => {
  switch (version) {
    case '0.1.1-beta.9':
      return {
        adapter: 'prisma-0.1.1-beta.9',
        auditSnapshotFormat: 'basic',
      }
    case '0.1.1-beta.11':
      return {
        adapter: 'prisma-0.1.1-beta.11',
        auditSnapshotFormat: 'file-snapshot',
      }
    default:
      throw new PetitionsImportError(
        'PETITIONS_SOURCE_VERSION_UNKNOWN',
        'Petitions source version has no reviewed serving adapter',
      )
  }
}
