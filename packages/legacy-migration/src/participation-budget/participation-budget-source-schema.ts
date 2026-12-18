import { z } from 'zod'

import { participationBudgetLegacyVersions } from './participation-budget-version'

const legacyId = z.string().min(1).max(200)
// Prisma/GraphQL non-null strings may still be empty. Preserve them in the
// evidence envelope and let the safe public projection reject them.
const sourceText = z.string().max(10_000)
const timestamp = z.string().datetime({ offset: true })
const checksum = z.string().regex(/^[0-9a-f]{64}$/u)
const safeInt = z.number().int().min(0).max(2_147_483_647)

const schemaInventory = z
  .object({
    tables: z
      .object({
        Link: z
          .object({
            columns: z.tuple([
              z
                .object({
                  name: z.literal('id'),
                  prismaType: z.literal('ID'),
                  nullable: z.literal(false),
                  identity: z.literal('primary-key'),
                })
                .strict(),
              z
                .object({
                  name: z.literal('slug'),
                  prismaType: z.literal('String'),
                  nullable: z.literal(false),
                  identity: z.literal('none'),
                })
                .strict(),
            ]),
            relations: z.tuple([]),
          })
          .strict(),
      })
      .strict(),
    enums: z.object({}).strict(),
  })
  .strict()

const providerState = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('unconfigured'),
      checkedAt: z.null(),
      checkedProviderBaseUrl: z.null(),
      failureCode: z.null(),
      selectedSnapshotId: legacyId.nullable(),
    })
    .strict(),
  z
    .object({
      status: z.literal('not-checked'),
      checkedAt: z.null(),
      checkedProviderBaseUrl: z.null(),
      failureCode: z.null(),
      selectedSnapshotId: legacyId.nullable(),
    })
    .strict(),
  z
    .object({
      status: z.literal('available'),
      checkedAt: timestamp,
      checkedProviderBaseUrl: sourceText,
      failureCode: z.null(),
      selectedSnapshotId: legacyId,
    })
    .strict(),
  z
    .object({
      status: z.literal('unavailable'),
      checkedAt: timestamp,
      checkedProviderBaseUrl: sourceText,
      failureCode: z.enum([
        'timeout',
        'dns',
        'tls',
        'http-error',
        'invalid-response',
        'unknown',
      ]),
      selectedSnapshotId: legacyId.nullable(),
    })
    .strict(),
])

const providerProject = z
  .object({
    name: z.string().max(500),
    code: z.string().max(100),
    createdAt: timestamp.nullable(),
    category: z
      .object({
        name: z.string().max(200).nullable(),
        color: z.string().max(100).nullable(),
      })
      .strict()
      .nullable(),
    link: sourceText,
    status: z.string().max(100),
    author: z.string().max(300),
    budget: safeInt.nullable(),
    votes: safeInt.nullable(),
  })
  .strict()

const providerSnapshot = z
  .object({
    id: legacyId,
    providerBaseUrl: sourceText,
    capturedAt: timestamp,
    projection: z
      .object({
        start: timestamp,
        stages: z
          .array(
            z.object({ name: z.string().max(100), ends: timestamp }).strict(),
          )
          .max(20),
        projectsCount: safeInt,
        budget: safeInt,
        projects: z.array(providerProject).max(4),
      })
      .strict(),
  })
  .strict()

export const participationBudgetSourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-participation-budget-export/v2'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        coreAssignment: z
          .object({
            id: legacyId,
            moduleKey: z.literal('pb-integration'),
            state: z.enum(['active', 'inactive']),
            servingVersion: z.literal('0.0.3-beta.3'),
          })
          .strict(),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.literal('0.0.3-beta.3'),
        sourceCommit: z.literal('d93d9203f41f6334ebef0308ea6835c929816f73'),
        datamodelBlobGitOid: z.literal(
          '60f212c786a7b14345bb375e43519dcb106ef8eb',
        ),
        capturedAt: timestamp,
        schemaFingerprint: checksum,
        businessTableNames: z.array(z.string().min(1).max(200)).max(20),
        unexpectedBusinessTables: z.array(legacyId).max(100),
        abandonedPrefixedTables: z.array(legacyId).max(100),
        historyCoverage: z
          .object({
            linkChanges: z.enum(['unavailable', 'partial']),
            providerSnapshots: z.enum(['none', 'sampled']),
          })
          .strict(),
        providerState,
        sourceCounts: z
          .object({
            Link: safeInt,
            LinkChange: safeInt,
            ProviderSnapshot: safeInt,
            ProviderStage: safeInt,
            ProviderProject: safeInt,
          })
          .strict(),
        recordsChecksum: checksum,
      })
      .strict(),
    schemaInventory,
    records: z
      .object({
        links: z
          .array(z.object({ id: legacyId, slug: sourceText }).strict())
          .max(1_000),
        linkChanges: z
          .array(
            z
              .object({
                id: legacyId,
                sequence: safeInt,
                linkId: legacyId,
                appVersion: z.enum(participationBudgetLegacyVersions),
                occurredAt: timestamp,
                previousSlug: sourceText.nullable(),
                nextSlug: sourceText,
              })
              .strict(),
          )
          .max(10_000),
        providerSnapshots: z.array(providerSnapshot).max(10_000),
      })
      .strict(),
  })
  .strict()

export type ParticipationBudgetSourceExport = z.infer<
  typeof participationBudgetSourceExportSchema
>
export type ParticipationBudgetSourceProviderSnapshot =
  ParticipationBudgetSourceExport['records']['providerSnapshots'][number]
export type ParticipationBudgetSourceProject =
  ParticipationBudgetSourceProviderSnapshot['projection']['projects'][number]
