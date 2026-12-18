import { describe, expect, it } from 'vitest'

import { resolveAdminMunicipalityHost } from './municipality-routing'

describe('admin RPC municipality routing', () => {
  it('uses an explicit municipality override for a central admin deployment', () => {
    expect(
      resolveAdminMunicipalityHost(
        'veselka.dosvit.example',
        'admin.dosvit.example',
        '{',
      ),
    ).toBe('veselka.dosvit.example')
  })

  it('maps a fleet admin origin to the municipality primary hostname', () => {
    expect(
      resolveAdminMunicipalityHost(
        '',
        'VESELKA.ADMIN.DOSVIT.EXAMPLE',
        JSON.stringify({
          'veselka.admin.dosvit.example': 'veselka.dosvit.example',
        }),
      ),
    ).toBe('veselka.dosvit.example')
  })

  it('falls back to the incoming hostname when no override is configured', () => {
    expect(resolveAdminMunicipalityHost('', 'test.dosvit.localhost')).toBe(
      'test.dosvit.localhost',
    )
    expect(
      resolveAdminMunicipalityHost(undefined, 'test.dosvit.localhost'),
    ).toBe('test.dosvit.localhost')
  })

  it('rejects malformed fleet routing maps instead of guessing', () => {
    expect(() =>
      resolveAdminMunicipalityHost('', 'admin.dosvit.example', '{'),
    ).toThrow(/must contain valid JSON/u)
    expect(() =>
      resolveAdminMunicipalityHost(
        '',
        'admin.dosvit.example',
        '{"*":"municipality.example"}',
      ),
    ).toThrow(/must map valid admin hostnames/u)
  })
})
