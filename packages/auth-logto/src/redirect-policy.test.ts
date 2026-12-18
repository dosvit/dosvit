import { describe, expect, it } from 'vitest'

import { createLogtoApplicationRedirectPolicy } from './redirect-policy'

describe('Logto municipality redirect policy', () => {
  it('generates exact, separate, sorted public and admin URI sets', () => {
    expect(
      createLogtoApplicationRedirectPolicy([
        {
          municipalityKey: 'veselka',
          publicOrigin: 'https://veselka.example.test',
          adminOrigin: 'https://admin.veselka.example.test',
        },
        {
          municipalityKey: 'obrii',
          publicOrigin: 'https://obrii.example.test',
          adminOrigin: 'https://admin.obrii.example.test',
        },
      ]),
    ).toEqual({
      publicApplication: {
        redirectUris: [
          'https://obrii.example.test/auth/callback',
          'https://veselka.example.test/auth/callback',
        ],
        postLogoutRedirectUris: [
          'https://obrii.example.test/',
          'https://veselka.example.test/',
        ],
      },
      adminApplication: {
        redirectUris: [
          'https://admin.obrii.example.test/oauth2/callback',
          'https://admin.veselka.example.test/oauth2/callback',
        ],
        postLogoutRedirectUris: [
          'https://admin.obrii.example.test/oauth2/sign_in',
          'https://admin.veselka.example.test/oauth2/sign_in',
        ],
      },
      accountCenterOrigins: [
        'https://admin.obrii.example.test',
        'https://admin.veselka.example.test',
        'https://obrii.example.test',
        'https://veselka.example.test',
      ],
    })
  })

  it('rejects wildcards, paths, credentials, and production HTTP', () => {
    for (const publicOrigin of [
      'https://*.example.test',
      'https://user:password@example.test',
      'https://example.test/path',
      'http://example.test',
    ]) {
      expect(() =>
        createLogtoApplicationRedirectPolicy([
          {
            municipalityKey: 'invalid',
            publicOrigin,
            adminOrigin: 'https://admin.example.test',
          },
        ]),
      ).toThrow()
    }
  })

  it('rejects an origin shared by public Nuxt and oauth2-proxy', () => {
    expect(() =>
      createLogtoApplicationRedirectPolicy([
        {
          municipalityKey: 'collision',
          publicOrigin: 'https://city.example.test',
          adminOrigin: 'https://city.example.test',
        },
      ]),
    ).toThrow(/must not overlap/u)
  })

  it('permits only explicit loopback HTTP for local development', () => {
    expect(
      createLogtoApplicationRedirectPolicy(
        [
          {
            municipalityKey: 'local',
            publicOrigin: 'http://localhost:3000',
            adminOrigin: 'http://127.0.0.1:3001',
          },
        ],
        { allowLocalHttp: true },
      ).publicApplication.redirectUris,
    ).toEqual(['http://localhost:3000/auth/callback'])

    expect(() =>
      createLogtoApplicationRedirectPolicy(
        [
          {
            municipalityKey: 'unsafe',
            publicOrigin: 'http://municipality.example.test',
            adminOrigin: 'http://localhost:3001',
          },
        ],
        { allowLocalHttp: true },
      ),
    ).toThrow()
  })
})
