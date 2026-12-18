import { describe, expect, it } from 'vitest'

import { economicProfileFeatureDefinition } from '../definition'

describe('Economic Profile feature definition', () => {
  it('uses one static route family and the three organization scopes', () => {
    expect(economicProfileFeatureDefinition).toMatchObject({
      key: 'economic-profile',
      publicPath: '/economic-profile',
      adminPath: '/economic-profile',
      permissions: {
        read: 'economic-profile:read',
        write: 'economic-profile:write',
        publish: 'economic-profile:publish',
      },
      authoritativeLegacyVersion: '0.1.0-beta.5',
    })
    expect(Object.keys(economicProfileFeatureDefinition)).not.toContain(
      'remote',
    )
    expect(Object.keys(economicProfileFeatureDefinition)).not.toContain(
      'version',
    )
  })
})
