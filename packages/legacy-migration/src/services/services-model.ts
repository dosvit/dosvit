import type { JsonValue, PreparedMigrationRecord } from '../migration-model'
import type { SupportedServicesSourceVersion } from './services-version'

export type ServicesMigrationValue =
  | {
      readonly kind: 'settings'
      readonly about: JsonValue
      readonly aboutHtml: string
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'section'
      readonly state: 'draft' | 'published'
      readonly slug: string
      readonly title: string
      readonly welcome: JsonValue
      readonly welcomeHtml: string
      readonly iconKey: number | null
      readonly sortOrder: number
      readonly parentId: string | null
      readonly responsibleCommunityUnitId: string | null
      readonly responsibleEnterpriseId: string | null
      readonly newsTagId: string | null
      readonly documentTagId: string | null
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'service'
      readonly state: 'draft' | 'published'
      readonly serviceKind: 'internal' | 'external'
      readonly sectionId: string
      readonly slug: string | null
      readonly externalUrl: string | null
      readonly title: string
      readonly sortOrder: number
      readonly body: JsonValue
      readonly bodyHtml: string
      readonly instructions: JsonValue
      readonly instructionsHtml: string
      readonly serviceTerm: string | null
      readonly refusal: JsonValue
      readonly refusalHtml: string
      readonly resultText: string | null
      readonly mapUrl: string | null
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'online-link'
      readonly serviceId: string
      readonly title: string
      readonly url: string
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'regulatory-link'
      readonly serviceId: string
      readonly title: string
      readonly url: string
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'rate'
      readonly serviceId: string
      readonly title: string
      readonly unit: string
      readonly rateText: string
      readonly note: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'stored-object'
      readonly municipalityId: string
      readonly ownerFeature: 'services'
      readonly objectKey: string
      readonly originalName: string
      readonly mediaType: string
      readonly sizeBytes: number
      readonly sha256: string
      readonly state: 'ready'
      readonly createdAt: string
      readonly readyAt: string
    }
  | {
      readonly kind: 'template'
      readonly serviceId: string
      readonly objectId: string
      readonly title: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'provider-link'
      readonly serviceId: string
      readonly enterpriseId: string
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'document-link'
      readonly serviceId: string
      readonly documentId: string
      readonly purpose: 'related' | 'rate-regulation'
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }

export type ServicesPlanRecord = PreparedMigrationRecord<ServicesMigrationValue>

export type ServicesIssueSeverity = 'blocker' | 'warning'
export type ServicesIssue = {
  readonly severity: ServicesIssueSeverity
  readonly code:
    | 'abandoned-migration-residue'
    | 'duplicate-source-identity'
    | 'duplicate-target-slug'
    | 'invalid-about-cardinality'
    | 'invalid-hierarchy'
    | 'invalid-reference'
    | 'invalid-relation'
    | 'invalid-rich-text'
    | 'invalid-target-value'
    | 'invalid-ukrainian-translation'
    | 'missing-route-identity'
    | 'nullable-sort-normalized'
    | 'relation-order-fallback'
    | 'unsupported-rich-text'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type ServicesPlannedObject = {
  readonly source: {
    readonly storageArea: string
    readonly objectKey: string
    readonly byteSize: number
    readonly sha256: string
  }
  readonly target: {
    readonly municipalityId: string
    readonly objectId: string
    readonly objectKey: string
    readonly mediaType: string
  }
}

export type ServicesVerifiedObject = {
  readonly objectId: string
  readonly byteSize: number
  readonly sha256: string
}

export type ServicesObjectTransferReport = {
  readonly verified: number
  readonly copied: number
  readonly replacedOrphans: number
  readonly unchanged: number
  readonly objects: readonly ServicesVerifiedObject[]
}

export type ServicesPlan = {
  readonly sourceVersion: SupportedServicesSourceVersion
  readonly featureEnabled: boolean
  readonly records: readonly ServicesPlanRecord[]
  readonly objects: readonly ServicesPlannedObject[]
  readonly issues: readonly ServicesIssue[]
  readonly counts: {
    readonly settings: number
    readonly sections: number
    readonly publishedSections: number
    readonly draftSections: number
    readonly services: number
    readonly publishedServices: number
    readonly draftServices: number
    readonly onlineLinks: number
    readonly regulatoryLinks: number
    readonly rates: number
    readonly templates: number
    readonly providerLinks: number
    readonly relatedDocumentLinks: number
    readonly rateRegulationDocumentLinks: number
  }
  readonly routes: readonly string[]
  readonly sourceInventoryChecksum: string
}

export type ServicesExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}
