export const photonVerificationTarget = {
  provider: 'photon',
  providerVersion: '1.2.1',
  datasetId: 'ukraine-release-261213',
  datasetScope: 'UA',
} as const

type VerificationClass = 'required' | 'diagnostic'

type ExpectedPhotonMatch = {
  readonly locality?: string
  readonly street?: string
  readonly houseNumber?: string
  readonly region?: string
}

type VerificationCaseBase = {
  readonly id: string
  readonly verificationClass: VerificationClass
  readonly municipality: string
  readonly region: string
  readonly scenario:
    | 'locality'
    | 'urban-building'
    | 'village'
    | 'renamed-street-current'
    | 'renamed-street-legacy'
    | 'reverse'
    | 'no-result'
  readonly maximumAcceptableRank: number
  readonly expected: ExpectedPhotonMatch
}

export type PhotonForwardVerificationCase = VerificationCaseBase & {
  readonly operation: 'forward'
  readonly query: string
  readonly limit: number
  readonly bias: {
    readonly latitude: number
    readonly longitude: number
  }
}

export type PhotonReverseVerificationCase = VerificationCaseBase & {
  readonly operation: 'reverse'
  readonly latitude: number
  readonly longitude: number
}

export type PhotonVerificationCase =
  | PhotonForwardVerificationCase
  | PhotonReverseVerificationCase

/**
 * Privacy-safe public-place fixtures for the pinned local Photon image and
 * dated Ukraine extract. Required cases intentionally assert stable address
 * tokens and a bounded rank, never an OSM identifier or exact display label.
 */
export const photonVerificationCorpus = [
  {
    id: 'kyiv-locality',
    verificationClass: 'required',
    municipality: 'Київ',
    region: 'місто Київ',
    scenario: 'locality',
    operation: 'forward',
    query: 'Київ',
    limit: 3,
    bias: { latitude: 50.4501, longitude: 30.5234 },
    maximumAcceptableRank: 1,
    expected: { locality: 'Київ' },
  },
  {
    id: 'lviv-rynok-building',
    verificationClass: 'required',
    municipality: 'Львів',
    region: 'Львівська область',
    scenario: 'urban-building',
    operation: 'forward',
    query: 'площа Ринок 1 Львів',
    limit: 5,
    bias: { latitude: 49.8419, longitude: 24.0315 },
    maximumAcceptableRank: 1,
    expected: {
      locality: 'Львів',
      street: 'площа Ринок',
      houseNumber: '1',
      region: 'Львівська область',
    },
  },
  {
    id: 'odesa-derybasivska-building',
    verificationClass: 'required',
    municipality: 'Одеса',
    region: 'Одеська область',
    scenario: 'urban-building',
    operation: 'forward',
    query: 'Дерибасівська 1 Одеса',
    limit: 5,
    bias: { latitude: 46.4825, longitude: 30.7233 },
    maximumAcceptableRank: 1,
    expected: {
      locality: 'Одеса',
      street: 'Дерибасівська',
      houseNumber: '1',
      region: 'Одеська область',
    },
  },
  {
    id: 'kryvorivnia-village',
    verificationClass: 'required',
    municipality: 'Криворівня',
    region: 'Івано-Франківська область',
    scenario: 'village',
    operation: 'forward',
    query: 'Криворівня Івано-Франківська область',
    limit: 5,
    bias: { latitude: 48.1778, longitude: 24.8897 },
    maximumAcceptableRank: 1,
    expected: {
      locality: 'Криворівня',
      region: 'Івано-Франківська область',
    },
  },
  {
    id: 'kharkiv-hryhoriia-skovorody-building',
    verificationClass: 'required',
    municipality: 'Харків',
    region: 'Харківська область',
    scenario: 'renamed-street-current',
    operation: 'forward',
    query: 'вулиця Григорія Сковороди 1 Харків',
    limit: 5,
    bias: { latitude: 49.9935, longitude: 36.2304 },
    maximumAcceptableRank: 4,
    expected: {
      locality: 'Харків',
      street: 'Григорія Сковороди',
      houseNumber: '1',
      region: 'Харківська область',
    },
  },
  {
    id: 'lviv-center-reverse',
    verificationClass: 'required',
    municipality: 'Львів',
    region: 'Львівська область',
    scenario: 'reverse',
    operation: 'reverse',
    latitude: 49.8419,
    longitude: 24.0315,
    maximumAcceptableRank: 1,
    expected: {
      locality: 'Львів',
      region: 'Львівська область',
    },
  },
  {
    id: 'kharkiv-pushkinska-legacy-alias',
    verificationClass: 'diagnostic',
    municipality: 'Харків',
    region: 'Харківська область',
    scenario: 'renamed-street-legacy',
    operation: 'forward',
    query: 'Пушкінська 1 Харків',
    limit: 5,
    bias: { latitude: 49.9935, longitude: 36.2304 },
    maximumAcceptableRank: 5,
    expected: {
      locality: 'Харків',
      street: 'Григорія Сковороди',
      houseNumber: '1',
      region: 'Харківська область',
    },
  },
  {
    id: 'synthetic-no-result',
    verificationClass: 'diagnostic',
    municipality: 'Вигадана громада',
    region: 'не застосовується',
    scenario: 'no-result',
    operation: 'forward',
    query: 'Неіснуюча Вулиця Вигаданої Громади 999999',
    limit: 5,
    bias: { latitude: 49.84, longitude: 24.03 },
    maximumAcceptableRank: 5,
    expected: { locality: 'Вигадана Громада' },
  },
] as const satisfies readonly PhotonVerificationCase[]

type PhotonProperties = Readonly<Record<string, unknown>>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const normalize = (value: string): string =>
  value.normalize('NFKC').toLocaleLowerCase('uk-UA').replaceAll('ё', 'е').trim()

const includes = (value: unknown, expected: string): boolean =>
  typeof value === 'string' && normalize(value).includes(normalize(expected))

const equals = (value: unknown, expected: string): boolean =>
  typeof value === 'string' && normalize(value) === normalize(expected)

const matchesExpectation = (
  properties: PhotonProperties,
  expected: ExpectedPhotonMatch,
): boolean => {
  const expectedLocality = expected.locality
  if (
    expectedLocality &&
    !['city', 'locality', 'name'].some((field) =>
      includes(properties[field], expectedLocality),
    )
  ) {
    return false
  }
  if (expected.street && !includes(properties.street, expected.street)) {
    return false
  }
  if (
    expected.houseNumber &&
    !equals(properties.housenumber, expected.houseNumber)
  ) {
    return false
  }
  if (expected.region && !includes(properties.state, expected.region)) {
    return false
  }
  return true
}

const readFeatureProperties = (
  payload: unknown,
  operation: string,
): readonly PhotonProperties[] => {
  if (!isRecord(payload) || payload.type !== 'FeatureCollection') {
    throw new Error(`Photon ${operation} did not return a FeatureCollection.`)
  }
  if (!Array.isArray(payload.features)) {
    throw new Error(`Photon ${operation} did not return a features array.`)
  }

  return payload.features.map((feature, index) => {
    if (!isRecord(feature) || !isRecord(feature.properties)) {
      throw new Error(
        `Photon ${operation} returned malformed feature ${index + 1}.`,
      )
    }
    if (
      feature.properties.countrycode !== photonVerificationTarget.datasetScope
    ) {
      throw new Error(
        `Photon ${operation} escaped the Ukraine-only dataset boundary at feature ${index + 1}: ${String(feature.properties.countrycode)}.`,
      )
    }
    return feature.properties
  })
}

export type PhotonCaseEvaluation = {
  readonly featureCount: number
  readonly acceptableMatchRank: number | null
}

export const evaluatePhotonVerificationCase = (
  payload: unknown,
  verificationCase: PhotonVerificationCase,
): PhotonCaseEvaluation => {
  const properties = readFeatureProperties(payload, verificationCase.id)
  const matchIndex = properties
    .slice(0, verificationCase.maximumAcceptableRank)
    .findIndex((candidate) =>
      matchesExpectation(candidate, verificationCase.expected),
    )

  return {
    featureCount: properties.length,
    acceptableMatchRank: matchIndex === -1 ? null : matchIndex + 1,
  }
}

export const buildPhotonVerificationPath = (
  verificationCase: PhotonVerificationCase,
): string => {
  const parameters = new URLSearchParams({ lang: 'uk' })
  if (verificationCase.operation === 'forward') {
    parameters.set('q', verificationCase.query)
    parameters.set('limit', String(verificationCase.limit))
    parameters.set('lat', String(verificationCase.bias.latitude))
    parameters.set('lon', String(verificationCase.bias.longitude))
    return `/api?${parameters.toString()}`
  }

  parameters.set('lat', String(verificationCase.latitude))
  parameters.set('lon', String(verificationCase.longitude))
  parameters.set('limit', '1')
  return `/reverse?${parameters.toString()}`
}
