import { z } from 'zod'

import { checksumJson } from './canonical-json'
import type { JsonValue } from './migration-model'
import type {
  MunicipalityFeatureImportInvocation,
  MunicipalityFeatureImportResult,
} from './municipality-blue-green-orchestrator'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const featureKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)

export const municipalityFeatureCheckpointEvidenceSchema = z
  .object({
    extractedRecordCount: z.number().int().nonnegative(),
    loadedRecordCount: z.number().int().nonnegative(),
    sourceChecksum: checksumSchema,
    targetChecksum: checksumSchema,
  })
  .strict()

export type MunicipalityFeatureCheckpointEvidence = z.infer<
  typeof municipalityFeatureCheckpointEvidenceSchema
>

const asJson = (value: unknown): JsonValue => value as JsonValue

/**
 * This receipt deliberately contains only facts persisted in the completed
 * tenant checkpoint. The municipality reconciler can therefore reconstruct it
 * without trusting the importer subprocess or its stdout.
 */
export const checksumMunicipalityFeatureReconciliation = (input: {
  readonly featureKey: string
  readonly manifestChecksum: string
  readonly evidence: MunicipalityFeatureCheckpointEvidence
}): string =>
  checksumJson(
    asJson({
      kind: 'dosvit-municipality-feature-reconciliation-receipt/v1',
      featureKey: featureKeySchema.parse(input.featureKey),
      manifestChecksum: checksumSchema.parse(input.manifestChecksum),
      evidence: municipalityFeatureCheckpointEvidenceSchema.parse(
        input.evidence,
      ),
    }),
  )

export const checksumMunicipalityFeatureImportResult = (input: {
  readonly featureKey: string
  readonly manifestChecksum: string
  readonly reconciliationChecksum: string
}): string =>
  checksumJson(
    asJson({
      kind: 'dosvit-municipality-feature-import-result-receipt/v1',
      featureKey: featureKeySchema.parse(input.featureKey),
      status: 'completed',
      manifestChecksum: checksumSchema.parse(input.manifestChecksum),
      reconciliationChecksum: checksumSchema.parse(
        input.reconciliationChecksum,
      ),
      reconciliationVerdict: 'matched',
    }),
  )

export const createMunicipalityFeatureImportResult = (input: {
  readonly invocation: Pick<
    MunicipalityFeatureImportInvocation,
    'featureKey' | 'manifestChecksum'
  >
  readonly evidence: MunicipalityFeatureCheckpointEvidence
}): MunicipalityFeatureImportResult => {
  const reconciliationChecksum = checksumMunicipalityFeatureReconciliation({
    featureKey: input.invocation.featureKey,
    manifestChecksum: input.invocation.manifestChecksum,
    evidence: input.evidence,
  })
  return {
    featureKey: input.invocation.featureKey,
    status: 'completed',
    manifestChecksum: input.invocation.manifestChecksum,
    resultChecksum: checksumMunicipalityFeatureImportResult({
      featureKey: input.invocation.featureKey,
      manifestChecksum: input.invocation.manifestChecksum,
      reconciliationChecksum,
    }),
    reconciliationChecksum,
    reconciliationVerdict: 'matched',
  }
}
