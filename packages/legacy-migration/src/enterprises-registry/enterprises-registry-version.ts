import { EnterprisesRegistryImportError } from './enterprises-registry-error'

export const enterprisesRegistryServingVersion = '1.2.1-beta.11' as const
export type EnterprisesRegistrySourceVersion =
  typeof enterprisesRegistryServingVersion

export const enterprisesRegistryServingCommit =
  '5ce119aaf9df1ef825165be2dfa7dcade77a23c0' as const
export const enterprisesRegistryServingRootTree =
  'edec1ad6a6f7720cebefab18a60ebe13c2dcd0a8' as const
export const enterprisesRegistryServingDatamodelTree =
  '517a2532d48fef06a0bf31ca19bf400ea22a8815' as const

export const enterprisesRegistryServingDatamodelBlobs = {
  'branch.graphql': 'b52d57c2f02d971166895fe61938eccc8dcbf7c7',
  'display.graphql': '8e6458d563eb1224625c4b374417496f24c57a17',
  'enterprise.graphql': '4a47a2696cd884153242971dbe3ee2d5f14f1ab4',
  'enterpriseAttachment.graphql': '5d1e31b9e5ed8f8a17add426c6fd8229418b8ad7',
  'file.graphql': '14a2e933382bd3ca90184460ff34ca98d839a8c7',
  'gallery.graphql': '978ab3ca60d8c2891139cc02b912f7a5f8727ca8',
  'geo.graphql': 'd11246365780b6a2c41087eb8654052e2aa3e1df',
  'ownType.graphql': '1140dc79c7d7f736c361f562f5fd29c4c34b5c25',
  'product.graphql': '1df677d40776d8c125a5b8a4992061a26fe2777a',
  'productType.graphql': 'b299f83bfc0c2caa50114b698469feff048075b6',
  'schedule.graphql': '3145d0f48bf2a24ee4f991b64025316145c27bb8',
  'status.graphql': 'd183328966d72a0d218d4316f67b7f9c82cc891d',
} as const

/**
 * Every tag observed in the nested legacy repository. Historical tags are
 * named so operators get a review-required error instead of treating a typo
 * and a known old schema as the same condition.
 */
export const enterprisesRegistryKnownVersions = [
  '0.0.1',
  '0.0.2',
  '0.0.3',
  '0.0.4',
  '0.0.5',
  '0.0.6',
  '0.0.7',
  '0.0.8',
  '0.0.9',
  '0.0.10',
  '0.0.11',
  '0.0.12',
  '0.0.13',
  '0.0.14',
  '0.0.15',
  '0.0.16',
  '1.0.0',
  '1.0.1-beta.1',
  '1.0.1-beta.2',
  '1.0.1-beta.3',
  '1.0.2-beta.1',
  '1.0.3-beta.1',
  '1.0.4-beta.1',
  '1.0.4-beta.2',
  '1.0.4-beta.3',
  '1.0.5-beta.1',
  '1.0.6-beta.1',
  '1.0.6-beta.2',
  '1.0.6-beta.3',
  '1.1.0-beta.1',
  '1.1.0-beta.2',
  '1.1.0-beta.3',
  '1.1.0-beta.4',
  '1.1.0-beta.5',
  '1.1.0-beta.6',
  '1.1.0-beta.7',
  '1.1.0-beta.8',
  '1.1.0-beta.9',
  '1.1.0-beta.10',
  '1.1.0-beta.11',
  '1.1.0-beta.12',
  '1.1.0-beta.13',
  '1.1.0-beta.14',
  '1.1.0-beta.15',
  '1.1.0-beta.16',
  '1.1.0-beta.17',
  '1.1.0-beta.18',
  '1.2.0-beta.1',
  '1.2.0-beta.2',
  '1.2.0-beta.3',
  '1.2.0-beta.4',
  '1.2.1-beta.4',
  '1.2.1-beta.5',
  '1.2.1-beta.7',
  '1.2.1-beta.8',
  '1.2.1-beta.9',
  '1.2.1-beta.10',
  enterprisesRegistryServingVersion,
] as const

export type EnterprisesRegistrySourceAdapter =
  'prisma-1.34-enterprises-registry-final'

export const selectEnterprisesRegistrySourceAdapter = (
  version: string,
): {
  readonly version: EnterprisesRegistrySourceVersion
  readonly adapter: EnterprisesRegistrySourceAdapter
  readonly sourceCommit: typeof enterprisesRegistryServingCommit
  readonly rootTree: typeof enterprisesRegistryServingRootTree
  readonly datamodelTree: typeof enterprisesRegistryServingDatamodelTree
} => {
  if (version === enterprisesRegistryServingVersion) {
    return {
      version,
      adapter: 'prisma-1.34-enterprises-registry-final',
      sourceCommit: enterprisesRegistryServingCommit,
      rootTree: enterprisesRegistryServingRootTree,
      datamodelTree: enterprisesRegistryServingDatamodelTree,
    }
  }
  if (
    (enterprisesRegistryKnownVersions as readonly string[]).includes(version)
  ) {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_SOURCE_VERSION_REQUIRES_REVIEW',
      'Known historical Enterprises Registry version has no reviewed apply adapter',
    )
  }
  throw new EnterprisesRegistryImportError(
    'ENTERPRISES_REGISTRY_SOURCE_VERSION_UNKNOWN',
    'Enterprises Registry source version is not present in the reviewed repository inventory',
  )
}
