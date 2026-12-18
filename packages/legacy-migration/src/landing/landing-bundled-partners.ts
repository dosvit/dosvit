import type { LandingImageMediaType } from './landing-source-schema'

export type LandingBundledPartner = {
  readonly key: 'global-communities' | 'usaid-ukraine' | 'socialboost'
  readonly label: string
  readonly url: string
  readonly originalName: string
  readonly source: {
    readonly storageArea: 'legacy-web-front-bundle'
    readonly objectKey: string
    readonly byteSize: number
    readonly sha256: string
    readonly detectedMediaType: LandingImageMediaType
    readonly decodedWidth: number
    readonly decodedHeight: number
  }
}

/** Exact order and bytes rendered unconditionally by the serving React shell. */
export const landingBundledPartners = [
  {
    key: 'global-communities',
    label: 'Global Communities',
    url: 'https://www.globalcommunities.org/',
    originalName: 'gc-logo.png',
    source: {
      storageArea: 'legacy-web-front-bundle',
      objectKey:
        'components/src/applications/Main/components/Partners/partners-logos/gc-logo.png',
      byteSize: 12_579,
      sha256:
        '45b51b64b57fa6c6e44470b4c7fbadb9c8954fdfd7a5106d2ce4cdcf419a3bc0',
      detectedMediaType: 'image/png',
      decodedWidth: 400,
      decodedHeight: 100,
    },
  },
  {
    key: 'usaid-ukraine',
    label: 'Агентство США з міжнародного розвитку (USAID)',
    url: 'https://www.usaid.gov/uk/ukraine',
    originalName: 'usaid-logo.png',
    source: {
      storageArea: 'legacy-web-front-bundle',
      objectKey:
        'components/src/applications/Main/components/Partners/partners-logos/usaid-logo.png',
      byteSize: 11_523,
      sha256:
        '6f3bd84305c619b865879e705108da5acef1934617959a90142575e17730d991',
      detectedMediaType: 'image/png',
      decodedWidth: 400,
      decodedHeight: 90,
    },
  },
  {
    key: 'socialboost',
    label: 'SocialBoost',
    url: 'http://socialboost.com.ua/',
    originalName: 'socialboost-logo.png',
    source: {
      storageArea: 'legacy-web-front-bundle',
      objectKey:
        'components/src/applications/Main/components/Partners/partners-logos/socialboost-logo.png',
      byteSize: 7_437,
      sha256:
        '93f855496dfbe3b0eec5a2bffb8476bd3f578cbf37baef756db9ba6002d05dbc',
      detectedMediaType: 'image/png',
      decodedWidth: 400,
      decodedHeight: 120,
    },
  },
] as const satisfies readonly LandingBundledPartner[]
