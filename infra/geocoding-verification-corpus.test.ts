import { describe, expect, it } from 'vitest'

import {
  buildPhotonVerificationPath,
  evaluatePhotonVerificationCase,
  type PhotonVerificationCase,
  photonVerificationCorpus,
  photonVerificationTarget,
} from './geocoding-verification-corpus'

const verificationCase = (id: string): PhotonVerificationCase => {
  const found = photonVerificationCorpus.find(
    (candidate) => candidate.id === id,
  )
  if (!found) throw new Error(`Missing verification case ${id}.`)
  return found
}

const featureCollection = (
  properties: readonly Readonly<Record<string, unknown>>[],
) => ({
  type: 'FeatureCollection',
  features: properties.map((value) => ({
    type: 'Feature',
    properties: value,
    geometry: { type: 'Point', coordinates: [24.03, 49.84] },
  })),
})

describe('Photon verification corpus', () => {
  it('covers multiple Ukrainian regions and distinct product scenarios', () => {
    const required = photonVerificationCorpus.filter(
      (candidate) => candidate.verificationClass === 'required',
    )
    const ids = photonVerificationCorpus.map((candidate) => candidate.id)

    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(required.map((candidate) => candidate.region)).size).toBe(5)
    expect(required.map((candidate) => candidate.scenario)).toEqual(
      expect.arrayContaining([
        'locality',
        'urban-building',
        'village',
        'renamed-street-current',
        'reverse',
      ]),
    )
    expect(
      photonVerificationCorpus
        .filter((candidate) => candidate.verificationClass === 'diagnostic')
        .map((candidate) => candidate.scenario),
    ).toEqual(expect.arrayContaining(['renamed-street-legacy', 'no-result']))
    expect(photonVerificationTarget).toEqual({
      provider: 'photon',
      providerVersion: '1.2.1',
      datasetId: 'ukraine-release-261213',
      datasetScope: 'UA',
    })
  })

  it('matches normalized address tokens within the accepted rank', () => {
    const lvivCase = {
      ...verificationCase('lviv-rynok-building'),
      maximumAcceptableRank: 2,
    }
    const payload = featureCollection([
      {
        city: 'Київ',
        street: 'площа Ринок',
        housenumber: '1',
        state: 'місто Київ',
        countrycode: 'UA',
      },
      {
        city: 'ЛЬВІВ',
        street: 'Площа Ринок',
        housenumber: '1',
        state: 'Львівська область',
        countrycode: 'UA',
      },
    ])

    expect(evaluatePhotonVerificationCase(payload, lvivCase)).toEqual({
      featureCount: 2,
      acceptableMatchRank: 2,
    })
  })

  it('reports an observation without inventing a match', () => {
    const result = evaluatePhotonVerificationCase(
      featureCollection([]),
      verificationCase('synthetic-no-result'),
    )

    expect(result).toEqual({ featureCount: 0, acceptableMatchRank: null })
  })

  it('rejects malformed or non-Ukrainian provider output', () => {
    const lvivCase = verificationCase('lviv-rynok-building')

    expect(() =>
      evaluatePhotonVerificationCase(
        featureCollection([{ countrycode: 'PL' }]),
        lvivCase,
      ),
    ).toThrow(/Ukraine-only dataset boundary/)
    expect(() =>
      evaluatePhotonVerificationCase(
        { type: 'FeatureCollection', features: [{}] },
        lvivCase,
      ),
    ).toThrow(/malformed feature/)
    expect(() => evaluatePhotonVerificationCase({}, lvivCase)).toThrow(
      /FeatureCollection/,
    )
  })

  it('builds bounded Ukrainian forward and reverse requests', () => {
    const forward = new URL(
      buildPhotonVerificationPath(
        verificationCase('odesa-derybasivska-building'),
      ),
      'http://photon.test',
    )
    expect(forward.pathname).toBe('/api')
    expect(Object.fromEntries(forward.searchParams)).toEqual({
      lang: 'uk',
      q: 'Дерибасівська 1 Одеса',
      limit: '5',
      lat: '46.4825',
      lon: '30.7233',
    })

    const reverse = new URL(
      buildPhotonVerificationPath(verificationCase('lviv-center-reverse')),
      'http://photon.test',
    )
    expect(reverse.pathname).toBe('/reverse')
    expect(Object.fromEntries(reverse.searchParams)).toEqual({
      lang: 'uk',
      lat: '49.8419',
      lon: '24.0315',
      limit: '1',
    })
  })
})
