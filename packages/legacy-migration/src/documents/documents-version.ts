import { DocumentsLegacyImportError } from './documents-error'

export const documentsLegacyVersions = [
  '0.0.1-beta.1',
  '0.0.1-beta.2',
  '0.0.1-beta.3',
  '0.0.1-beta.4',
  '0.0.1-beta.5',
  '0.0.1-beta.6',
  '0.0.1-beta.7',
  '0.0.1-beta.8',
  '0.0.1-beta.9',
  '0.0.2-beta.1',
  '0.0.2-beta.2',
  '0.0.2-beta.3',
  '0.0.2-beta.4',
  '0.0.2-beta.5',
  '0.0.2-beta.6',
  '0.0.2-beta.7',
  '0.0.3-beta.1',
  '0.0.4-beta.1',
  '0.0.4-beta.2',
  '0.0.4-beta.3',
  '0.0.5-beta.1',
  '0.0.5-beta.2',
  '0.0.5-beta.3',
  '0.0.6-beta.1',
  '0.0.7-beta.1',
  '0.0.8-beta.1',
  '0.0.8-beta.2',
  '0.0.9-beta.1',
  '0.0.10-beta.1',
  '0.0.10-beta.2',
  '0.0.11-beta.1',
  '0.0.11-beta.2',
  '0.0.11-beta.3',
  '0.0.11-beta.4',
  '0.0.11-beta.5',
  '0.0.11-beta.6',
  '0.0.11-beta.7',
  '0.0.11-beta.8',
  '0.0.11-beta.9',
  '0.0.11-beta.10',
  '0.0.11-beta.11',
  '0.0.11-beta.12',
  '0.0.11-beta.13',
  '0.0.11-beta.14',
  '0.0.11-beta.15',
  '0.0.11-beta.16',
  '0.0.11-beta.17',
  '0.0.11-beta.19',
  '0.0.11-beta.20',
  '0.0.11-beta.21',
  '0.0.11-beta.22',
  '0.1.1-beta.1',
  '0.1.1-beta.2',
  '0.1.1-beta.4',
  '0.1.1-beta.5',
  '0.1.1-beta.6',
  '0.1.1-beta.7',
  '0.1.1-beta.8',
  '0.1.1-beta.9',
  '0.1.1-beta.10',
  '0.1.1-beta.11',
  '0.1.1-beta.12',
  '0.1.1-beta.13',
  '0.1.1-beta.14',
  '0.1.1-beta.15',
  '0.1.1-beta.16',
  '0.1.1-beta.17',
  '0.1.1-beta.18',
  '0.1.1-beta.19',
  '0.1.1-beta.20',
  '0.1.1-beta.21',
  '0.1.1-beta.22',
  '0.1.1-beta.23',
  '0.1.1-beta.24',
  '0.1.1-beta.25',
  '0.1.1-beta.26',
  '0.1.1-beta.27',
  '0.1.1-beta.28',
  '0.1.1-beta.29',
  '0.1.1-beta.30',
  '0.1.1-beta.31',
  '0.1.1-beta.32',
  '0.1.1-beta.33',
] as const

export type DocumentsLegacyVersion = (typeof documentsLegacyVersions)[number]
export type SupportedDocumentsSourceVersion = '0.1.1-beta.26'

export const documentsServingRevision = {
  version: '0.1.1-beta.26',
  commit: '96aa4da1f9a791c68869b61ce13859ada9048852',
  rootTree: 'dcf74329ab0a99e4a2e4cc5ed00c2e48b5a0458b',
  databaseTree: 'a4c0b1e207026d94cde2ccded40060e8b45c04dd',
  applicationVersionId: 1208,
  applicationRegistrationId: 'abff072e-7f7d-4131-a01f-51629db64ae3',
  datamodelBlobs: {
    'archive.graphql': '65cb8b58a25cc476a5f9727631c510d0a4b5c528',
    'attachment.graphql': 'f45fed8fdcddf56406731c047d938a2249cee4c7',
    'category.graphql': '6f48a50d4aa303ac67729cd5b1ce65015527d7d3',
    'convocation.graphql': 'a24c4ef5e42ee2d014f8cba70fda8809a4ac2afa',
    'document.graphql': '2631fb5a10698b02dc9c60be82d0f083ce7ade6f',
    'file.graphql': 'bd808cb23ec7c36ad11751a241e5fdd6a0ba7e73',
    'keyword.graphql': 'd5cbf62cc24112ca14cdcf56017f6366b1f35bcf',
    'session.graphql': '7a594cd8a0b7504bf763002ba3ac669f0ee261c3',
    'status.graphql': '5d174e864f25fcdc0b50bf30d5b3aa7d011db752',
    'tag.graphql': 'cbc1886382db0c961e5218536b3114cf4002a65c',
    'type.graphql': 'db256511c3549278c19a4f4c1ad900a6691edd10',
  },
} as const

export type DocumentsVersionDisposition = {
  readonly version: DocumentsLegacyVersion
  readonly databaseTree: string
  readonly applySupported: boolean
  readonly reason: string
}

type VersionGroup = {
  readonly versions: readonly DocumentsLegacyVersion[]
  readonly tree: string
}

const versionGroups: readonly VersionGroup[] = [
  {
    versions: [
      '0.0.1-beta.1',
      '0.0.1-beta.2',
      '0.0.1-beta.3',
      '0.0.1-beta.4',
      '0.0.1-beta.5',
      '0.0.1-beta.6',
      '0.0.1-beta.7',
      '0.0.1-beta.8',
      '0.0.1-beta.9',
      '0.0.2-beta.1',
      '0.0.2-beta.2',
      '0.0.2-beta.3',
      '0.0.2-beta.4',
      '0.0.2-beta.5',
    ],
    tree: '2a33f62b18c518b66206f104e56115678d3a9593',
  },
  {
    versions: ['0.0.2-beta.6', '0.0.2-beta.7'],
    tree: '42b84a8088157786afda14679c7ae7cdb08c9470',
  },
  {
    versions: ['0.0.3-beta.1', '0.0.4-beta.1', '0.0.4-beta.2', '0.0.4-beta.3'],
    tree: '2f6280526cf2d54395b708f21f6cf03678e53b67',
  },
  {
    versions: ['0.0.5-beta.1', '0.0.5-beta.2', '0.0.5-beta.3'],
    tree: '96ae312d2f8ecb9d8799cafe2f7c1b7fe28b6992',
  },
  {
    versions: ['0.0.6-beta.1'],
    tree: '115a270731a60563bf4b46b838f447812a327df8',
  },
  {
    versions: ['0.0.7-beta.1'],
    tree: 'de32bf5a0fc3da75f9ff6724e3449e5c0a9339ae',
  },
  {
    versions: [
      '0.0.8-beta.1',
      '0.0.8-beta.2',
      '0.0.9-beta.1',
      '0.0.10-beta.1',
      '0.0.10-beta.2',
      '0.0.11-beta.1',
      '0.0.11-beta.2',
      '0.0.11-beta.3',
      '0.0.11-beta.4',
    ],
    tree: 'f540c2dc1172ef7917d1d33a78d78f3546fc37bd',
  },
  {
    versions: ['0.0.11-beta.5'],
    tree: 'efe62a59aca14c5d20167fd6dfb6cd066414ac04',
  },
  {
    versions: ['0.0.11-beta.6'],
    tree: 'a9de63b205f70143b387c7bfda2500b3455f2fda',
  },
  {
    versions: [
      '0.0.11-beta.7',
      '0.0.11-beta.8',
      '0.0.11-beta.9',
      '0.0.11-beta.10',
      '0.0.11-beta.11',
      '0.0.11-beta.12',
      '0.0.11-beta.13',
      '0.0.11-beta.14',
    ],
    tree: '75ef56f130c5a1a13fe45f387745327afa2849d3',
  },
  {
    versions: [
      '0.0.11-beta.15',
      '0.0.11-beta.16',
      '0.0.11-beta.17',
      '0.0.11-beta.19',
      '0.0.11-beta.20',
      '0.0.11-beta.21',
      '0.0.11-beta.22',
    ],
    tree: '06e8c4d1be9cd2935c27291d72227fedc7621a49',
  },
  {
    versions: [
      '0.1.1-beta.1',
      '0.1.1-beta.2',
      '0.1.1-beta.4',
      '0.1.1-beta.5',
      '0.1.1-beta.6',
    ],
    tree: '8bb6c89f212847e4abebe937ea114d1367da183c',
  },
  {
    versions: ['0.1.1-beta.7'],
    tree: 'eaa2d8c910e80071e09de766c3c6b9a2031757cd',
  },
  {
    versions: [
      '0.1.1-beta.8',
      '0.1.1-beta.9',
      '0.1.1-beta.10',
      '0.1.1-beta.11',
      '0.1.1-beta.12',
    ],
    tree: '527d69dc826a58ba9f093ecdebc6306cc8cd96f4',
  },
  {
    versions: ['0.1.1-beta.13'],
    tree: '65c4ffc235da648f68c1755d59acb3258b533770',
  },
  {
    versions: ['0.1.1-beta.14'],
    tree: 'b42c5a91c4e7781500d7ec8376a70419dbc9e181',
  },
  {
    versions: ['0.1.1-beta.15'],
    tree: '2113c33cb0f4bbdb7af567732ef00f1dd338c71c',
  },
  {
    versions: ['0.1.1-beta.16'],
    tree: 'd8282be734e81abd11b9b5d2d815adbb2f1d94b6',
  },
  {
    versions: [
      '0.1.1-beta.17',
      '0.1.1-beta.18',
      '0.1.1-beta.19',
      '0.1.1-beta.20',
      '0.1.1-beta.21',
    ],
    tree: '529bd0bdc050c2dd4f05e9507c166b655a8f918a',
  },
  {
    versions: ['0.1.1-beta.22'],
    tree: 'd768d0329b6fb2cd8cdfeb7de7da8ae38b31a5af',
  },
  {
    versions: ['0.1.1-beta.23', '0.1.1-beta.24'],
    tree: 'eade75d3e7d48c58b947bd882b73c75582d0fa04',
  },
  {
    versions: [
      '0.1.1-beta.25',
      '0.1.1-beta.26',
      '0.1.1-beta.27',
      '0.1.1-beta.28',
      '0.1.1-beta.29',
      '0.1.1-beta.30',
    ],
    tree: 'a4c0b1e207026d94cde2ccded40060e8b45c04dd',
  },
  {
    versions: ['0.1.1-beta.31', '0.1.1-beta.32'],
    tree: '7c22d0cdbefde0ead7cfb5a5561a37bd9c7a67a9',
  },
  {
    versions: ['0.1.1-beta.33'],
    tree: '08b214e75f4449b6e41dce18319a5f4ec24e7fa1',
  },
]

const versionToTree = new Map(
  versionGroups.flatMap(({ versions, tree }) =>
    versions.map((version) => [version, tree] as const),
  ),
)

const postProductionVersions = new Set<DocumentsLegacyVersion>([
  '0.1.1-beta.27',
  '0.1.1-beta.28',
  '0.1.1-beta.29',
  '0.1.1-beta.30',
  '0.1.1-beta.31',
  '0.1.1-beta.32',
  '0.1.1-beta.33',
])

export const documentsVersionDispositions = documentsLegacyVersions.map(
  (version): DocumentsVersionDisposition => ({
    version,
    databaseTree: versionToTree.get(version) ?? 'uncharacterized',
    applySupported: version === '0.1.1-beta.26',
    reason:
      version === '0.1.1-beta.26'
        ? 'All 75 authoritative current Core assignments select beta.26.'
        : postProductionVersions.has(version)
          ? 'This post-production tag is not selected by a current Core assignment.'
          : 'This repository tag is not an authoritative current assignment.',
  }),
)

export const selectDocumentsSourceAdapter = (
  version: string,
): SupportedDocumentsSourceVersion => {
  const disposition = documentsVersionDispositions.find(
    (candidate) => candidate.version === version,
  )
  if (!disposition) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_SOURCE_VERSION_UNKNOWN',
      'Documents source version is not a characterized repository tag',
    )
  }
  if (!disposition.applySupported || disposition.version !== '0.1.1-beta.26') {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_SOURCE_VERSION_REQUIRES_REVIEW',
      'Documents source version is characterized but not apply-supported',
    )
  }
  return disposition.version
}
