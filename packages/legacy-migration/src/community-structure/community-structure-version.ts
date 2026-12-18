import { CommunityStructureImportError } from './community-structure-error'

export const communityStructureLegacyVersions = [
  '0.1',
  '0.2.0',
  '0.3.1',
  '0.3.2',
  '0.3.5',
  '0.3.6',
  '0.3.7',
  '0.3.8',
  '0.3.9',
  '0.3.11',
  '0.3.12',
  '0.4.0',
  '0.4.1',
  '0.4.2',
  '0.4.3',
  '0.4.4',
  '0.4.5',
  '0.4.6',
  '0.4.7',
  '0.4.8',
  '0.4.9',
  '0.4.10',
  '0.4.11',
  '0.4.12-beta.1',
  '0.4.12-beta.2',
  '0.4.12-beta.3',
  '0.4.12-beta.4',
  '0.5.0-beta.1',
  '0.5.0-beta.2',
  '0.5.0-beta.3',
  '0.5.0-beta.4',
  '0.5.1-beta.1',
  '0.5.1-beta.2',
  '0.5.1-beta.3',
  '0.5.1-beta.4',
  '0.5.1-beta.5',
  '0.5.1-beta.6',
  '0.5.1-beta.7',
  '0.6.0-beta.1',
  '0.6.0-beta.2',
  '0.6.0-beta.3',
  '0.7.0-beta.1',
  '0.7.0-beta.2',
  '0.7.0-beta.3',
  '0.7.0-beta.4',
  '0.7.0-beta.5',
  '0.7.0-beta.6',
  '0.7.0-beta.7',
  '0.7.1-beta.1',
  '0.7.1-beta.2',
  '0.7.1-beta.3',
  '0.7.1-beta.4',
  '0.7.1-beta.5',
  '0.7.1-beta.6',
  '0.7.1-beta.7',
  '0.7.2-beta.1',
  '0.7.2-beta.2',
  '0.7.2-beta.3',
  '0.7.3-beta.1',
  '0.7.4-beta.1',
  '0.7.5-beta.1',
  '0.7.5-beta.2',
  '0.7.5-beta.3',
  '0.7.5-beta.4',
  '0.7.6-beta.1',
  '0.7.6-beta.2',
  '0.7.6-beta.3',
  '0.7.6-beta.4',
  '0.7.6-beta.5',
  '0.7.6-beta.6',
  '0.7.6-beta.7',
  '0.7.6-beta.8',
  '0.7.6-beta.9',
  '0.7.6-beta.10',
  '0.7.6-beta.11',
  '0.7.6-beta.12',
  '0.7.6-beta.13',
  '0.7.6-beta.14',
  '0.7.6-beta.15',
  '0.8.1-beta.2',
  '0.8.1-beta.3',
  '0.8.1-beta.4',
  '0.8.2-beta.1',
  '0.8.2-beta.2',
  '0.8.2-beta.3',
  '0.8.2-beta.4',
  '0.8.2-beta.5',
  '0.8.2-beta.6',
  '0.8.2-beta.7',
  '0.8.2-beta.8',
  '0.8.2-beta.9',
  '0.8.2-beta.10',
  '0.8.2-beta.11',
  '0.8.2-beta.12',
  '0.8.2-beta.13',
  '0.8.2-beta.14',
  '0.8.2-beta.15',
  '0.8.2-beta.16',
  '0.8.2-beta.17',
  '0.8.2-beta.18',
  '0.8.2-beta.19',
  '0.8.2-beta.20',
  '0.8.2-beta.21',
  '0.8.2-beta.22',
  '0.8.2-beta.23',
  '0.8.2-beta.24',
  '0.8.2-beta.25',
  '0.8.2-beta.26',
  '0.8.2-beta.27',
  '0.8.2-beta.28',
] as const

export type CommunityStructureLegacyVersion =
  (typeof communityStructureLegacyVersions)[number]

export type SupportedCommunityStructureSourceVersion =
  | '0.8.2-beta.15'
  | '0.8.2-beta.16'
  | '0.8.2-beta.17'
  | '0.8.2-beta.20'
  | '0.8.2-beta.21'

export type CommunityStructureSchemaFamily =
  | 'serving-beta15'
  | 'serving-beta17'
  | 'serving-beta20'
  | 'serving-beta21'

export type CommunityStructureSourceAdapter = {
  readonly version: SupportedCommunityStructureSourceVersion
  readonly commit: string
  readonly rootTree: string
  readonly datamodelTree: string
  readonly schemaFamily: CommunityStructureSchemaFamily
  readonly applicationVersionId: 1153 | 1165 | 1202 | 1214 | 1215
  readonly applicationRegistrationId:
    | '9eeef9a6-6e8e-4d9a-9b8f-f5ceb1086f42'
    | 'd029b23e-63b4-4c86-9cda-79a715c0a3aa'
    | '63e36e17-a7a0-4a7a-8cb6-b29174abf8ac'
    | '69cfc13e-d66b-4d82-997a-6f7f326e9665'
    | '1eea7d7d-1e64-4a03-bee5-41f7663f6af2'
}

const supportedAdapters = {
  '0.8.2-beta.15': {
    version: '0.8.2-beta.15',
    commit: 'f9d75a28a7d7f61f7cf742d632579df22cb43186',
    rootTree: 'b390835864da966478c08220e8e90b6dfe833c35',
    datamodelTree: '91413df786c5c2aa44fb059c12352246305f4046',
    schemaFamily: 'serving-beta15',
    applicationVersionId: 1153,
    applicationRegistrationId: '9eeef9a6-6e8e-4d9a-9b8f-f5ceb1086f42',
  },
  '0.8.2-beta.16': {
    version: '0.8.2-beta.16',
    commit: 'a5b2d5641da266dc03652b80eb6f75cc0f25f698',
    rootTree: 'ec390bd823780fe9e683f6012ddada0de39885cd',
    datamodelTree: '91413df786c5c2aa44fb059c12352246305f4046',
    schemaFamily: 'serving-beta15',
    applicationVersionId: 1165,
    applicationRegistrationId: 'd029b23e-63b4-4c86-9cda-79a715c0a3aa',
  },
  '0.8.2-beta.17': {
    version: '0.8.2-beta.17',
    commit: 'df2aaa4d483e72554fe34bad66d6910f3e5511ca',
    rootTree: '4c9c0e764d97259f7ae6663dc613fb4ece0090e1',
    datamodelTree: '4dd7c141bd892d1df2566766f7d6d196f655979d',
    schemaFamily: 'serving-beta17',
    applicationVersionId: 1202,
    applicationRegistrationId: '63e36e17-a7a0-4a7a-8cb6-b29174abf8ac',
  },
  '0.8.2-beta.20': {
    version: '0.8.2-beta.20',
    commit: 'a3d25d26696c6be52c47b8254ae760ca78619b51',
    rootTree: '6e164d89e1fbf38d48992413bd88e67030877cce',
    datamodelTree: 'b8d830c77774188a315c8e49cd4f33fbd077059a',
    schemaFamily: 'serving-beta20',
    applicationVersionId: 1214,
    applicationRegistrationId: '69cfc13e-d66b-4d82-997a-6f7f326e9665',
  },
  '0.8.2-beta.21': {
    version: '0.8.2-beta.21',
    commit: '860cf34f87b0be991b592f14dba18cca45859e39',
    rootTree: 'ccb5921b53efcd4b138a2fd2d2208dbba9c28d93',
    datamodelTree: 'e1be4c56e677cb417e445e662680c83131324df9',
    schemaFamily: 'serving-beta21',
    applicationVersionId: 1215,
    applicationRegistrationId: '1eea7d7d-1e64-4a03-bee5-41f7663f6af2',
  },
} as const satisfies Readonly<
  Record<
    SupportedCommunityStructureSourceVersion,
    CommunityStructureSourceAdapter
  >
>

const knownVersions = new Set<string>(communityStructureLegacyVersions)

export const communityStructureVersionDispositions =
  communityStructureLegacyVersions.map((version) => ({
    version,
    applySupported: version in supportedAdapters,
    disposition:
      version in supportedAdapters
        ? 'strict-serving-family'
        : 'known-history-requires-reviewed-adapter',
  }))

export const selectCommunityStructureSourceAdapter = (
  version: string,
): CommunityStructureSourceAdapter => {
  const adapter = supportedAdapters[
    version as SupportedCommunityStructureSourceVersion
  ] as CommunityStructureSourceAdapter | undefined
  if (adapter) return adapter
  if (knownVersions.has(version)) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_SOURCE_VERSION_REQUIRES_REVIEW',
      'Known Community Structure version has no approved serving-family adapter',
    )
  }
  throw new CommunityStructureImportError(
    'COMMUNITY_STRUCTURE_SOURCE_VERSION_UNKNOWN',
    'Community Structure source version is unknown',
  )
}

export const communityStructureReleaseCommits = Object.fromEntries(
  Object.values(supportedAdapters).map(({ version, commit }) => [
    version,
    commit,
  ]),
) as Readonly<Record<SupportedCommunityStructureSourceVersion, string>>

export const communityStructureReleaseRootTrees = Object.fromEntries(
  Object.values(supportedAdapters).map(({ version, rootTree }) => [
    version,
    rootTree,
  ]),
) as Readonly<Record<SupportedCommunityStructureSourceVersion, string>>

export const communityStructureDatamodelTrees = Object.fromEntries(
  Object.values(supportedAdapters).map(({ version, datamodelTree }) => [
    version,
    datamodelTree,
  ]),
) as Readonly<Record<SupportedCommunityStructureSourceVersion, string>>
