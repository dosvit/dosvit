import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'

export const participationBudgetBeta3SourceIdentity = {
  sourceVersion: '0.0.3-beta.3',
  sourceCommit: 'd93d9203f41f6334ebef0308ea6835c929816f73',
  datamodelBlobGitOid: '60f212c786a7b14345bb375e43519dcb106ef8eb',
} as const

export const participationBudgetBeta3SchemaInventory = {
  tables: {
    Link: {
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

export const participationBudgetBeta3BusinessTableNames = ['Link'] as const
export const participationBudgetBeta3SchemaFingerprint = checksumJson(
  participationBudgetBeta3SchemaInventory as unknown as JsonValue,
)
