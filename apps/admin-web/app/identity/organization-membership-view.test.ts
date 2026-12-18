import { describe, expect, it } from 'vitest'

import {
  invitationStatusLabel,
  isPendingInvitation,
  organizationRolesLabel,
} from './organization-membership-view'

describe('organization membership view model', () => {
  it('provides Ukrainian role and status labels', () => {
    expect(organizationRolesLabel(['manager', 'admin'])).toBe(
      'Менеджер, Адміністратор',
    )
    expect(organizationRolesLabel([])).toBe('Без ролі')
    expect(invitationStatusLabel('revoked')).toBe('Відкликано')
  })

  it('allows delivery actions only for pending invitations', () => {
    expect(isPendingInvitation({ status: 'pending' })).toBe(true)
    expect(isPendingInvitation({ status: 'accepted' })).toBe(false)
  })
})
