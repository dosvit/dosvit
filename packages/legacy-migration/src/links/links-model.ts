import type { LinksColorToken } from '@dosvit/contracts/links'

import type { PreparedMigrationRecord } from '../migration-model'
import type { SupportedLinksSourceVersion } from './links-version'

export type LinksMigrationValue = {
  readonly kind: 'external-link'
  readonly label: string
  readonly url: string
  readonly colorToken: LinksColorToken
  readonly isActive: boolean
  readonly createdAt: string
  readonly updatedAt: string
}

export type LinksPlanRecord = PreparedMigrationRecord<LinksMigrationValue>

export type LinksIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'abandoned-migration-residue'
    | 'duplicate-relation'
    | 'duplicate-source-identity'
    | 'invalid-color-token'
    | 'invalid-relation'
    | 'invalid-target-label'
    | 'invalid-target-url'
    | 'missing-ukrainian-translation'
    | 'normalized-label'
    | 'orphan-translation'
    | 'translation-multiple-parents'
    | 'unselected-locale'
  readonly entityType: 'Link' | 'LinkTranslation' | 'LinkTranslations'
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type LinksPlan = {
  readonly sourceVersion: SupportedLinksSourceVersion
  readonly featureEnabled: boolean
  readonly records: readonly LinksPlanRecord[]
  readonly issues: readonly LinksIssue[]
  readonly counts: {
    readonly links: number
    readonly active: number
    readonly inactive: number
    readonly translations: number
    readonly relations: number
    readonly selectedUkrainianTranslations: number
  }
  readonly routes: readonly string[]
  readonly sourceInventoryChecksum: string
}

export type LinksExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}
