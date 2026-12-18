import { createTenantAuditEventRepository } from '@dosvit/database/audit'
import type { MunicipalityDatabaseRuntime } from '@dosvit/database/runtime'
import { documentsFeatureDefinition } from '@dosvit/documents/definition'
import {
  createDrizzleDocumentsRepository,
  type DocumentsBulkProcessResult,
} from '@dosvit/documents/server'

export type DocumentsBulkOperationResult =
  | ({
      readonly municipalityId: string
      readonly runId: string
    } & DocumentsBulkProcessResult)
  | {
      readonly kind: 'municipality-not-found'
      readonly municipalityId: string
      readonly runId: string
    }
  | {
      readonly kind: 'feature-disabled'
      readonly municipalityId: string
      readonly runId: string
    }

export type DocumentsBulkDataSource = {
  readonly processBulk: (input: {
    readonly municipalityId: string
    readonly runId: string
    readonly occurredAt: Date
  }) => Promise<DocumentsBulkOperationResult>
}

export type DocumentsBulkOperations = {
  readonly processBulk: (input: {
    readonly municipalityId: string
    readonly runId: string
  }) => Promise<DocumentsBulkOperationResult>
}

export const createDocumentsBulkOperations = (input: {
  readonly dataSource: DocumentsBulkDataSource
  readonly now?: () => Date
}): DocumentsBulkOperations => ({
  processBulk: ({ municipalityId, runId }) =>
    input.dataSource.processBulk({
      municipalityId,
      runId,
      occurredAt: input.now?.() ?? new Date(),
    }),
})

export const createRuntimeDocumentsBulkDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): DocumentsBulkDataSource => ({
  async processBulk({ municipalityId, runId, occurredAt }) {
    const municipality =
      await runtime.resolveReadyMunicipalityById(municipalityId)
    if (!municipality) {
      return { kind: 'municipality-not-found', municipalityId, runId }
    }
    if (
      !municipality.enabledFeatures.some(
        (feature) => feature.key === documentsFeatureDefinition.key,
      )
    ) {
      return { kind: 'feature-disabled', municipalityId, runId }
    }
    const organizationId = municipality.logtoOrganizationId
    if (!organizationId) {
      throw new Error(
        `Municipality ${municipalityId} has no organization for Documents bulk audit`,
      )
    }
    const result = await runtime.withTenantDatabase(municipality, (database) =>
      createDrizzleDocumentsRepository(
        database,
        municipalityId,
        (transaction) =>
          createTenantAuditEventRepository(transaction, {
            municipalityId,
            organizationId,
          }),
      ).processBulk(runId, occurredAt),
    )
    return { ...result, municipalityId, runId }
  },
})
