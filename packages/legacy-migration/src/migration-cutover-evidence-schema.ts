import { z } from 'zod'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const migrationKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
const teamOwnerSchema = z
  .string()
  .min(2)
  .max(120)
  .regex(/^[a-z0-9]+(?:[._/-][a-z0-9]+)*$/u)
const evidenceReferenceSchema = z
  .string()
  .min(3)
  .max(240)
  .regex(/^[a-z0-9]+(?:[._/:=-][a-z0-9]+)*$/u)

const commonEvidenceFields = {
  version: z.literal(1),
  planChecksum: checksumSchema,
  municipalityKey: migrationKeySchema,
  featureKey: migrationKeySchema,
  evidenceRef: evidenceReferenceSchema,
  recordedAt: z.string().datetime({ offset: true }),
  recordedBy: teamOwnerSchema,
}

const matchedReconciliationFacts = z
  .object({ verdict: z.literal('matched'), reportChecksum: checksumSchema })
  .strict()

const smokeCheckSchema = z
  .object({
    surface: z.enum(['public', 'admin', 'api', 'identity', 'jobs']),
    verdict: z.literal('passed'),
  })
  .strict()

export const cutoverEvidenceManifestSchema = z.discriminatedUnion('step', [
  z
    .object({
      ...commonEvidenceFields,
      step: z.literal('backup-restored'),
      facts: z
        .object({
          backupArtifactChecksum: checksumSchema,
          restoreVerification: z.literal('passed'),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...commonEvidenceFields,
      step: z.literal('rehearsal-approved'),
      facts: z
        .object({
          rehearsalReportChecksum: checksumSchema,
          decision: z.literal('approved'),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...commonEvidenceFields,
      step: z.literal('bulk-copy-reconciled'),
      facts: matchedReconciliationFacts,
    })
    .strict(),
  z
    .object({
      ...commonEvidenceFields,
      step: z.literal('active-processes-drained'),
      facts: z
        .object({
          processKinds: z.array(migrationKeySchema).min(1).max(20),
          remainingProcessCount: z.literal(0),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...commonEvidenceFields,
      step: z.literal('dual-write-consistency-passed'),
      facts: matchedReconciliationFacts,
    })
    .strict(),
  z
    .object({
      ...commonEvidenceFields,
      step: z.literal('maintenance-announced'),
      facts: z
        .object({
          announcementChecksum: checksumSchema,
          audienceConfirmation: z.literal('confirmed'),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...commonEvidenceFields,
      step: z.literal('source-writes-frozen'),
      facts: z
        .object({
          writeBlockVerificationChecksum: checksumSchema,
          writesBlocked: z.literal(true),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...commonEvidenceFields,
      step: z.literal('final-migration-reconciled'),
      facts: z
        .object({
          migrationManifestChecksum: checksumSchema,
          migrationResultChecksum: checksumSchema,
          reconciliation: matchedReconciliationFacts,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...commonEvidenceFields,
      step: z.literal('traffic-switched'),
      facts: z
        .object({
          routingEvidenceChecksum: checksumSchema,
          routingVerification: z.literal('passed'),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...commonEvidenceFields,
      step: z.literal('smoke-passed'),
      facts: z
        .object({
          smokeReportChecksum: checksumSchema,
          checks: z.array(smokeCheckSchema).min(1).max(5),
        })
        .strict()
        .superRefine((facts, context) => {
          const surfaces = new Set(facts.checks.map(({ surface }) => surface))
          if (surfaces.size !== facts.checks.length) {
            context.addIssue({
              code: 'custom',
              message: 'Smoke evidence contains a duplicate surface',
              path: ['checks'],
            })
          }
        }),
    })
    .strict(),
  z
    .object({
      ...commonEvidenceFields,
      step: z.literal('target-writes-opened'),
      facts: z
        .object({
          writeVerificationChecksum: checksumSchema,
          writesAccepted: z.literal(true),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...commonEvidenceFields,
      step: z.literal('observation-completed'),
      facts: z
        .object({
          observationReportChecksum: checksumSchema,
          decision: z.literal('retain-target'),
        })
        .strict(),
    })
    .strict(),
])

export type CutoverEvidenceManifest = z.infer<
  typeof cutoverEvidenceManifestSchema
>

export const cutoverEvidenceEntrySchema = z
  .object({
    kind: z.literal('dosvit-migration-cutover-evidence/v1'),
    sequence: z.number().int().positive().max(100),
    planChecksum: checksumSchema,
    previousEvidenceChecksum: checksumSchema.nullable(),
    evidence: cutoverEvidenceManifestSchema,
    evidenceChecksum: checksumSchema,
  })
  .strict()

export type CutoverEvidenceEntry = z.infer<typeof cutoverEvidenceEntrySchema>
