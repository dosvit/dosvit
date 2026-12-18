import { sealMunicipalityCandidateImportRole } from '@dosvit/database/municipality-candidate-import-role'
import {
  assertMunicipalityCandidateImportRoleSealed,
  type MunicipalityCandidateImportRoleSealedEvidence,
} from '@dosvit/database/municipality-candidate-import-role-model'
import type { ClientConfig } from 'pg'
import { z } from 'zod'

import { checksumJson } from './canonical-json'
import type { JsonValue } from './migration-model'
import {
  checksumMunicipalityFreshTargetBundle,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'
import type { MunicipalityFeatureImportResult } from './municipality-blue-green-orchestrator'
import { checksumMunicipalityFeatureImportResult } from './municipality-feature-import-receipt'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const featureKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)

const completedImportSchema = z
  .object({
    featureKey: featureKeySchema,
    status: z.literal('completed'),
    manifestChecksum: checksumSchema,
    resultChecksum: checksumSchema,
    reconciliationChecksum: checksumSchema,
    reconciliationVerdict: z.literal('matched'),
  })
  .strict()

const sealReceiptPayloadSchema = z
  .object({
    kind: z.literal('dosvit-municipality-candidate-import-role-seal/v1'),
    bundleChecksum: checksumSchema,
    databaseName: z.string().min(1).max(63),
    databaseOwner: z.string().min(1).max(63),
    importRole: z.string().min(1).max(63),
    importResultSetChecksum: checksumSchema,
    sealChecksum: checksumSchema,
  })
  .strict()

export const municipalityCandidateImportRoleSealReceiptSchema =
  sealReceiptPayloadSchema.extend({ receiptChecksum: checksumSchema }).strict()

export type MunicipalityCandidateImportRoleSealReceipt = z.infer<
  typeof municipalityCandidateImportRoleSealReceiptSchema
>

export type MunicipalityCandidateImportRoleSealer = {
  readonly seal: (input: {
    readonly bundle: unknown
    readonly bundleChecksum: string
    readonly imports: readonly MunicipalityFeatureImportResult[]
  }) => Promise<MunicipalityCandidateImportRoleSealReceipt>
}

const asJson = (value: unknown): JsonValue => value as JsonValue

const parseExactCompletedImports = (input: {
  readonly bundle: ReturnType<typeof parseMunicipalityFreshTargetBundle>
  readonly imports: readonly MunicipalityFeatureImportResult[]
}): readonly z.infer<typeof completedImportSchema>[] => {
  if (input.imports.length !== input.bundle.featureManifests.length) {
    throw new Error('Candidate import-role seal requires every feature receipt')
  }
  return input.imports.map((rawResult, index) => {
    const result = completedImportSchema.parse(rawResult)
    const manifest = input.bundle.featureManifests[index]
    if (
      !manifest ||
      result.featureKey !== manifest.featureKey ||
      result.manifestChecksum !== manifest.manifestChecksum ||
      result.resultChecksum !==
        checksumMunicipalityFeatureImportResult({
          featureKey: result.featureKey,
          manifestChecksum: result.manifestChecksum,
          reconciliationChecksum: result.reconciliationChecksum,
        })
    ) {
      throw new Error(
        'Candidate import-role seal received a non-reproducible import receipt',
      )
    }
    return result
  })
}

const assertExpectedSeal = (
  evidence: MunicipalityCandidateImportRoleSealedEvidence,
  expectedChecksum: string,
): MunicipalityCandidateImportRoleSealedEvidence =>
  assertMunicipalityCandidateImportRoleSealed(evidence, expectedChecksum)

/** Production adapter that closes the temporary executor after exact imports. */
export const createPostgresMunicipalityCandidateImportRoleSealer = (options: {
  readonly candidateAdmin: ClientConfig
}): MunicipalityCandidateImportRoleSealer => ({
  seal: async (input) => {
    const bundle = parseMunicipalityFreshTargetBundle(input.bundle)
    const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)
    if (input.bundleChecksum !== bundleChecksum) {
      throw new Error('Candidate import-role seal bundle checksum drifted')
    }
    const imports = parseExactCompletedImports({
      bundle,
      imports: input.imports,
    })
    const evidence = await sealMunicipalityCandidateImportRole({
      candidateAdmin: options.candidateAdmin,
      expectedDatabaseName: bundle.candidateRoute.databaseName,
      expectedDatabaseOwner: bundle.candidateRoute.databaseOwner,
      importRole: bundle.candidateImportRole,
    })
    const sealed = assertExpectedSeal(
      evidence,
      bundle.candidateImportRoleSealChecksum,
    )
    const receiptPayload = sealReceiptPayloadSchema.parse({
      kind: 'dosvit-municipality-candidate-import-role-seal/v1',
      bundleChecksum,
      databaseName: sealed.databaseName,
      databaseOwner: sealed.databaseOwner,
      importRole: sealed.importRole,
      importResultSetChecksum: checksumJson(asJson(imports)),
      sealChecksum: sealed.fingerprintChecksum,
    })
    return municipalityCandidateImportRoleSealReceiptSchema.parse({
      ...receiptPayload,
      receiptChecksum: checksumJson(asJson(receiptPayload)),
    })
  },
})

export const parseMunicipalityCandidateImportRoleSealReceipt = (
  input: unknown,
): MunicipalityCandidateImportRoleSealReceipt => {
  const receipt = municipalityCandidateImportRoleSealReceiptSchema.parse(input)
  const { receiptChecksum, ...payload } = receipt
  if (checksumJson(asJson(payload)) !== receiptChecksum) {
    throw new Error('Candidate import-role seal receipt checksum differs')
  }
  return receipt
}
