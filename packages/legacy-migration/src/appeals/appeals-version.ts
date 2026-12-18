import { AppealsImportError } from './appeals-error'

export const supportedAppealsSourceVersions = [
  '0.1.1-beta.20',
  '0.1.1-beta.21',
  '0.1.1-beta.24',
] as const

export type AppealsSourceVersion =
  (typeof supportedAppealsSourceVersions)[number]

export type AppealsSourceAdapter =
  | 'prisma-0.1.1-beta.20'
  | 'prisma-0.1.1-beta.21'
  | 'prisma-0.1.1-beta.24'

export type AppealsAuditSnapshotFormat = 'basic' | 'file-snapshot'

/** Only versions selected as authoritative by the Core inventory are valid. */
export const selectAppealsSourceAdapter = (
  version: string,
): {
  readonly adapter: AppealsSourceAdapter
  readonly auditSnapshotFormat: AppealsAuditSnapshotFormat
} => {
  switch (version) {
    case '0.1.1-beta.20':
      return {
        adapter: 'prisma-0.1.1-beta.20',
        auditSnapshotFormat: 'basic',
      }
    case '0.1.1-beta.21':
      return {
        adapter: 'prisma-0.1.1-beta.21',
        auditSnapshotFormat: 'file-snapshot',
      }
    case '0.1.1-beta.24':
      return {
        adapter: 'prisma-0.1.1-beta.24',
        auditSnapshotFormat: 'file-snapshot',
      }
    default:
      throw new AppealsImportError(
        'APPEALS_SOURCE_VERSION_UNKNOWN',
        'Appeals source version has no reviewed serving adapter',
      )
  }
}
