import { describe, expect, it } from 'vitest'

import { procurementOwnerSourceAccess } from './procurement-owner-directory'

describe('shared procurement owner projection access', () => {
  it('reads only source features enabled for the municipality', () => {
    expect(
      procurementOwnerSourceAccess(
        new Set(['community-structure', 'enterprises-registry']),
      ),
    ).toEqual({ communityStructure: true, enterprisesRegistry: true })
    expect(
      procurementOwnerSourceAccess(new Set(['community-structure'])),
    ).toEqual({ communityStructure: true, enterprisesRegistry: false })
    expect(procurementOwnerSourceAccess(new Set())).toEqual({
      communityStructure: false,
      enterprisesRegistry: false,
    })
  })
})
