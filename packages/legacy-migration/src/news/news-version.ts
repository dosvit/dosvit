import { NewsImportError } from './news-error'

export const newsServingVersion = '2.1.1-beta.9' as const
export type NewsSourceVersion = typeof newsServingVersion

export const newsServingCommit =
  '1ffed47275c802a405782f058e47d52750d22ab9' as const
export const newsServingRootTree =
  'a67f643e26df8a46aa60b0eb0c8e45cd2c90fe8b' as const
export const newsServingDatamodelTree =
  '8059525d2f09cc8d528200459b61bdf3c2776a57' as const
export const newsServingManifestBlob =
  'a891b3381fa8b3050b77034016fad1165a259365' as const

export const newsServingDatamodelBlobs = {
  'article.graphql': '4077863728c3e473dba678a9d88cf2673891f9e8',
  'file.graphql': 'bd808cb23ec7c36ad11751a241e5fdd6a0ba7e73',
  'gallery.graphql': '0cb32510cf12af73f7eb8912217fdc4f36303777',
  'tag.graphql': 'a7754d729df42734fd05d83dc6aa0d0be5e06fef',
  'type.graphql': '23fba78cc0630dcaa87db6c1abc3b29312187159',
} as const

/** Every tag present in the authoritative nested News repository. */
export const newsKnownVersions = [
  '1.0.1-beta',
  '1.0.1-beta.2',
  '1.0.1-beta.5',
  '1.0.1-beta.6',
  '1.0.1-beta.7',
  '1.0.1-beta.8',
  '1.0.1-beta.9',
  '1.0.1-beta.10',
  '1.0.1-beta.11',
  '1.0.1-beta.12',
  '1.0.2-beta.1',
  '1.0.2-beta.2',
  '1.0.2-beta.3',
  '1.0.2-beta.4',
  '1.0.2-beta.5',
  '1.0.2-beta.6',
  '1.0.2-beta.7',
  '1.0.2-beta.8',
  '1.0.3-beta.1',
  '1.0.3-beta.2',
  '1.0.3-beta.4',
  '1.0.3-beta.5',
  '1.0.3-beta.6',
  '1.0.3-beta.7',
  '1.0.3-beta.8',
  '1.0.3-beta.9',
  '1.0.3-beta.10',
  '1.0.3-beta.11',
  '1.0.3-beta.12',
  '2.0.0-alpha.1',
  '2.0.0-alpha.2',
  '2.0.0-alpha.3',
  '2.0.0-alpha.4',
  '2.0.0-alpha.5',
  '2.0.0-alpha.6',
  '2.0.0-alpha.7',
  '2.0.0-alpha.8',
  '2.0.0-alpha.9',
  '2.0.0-alpha.10',
  '2.0.0-beta.1',
  '2.0.1-beta.1',
  '2.0.1-beta.2',
  '2.0.1-beta.3',
  '2.0.1-beta.4',
  '2.0.1-beta.5',
  '2.0.1-beta.6',
  '2.0.1-beta.7',
  '2.0.1-beta.8',
  '2.0.1-beta.9',
  '2.0.1-beta.10',
  '2.0.1-beta.11',
  '2.0.1-beta.12',
  '2.0.1-beta.13',
  '2.0.1-beta.14',
  '2.0.1-beta.15',
  '2.0.1-beta.16',
  '2.0.1-beta.17',
  '2.0.1-beta.18',
  '2.0.1-beta.19',
  '2.0.1-beta.20',
  '2.0.1-beta.21',
  '2.0.1-beta.22',
  '2.0.1-beta.23',
  '2.0.1-beta.24',
  '2.0.1-beta.25',
  '2.0.1-beta.26',
  '2.0.1-beta.27',
  '2.0.1-beta.28',
  '2.1.0-beta.1',
  '2.1.0-beta.2',
  '2.1.0-beta.3',
  '2.1.0-beta.4',
  '2.1.0-beta.5',
  '2.1.0-beta.6',
  '2.1.0-beta.7',
  '2.1.0-beta.8',
  '2.1.1-beta.2',
  '2.1.1-beta.3',
  '2.1.1-beta.4',
  '2.1.1-beta.5',
  '2.1.1-beta.6',
  '2.1.1-beta.7',
  '2.1.1-beta.8',
  newsServingVersion,
] as const

export const newsDatabaseTreeFamilies = [
  '98ef083cdf1080fa885152eac59d01792b8c42c9',
  '666803ee32abf935e3e7872d3e5f9e7f62266427',
  '695f1afd10a95ab53e34b144dc2cc9d63f876b29',
  'd21ede1c667049740af05fcbd89233ecd33508a5',
  '8abffdf96c5f9fc180534c4d99d3de9ab279c606',
  'c76a1ecdb92ed9d9f2b0c8e7dd3234833608532e',
  '2022f72d019d95450269642409bb330381096663',
  '200252312e65aa72b21f7c1e171225af26d7f6fa',
  'c049bab3751e71ee609260f862b811fcbc6d3075',
  'ca8bfbb9356a3d6a8b1b3938c9946c2f1d4ca7ea',
  '308ecfbd2d5285ca1a6cc3353a9f6545aa3c4a4a',
  '604b033f9f4c10e3e3fe197318008dc18f67c919',
  'ab7d9e7de3cc52fd21ee6dd74179ebcc67ab8e07',
  'ec187ae0f9f8b118c185fd1eb7db4e764532ee27',
  '2b4dd7909e0b9f6a50c01ccdc4cf9188219d51bc',
  'b4416f5844d74232ef8f6f7b58b1e84cca89220d',
  newsServingDatamodelTree,
] as const

export type NewsSourceAdapter = 'prisma-1.34-news-beta9'

export const selectNewsSourceAdapter = (
  version: string,
): {
  readonly version: NewsSourceVersion
  readonly adapter: NewsSourceAdapter
  readonly sourceCommit: typeof newsServingCommit
  readonly rootTree: typeof newsServingRootTree
  readonly datamodelTree: typeof newsServingDatamodelTree
} => {
  if (version === newsServingVersion) {
    return {
      version,
      adapter: 'prisma-1.34-news-beta9',
      sourceCommit: newsServingCommit,
      rootTree: newsServingRootTree,
      datamodelTree: newsServingDatamodelTree,
    }
  }
  if ((newsKnownVersions as readonly string[]).includes(version)) {
    throw new NewsImportError(
      'NEWS_SOURCE_VERSION_REQUIRES_REVIEW',
      'Known historical News version has no reviewed apply adapter',
    )
  }
  throw new NewsImportError(
    'NEWS_SOURCE_VERSION_UNKNOWN',
    'News source version is absent from the reviewed repository inventory',
  )
}
