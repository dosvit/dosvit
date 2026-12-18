import { LandingImportError } from './landing-error'

export const landingServingVersions = ['0.3.3-beta.7', '0.3.3-beta.8'] as const
export type LandingSourceVersion = (typeof landingServingVersions)[number]

export const landingKnownVersions = [
  '0.0.1-beta.1',
  '0.0.1-beta.2',
  '0.0.1-beta.3',
  '0.0.1-beta.4',
  '0.0.1-beta.5',
  '0.0.1-beta.6',
  '0.0.1-beta.7',
  '0.0.1-beta.8',
  '0.0.1-beta.9',
  '0.0.1-beta.10',
  '0.0.1-beta.11',
  '0.0.1-beta.12',
  '0.1.0-beta.1',
  '0.1.0-beta.2',
  '0.1.0-beta.3',
  '0.1.0-beta.4',
  '0.2.0-beta.1',
  '0.2.0-beta.2',
  '0.2.0-beta.3',
  '0.2.0-beta.4',
  '0.2.0-beta.5',
  '0.2.1-beta.1',
  '0.3.0-beta.1',
  '0.3.0-beta.2',
  '0.3.0-beta.3',
  '0.3.0-beta.4',
  '0.3.0-beta.5',
  '0.3.0-beta.6',
  '0.3.0-beta.7',
  '0.3.0-beta.8',
  '0.3.1-beta.1',
  '0.3.2-beta.2',
  '0.3.2-beta.3',
  '0.3.2-beta.4',
  '0.3.2-beta.5',
  '0.3.2-beta.6',
  '0.3.2-beta.7',
  '0.3.2-beta.8',
  '0.3.2-beta.9',
  '0.3.2-beta.10',
  '0.3.2-beta.11',
  '0.3.2-beta.12',
  '0.3.2-beta.13',
  '0.3.2-beta.14',
  '0.3.2-beta.15',
  '0.3.2-beta.16',
  '0.3.2-beta.17',
  '0.3.2-beta.18',
  '0.3.2-beta.19',
  '0.3.2-beta.20',
  '0.3.2-beta.21',
  '0.3.3-beta.1',
  '0.3.3-beta.2',
  '0.3.3-beta.3',
  '0.3.3-beta.4',
  '0.3.3-beta.5',
  '0.3.3-beta.6',
  ...landingServingVersions,
] as const

export const landingReleaseIdentity = {
  '0.3.3-beta.7': {
    applicationVersionId: 1_067,
    commit: '485cd54fb7023ae049f8ca6e5282a91e29224d42',
    rootTree: 'f5c3134b80886be2f6d85772badbb967a30032e0',
    appTree: '2267b656b78e8bebf8a06d485f114d1683fa9a79',
    manifestBlob: '50e4617d95799acaaf1dd4f48c803dd0b97b2bf7',
    detailedFileAuditAvailable: false,
  },
  '0.3.3-beta.8': {
    applicationVersionId: 1_169,
    commit: '1d19c848544dfd9b30698d2bba4a25aeab99399d',
    rootTree: 'feb9fc49b6759efd1b906514f8ef1d80330c4eca',
    appTree: '22f489bdc5478f2dba8f6e581cb23a952900996b',
    manifestBlob: 'e5172e7fb906299dd31e8cc1fe2d7c99cbdc05f0',
    detailedFileAuditAvailable: true,
  },
} as const

export const landingDatamodelTree =
  '5ab0b2a22831c3184961cfba06d7c5940da3f34f' as const
export const landingDatamodelBlobs = {
  'attachment.graphql': 'a4c1c62d3a3eef3341206d6c3cee57460bbb0482',
  'file.graphql': 'bd808cb23ec7c36ad11751a241e5fdd6a0ba7e73',
  'gallery.graphql': '9e5b6700e0065e0ea478067b1cda414351139e1e',
  'informer.graphql': '6a0decfde2f990764f22bacf20b4049e410bf086',
  'link.graphql': '61800d09c8e8d6fc9d388e9c33f7c249ccf826f5',
  'partner.graphql': '6209633557960545a536a9b3fd05aed79c4a1495',
  'settings.graphql': '16e4ace678f3654248307198a9de18c0ef168de6',
  'tile.graphql': '280280d4206a9cfe483eb78aeb0facaade63a53b',
  'widget.graphql': 'ad00a31cd3fbb4010d0ed15da2a0b5ffb430c4ca',
} as const

export type LandingSourceAdapter = {
  readonly version: LandingSourceVersion
  readonly applicationVersionId: number
  readonly sourceCommit: string
  readonly sourceRootTree: string
  readonly appTree: string
  readonly manifestBlob: string
  readonly detailedFileAuditAvailable: boolean
  readonly physicalFamily: 'prisma-1.34-landing-final'
}

export const selectLandingSourceAdapter = (
  version: string,
): LandingSourceAdapter => {
  if ((landingServingVersions as readonly string[]).includes(version)) {
    const supported = version as LandingSourceVersion
    const identity = landingReleaseIdentity[supported]
    return {
      version: supported,
      applicationVersionId: identity.applicationVersionId,
      sourceCommit: identity.commit,
      sourceRootTree: identity.rootTree,
      appTree: identity.appTree,
      manifestBlob: identity.manifestBlob,
      detailedFileAuditAvailable: identity.detailedFileAuditAvailable,
      physicalFamily: 'prisma-1.34-landing-final',
    }
  }
  if ((landingKnownVersions as readonly string[]).includes(version)) {
    throw new LandingImportError(
      'LANDING_SOURCE_VERSION_REQUIRES_REVIEW',
      'Known historical Landing version has no reviewed final-schema adapter',
    )
  }
  throw new LandingImportError(
    'LANDING_SOURCE_VERSION_UNKNOWN',
    'Landing source version is absent from the reviewed repository inventory',
  )
}
