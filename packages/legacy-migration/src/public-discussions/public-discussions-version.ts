import { PublicDiscussionsImportError } from './public-discussions-error'

export const publicDiscussionsServingVersion = '0.1.1-beta.15' as const
export type PublicDiscussionsSourceVersion =
  typeof publicDiscussionsServingVersion

export const publicDiscussionsServingCommit =
  'c20d73f0e0748c5141fd68f0d31d24897735b8a0'
export const publicDiscussionsServingRootTree =
  'fae61d58c05907ff13494c3b4e38f360fc3833e1'
export const publicDiscussionsServingDatamodelTree =
  'ce53e6858497581ed88c9e8f590a6ab0c8e8f5d6'
export const publicDiscussionsServingManifestBlob =
  'b33e5872f18177b68c4206041d8a843d1efdaef7'

export const publicDiscussionsServingDatamodelBlobs = {
  'about.graphql': '67363633a7ddd701a8d09d33286565d5179f9891',
  'act.graphql': 'f9248a447851d3083e84c654a5b59c54db5d0680',
  'category.graphql': '8b7da476ed87dbfef68c21c0b665334753006563',
  'comment.graphql': '6328c79ad7af5132630a191cc374620de42d6dc8',
  'consultation.graphql': '9a479ccee08893795cfa633d02851d2ca69e62fb',
  'geo.graphql': '114778c82d35d0040c1f8c920316327c4aa96135',
  'like.graphql': 'f4262b44f0afb2674889384c3eb538e5a35b13c2',
  'section.graphql': 'a5f23d707b1d9431344ffba73bdfd5eb0a93b5c1',
  'tag.graphql': '728be819d0439d0f6cf941961f07fb1531c27632',
  'type.graphql': 'e04d14509fdc31bf27d2aaf9bbb7d590db1b079c',
  'user.graphql': '890f90f29c9e2fc5a48ef97f0e801ef65bb68178',
} as const

const historicalVersions = new Set([
  ...Array.from({ length: 12 }, (_, index) => `0.0.1-beta.${index + 1}`),
  ...Array.from({ length: 50 }, (_, index) => `0.0.2-beta.${index + 1}`),
  ...Array.from({ length: 13 }, (_, index) => `0.0.3-beta.${index + 1}`),
  ...Array.from({ length: 10 }, (_, index) => `0.1.0-beta.${index + 1}`),
  ...Array.from({ length: 14 }, (_, index) => `0.1.1-beta.${index + 1}`),
])

export type PublicDiscussionsSourceAdapter = {
  readonly version: PublicDiscussionsSourceVersion
  readonly adapter: 'prisma-1-public-discussions-beta15'
}

export const selectPublicDiscussionsSourceAdapter = (
  version: string,
): PublicDiscussionsSourceAdapter => {
  if (version === publicDiscussionsServingVersion) {
    return {
      version: publicDiscussionsServingVersion,
      adapter: 'prisma-1-public-discussions-beta15',
    }
  }
  if (historicalVersions.has(version)) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_HISTORICAL_SOURCE_REJECTED',
      'Known historical Public Discussions versions are rollout lineage, not an accepted serving adapter',
    )
  }
  throw new PublicDiscussionsImportError(
    'PUBLIC_DISCUSSIONS_SOURCE_VERSION_UNKNOWN',
    'Public Discussions source version is absent from the reviewed tag inventory',
  )
}
