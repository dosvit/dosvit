import { BroadcastsImportError } from './broadcasts-error'

export const broadcastsLegacyVersions = [
  '0.0.1',
  '0.0.2',
  '0.0.3',
  '0.0.3-beta.1',
  '0.0.4-beta.1',
  '0.0.4-beta.2',
  '0.0.4-beta.3',
  '0.0.4-beta.4',
  '0.0.4-beta.5',
  '0.0.4-beta.6',
  '0.0.4-beta.7',
  '0.0.4-beta.8',
  '0.0.4-beta.9',
  '0.0.4-beta.10',
  '0.0.4-beta.11',
  '0.0.4-beta.12',
  '0.0.4-beta.13',
] as const

export type BroadcastsLegacyVersion = (typeof broadcastsLegacyVersions)[number]
export type SupportedBroadcastsSourceVersion = '0.0.4-beta.12' | '0.0.4-beta.13'

export const broadcastsReleaseCommits = {
  '0.0.1': '5713a2da69a19057f3bee2d247e5a0ce5d213842',
  '0.0.2': 'a1d99030dfe79d53e7a9941a20750a6de78cbba9',
  '0.0.3': '6b8568418d1eac96f6a73dc645909daf983e8509',
  '0.0.3-beta.1': '7558451c2e091e1e864db8d11a8058dc1e220674',
  '0.0.4-beta.1': 'c13ee04b24365420a044d1d3baeca3b36cdeb44d',
  '0.0.4-beta.2': 'cce479c019f45db6ea82dc612ca761766496f73a',
  '0.0.4-beta.3': '398530d4ea976767729013f11b036f2bec4fa734',
  '0.0.4-beta.4': '7aaa6bc579c4a5ba0c58a5c79ce6bd256783f70c',
  '0.0.4-beta.5': '7d983a6708338bba87f081a972ad217a9054809d',
  '0.0.4-beta.6': 'b7006c167fd5d26814dcd073d6cdf0ea9aea42a2',
  '0.0.4-beta.7': '7de7fb19c85df5821fd1162c0356cc6661052ae6',
  '0.0.4-beta.8': '09d328c91ec402d094af8e0b4ea26cff99704eb2',
  '0.0.4-beta.9': '70715ae51df7a786345ad6b839703d964681a99d',
  '0.0.4-beta.10': '68f89ebf62846eaae83facfd9708d1ebb871f199',
  '0.0.4-beta.11': 'c06b620ec5c8aa24cf093ee366358b22507803d7',
  '0.0.4-beta.12': '9712c0f826cfdec78cc0271be2300f8a817579ca',
  '0.0.4-beta.13': 'b6301d8bdad1e2fdbfa7c82134a626c595cae5f9',
} as const satisfies Readonly<Record<BroadcastsLegacyVersion, string>>

export const broadcastsReleaseRootTrees = {
  '0.0.1': 'e22e757c5b94340032225f0080b8c076e894241c',
  '0.0.2': '033e38afc8676a53534517c400ee7d5cc6e8e55d',
  '0.0.3': 'aa72e5615f18577250a578738905d9e37a6eefeb',
  '0.0.3-beta.1': '06c6d807202ae57f64d165eaa03ab23b4f7b0f2b',
  '0.0.4-beta.1': 'a910b04ca009f2c3931897c9a5bd08df05f32de7',
  '0.0.4-beta.2': 'ddd7f99d2751eccd070bf3ea1dee52a6a7c40c00',
  '0.0.4-beta.3': '4cc1acacbde52b227b6d8fda944429ce0442013c',
  '0.0.4-beta.4': 'e1643dd9284c7277df0f132442f102fa238b4c55',
  '0.0.4-beta.5': '75a63632dfc3762b0915a3c509fa7f5ad7c59ed3',
  '0.0.4-beta.6': '700b524c5c79ddc19ddfaa3495a1bc330cb807a7',
  '0.0.4-beta.7': '08e404ae39f90237b9d6f35b3720311a8d9b3204',
  '0.0.4-beta.8': 'c1597852bf36618de3a0ed8d3c14d826b44ed10d',
  '0.0.4-beta.9': '97c2b5060669d6a7f20f24d0475144ce02595294',
  '0.0.4-beta.10': '7680887943f2384b483bac9ab1000e5afc8d45f5',
  '0.0.4-beta.11': '19039a5ff45faacbd5d89e4d2d6fe012ddbc60a6',
  '0.0.4-beta.12': '50021a374e03e4007660c3c90b9e4227d883f7e3',
  '0.0.4-beta.13': 'df07876a3c72cd986d39a21b41348e7697365292',
} as const satisfies Readonly<Record<BroadcastsLegacyVersion, string>>

const materialFamily = (
  version: BroadcastsLegacyVersion,
): 'pre-file-cover' | 'serving-physical-family' | 'unsupported-file-family' => {
  if (version === '0.0.4-beta.12' || version === '0.0.4-beta.13') {
    return 'serving-physical-family'
  }
  const fileCoverVersions: readonly BroadcastsLegacyVersion[] = [
    '0.0.4-beta.4',
    '0.0.4-beta.5',
    '0.0.4-beta.6',
    '0.0.4-beta.7',
    '0.0.4-beta.8',
    '0.0.4-beta.9',
    '0.0.4-beta.10',
    '0.0.4-beta.11',
  ]
  return fileCoverVersions.includes(version)
    ? 'unsupported-file-family'
    : 'pre-file-cover'
}

export const broadcastsVersionDispositions = broadcastsLegacyVersions.map(
  (version) => ({
    version,
    sourceCommit: broadcastsReleaseCommits[version],
    sourceRootTree: broadcastsReleaseRootTrees[version],
    physicalFamily: materialFamily(version),
    applySupported: version === '0.0.4-beta.12' || version === '0.0.4-beta.13',
  }),
)

export type BroadcastsSourceAdapter = {
  readonly version: SupportedBroadcastsSourceVersion
  readonly sourceCommit: string
  readonly sourceRootTree: string
  readonly applicationVersionId: 1125 | 1163
  readonly applicationRegistrationId:
    | 'd31e0006-b236-4d39-8a3d-a6b90cfa0db6'
    | '2e0927dd-8264-4e3e-8c70-8fb710a54eef'
  readonly legacyVideoAuditAvailable: boolean
}

export const selectBroadcastsSourceAdapter = (
  version: string,
): BroadcastsSourceAdapter => {
  if (version === '0.0.4-beta.12') {
    return {
      version,
      sourceCommit: broadcastsReleaseCommits[version],
      sourceRootTree: broadcastsReleaseRootTrees[version],
      applicationVersionId: 1125,
      applicationRegistrationId: 'd31e0006-b236-4d39-8a3d-a6b90cfa0db6',
      legacyVideoAuditAvailable: false,
    }
  }
  if (version === '0.0.4-beta.13') {
    return {
      version,
      sourceCommit: broadcastsReleaseCommits[version],
      sourceRootTree: broadcastsReleaseRootTrees[version],
      applicationVersionId: 1163,
      applicationRegistrationId: '2e0927dd-8264-4e3e-8c70-8fb710a54eef',
      legacyVideoAuditAvailable: true,
    }
  }
  if (broadcastsLegacyVersions.includes(version as BroadcastsLegacyVersion)) {
    throw new BroadcastsImportError(
      'BROADCASTS_SOURCE_VERSION_REQUIRES_REVIEW',
      `Broadcasts ${version} is known but outside the authoritative serving physical family`,
    )
  }
  throw new BroadcastsImportError(
    'BROADCASTS_SOURCE_VERSION_UNKNOWN',
    'Broadcasts source version is not a reviewed legacy tag',
  )
}
