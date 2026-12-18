import { createHash } from 'node:crypto'

import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { BudgetSimulatorImportError } from './budget-simulator-error'
import { selectBudgetSimulatorSourceAdapter } from './budget-simulator-version'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/)
const timestampSchema = z.string().datetime({ offset: true })
const legacyIdSchema = z.string().min(1).max(200)

const iframeSchema = z
  .object({
    id: legacyIdSchema,
    slug: z.string().max(10_000),
  })
  .strict()

const normalizedSchemaInventorySchema = z
  .object({
    tables: z
      .object({
        Iframe: z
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

const manifestSchema = z
  .object({
    format: z.literal('dosvit-budget-simulator-export/v1'),
    snapshotKind: z.literal('full'),
    municipalityId: z.string().uuid(),
    featureAssignment: z.enum(['active', 'inactive']),
    sourceDatabase: z.string().min(1).max(200),
    sourceVersion: z.literal('0.0.2-beta.4'),
    capturedAt: timestampSchema,
    schemaFingerprint: checksumSchema,
    businessTableNames: z.array(z.string().min(1).max(200)).max(20),
    unexpectedBusinessTables: z.array(z.string().min(1).max(200)).max(100),
    abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(100),
    sourceCounts: z.object({ Iframe: z.number().int().nonnegative() }).strict(),
    recordsChecksum: checksumSchema,
  })
  .strict()

const sourceExportSchema = z
  .object({
    manifest: manifestSchema,
    schemaInventory: normalizedSchemaInventorySchema,
    records: z.object({ iframes: z.array(iframeSchema).max(1_000) }).strict(),
  })
  .strict()

export type BudgetSimulatorSourceExport = z.infer<typeof sourceExportSchema>
export type BudgetSimulatorSourceRecords =
  BudgetSimulatorSourceExport['records']
export type VerifiedBudgetSimulatorSourceExport = {
  readonly rawChecksum: string
  readonly source: BudgetSimulatorSourceExport
}

export const budgetSimulatorSchemaInventory = {
  tables: {
    Iframe: {
      columns: [
        {
          name: 'id',
          prismaType: 'ID',
          nullable: false,
          identity: 'primary-key',
        },
        {
          name: 'slug',
          prismaType: 'String',
          nullable: false,
          identity: 'none',
        },
      ],
      relations: [],
    },
  },
  enums: {},
} as const

const toJsonValue = (value: unknown): JsonValue => value as JsonValue

export const budgetSimulatorSchemaFingerprint = checksumJson(
  toJsonValue(budgetSimulatorSchemaInventory),
)

export const checksumBudgetSimulatorSourceRecords = (
  records: BudgetSimulatorSourceRecords,
): string => checksumJson(toJsonValue(records))

const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(toJsonValue(left)) === checksumJson(toJsonValue(right))

export const parseBudgetSimulatorSourceExport = (
  input: unknown,
): BudgetSimulatorSourceExport => {
  const source = sourceExportSchema.parse(input)
  selectBudgetSimulatorSourceAdapter(source.manifest.sourceVersion)

  if (source.manifest.schemaFingerprint !== budgetSimulatorSchemaFingerprint) {
    throw new BudgetSimulatorImportError(
      'BUDGET_SIMULATOR_SCHEMA_FINGERPRINT_MISMATCH',
      'Budget Simulator source schema does not match reviewed beta.4',
    )
  }
  if (!sameJson(source.schemaInventory, budgetSimulatorSchemaInventory)) {
    throw new BudgetSimulatorImportError(
      'BUDGET_SIMULATOR_SCHEMA_INVENTORY_MISMATCH',
      'Budget Simulator normalized schema descriptor is not the reviewed schema',
    )
  }
  if (!sameJson(source.manifest.businessTableNames, ['Iframe'])) {
    throw new BudgetSimulatorImportError(
      'BUDGET_SIMULATOR_TABLE_INVENTORY_MISMATCH',
      'Budget Simulator business table inventory must contain only Iframe',
    )
  }
  if (source.manifest.sourceCounts.Iframe !== source.records.iframes.length) {
    throw new BudgetSimulatorImportError(
      'BUDGET_SIMULATOR_SOURCE_COUNT_MISMATCH',
      'Budget Simulator source count does not match the complete Iframe export',
    )
  }
  if (
    checksumBudgetSimulatorSourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new BudgetSimulatorImportError(
      'BUDGET_SIMULATOR_RECORDS_CHECKSUM_MISMATCH',
      'Budget Simulator records do not match their embedded checksum',
    )
  }
  return source
}

export const parseBudgetSimulatorSourceExportJson = (
  rawJson: string,
): VerifiedBudgetSimulatorSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new BudgetSimulatorImportError(
      'BUDGET_SIMULATOR_EXPORT_JSON_INVALID',
      'Budget Simulator source export is not valid JSON',
    )
  }
  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseBudgetSimulatorSourceExport(input),
  }
}
