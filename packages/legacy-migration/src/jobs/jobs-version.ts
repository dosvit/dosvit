import { JobsImportError } from './jobs-error'

export const supportedJobsSourceVersions = [
  '0.1.1-beta.12',
  '0.1.1-beta.13',
  '0.1.1-beta.14',
] as const

export type JobsSourceVersion = (typeof supportedJobsSourceVersions)[number]

export type JobsSourceAdapter = 'prisma-0.1.1-current-schema'

export type JobsAuditSnapshotFormat = 'basic' | 'file-snapshot'

export const jobsServingCommits = {
  '0.1.1-beta.12': '752d4221b0af38d8fc0bcd742f3c2ed68d105926',
  '0.1.1-beta.13': '42e71a65c1ad90d436076e0a15d497a26f9172a2',
  '0.1.1-beta.14': 'a8a968611da844bd72fba6937a5fb4e62d03e016',
} as const satisfies Readonly<Record<JobsSourceVersion, string>>

/**
 * These are the only Jobs versions assigned as authoritative by the reviewed
 * Core inventory. All three serve the same checked-in Prisma 1 datamodel.
 */
export const selectJobsSourceAdapter = (
  version: string,
): {
  readonly adapter: JobsSourceAdapter
  readonly sourceCommit: string
  readonly auditSnapshotFormat: JobsAuditSnapshotFormat
  readonly resumeSearchCountAvailable: boolean
} => {
  switch (version) {
    case '0.1.1-beta.12':
      return {
        adapter: 'prisma-0.1.1-current-schema',
        sourceCommit: jobsServingCommits[version],
        auditSnapshotFormat: 'basic',
        resumeSearchCountAvailable: false,
      }
    case '0.1.1-beta.13':
      return {
        adapter: 'prisma-0.1.1-current-schema',
        sourceCommit: jobsServingCommits[version],
        auditSnapshotFormat: 'file-snapshot',
        resumeSearchCountAvailable: false,
      }
    case '0.1.1-beta.14':
      return {
        adapter: 'prisma-0.1.1-current-schema',
        sourceCommit: jobsServingCommits[version],
        auditSnapshotFormat: 'file-snapshot',
        resumeSearchCountAvailable: true,
      }
    default:
      throw new JobsImportError(
        'JOBS_SOURCE_VERSION_UNKNOWN',
        'Jobs source version has no reviewed authoritative adapter',
      )
  }
}
