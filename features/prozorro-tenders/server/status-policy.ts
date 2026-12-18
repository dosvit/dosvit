import type { ProzorroTenderStatusGroup } from '@dosvit/contracts/prozorro-tenders'

/** Exact active set used by the legacy statistics implementation. */
export const LEGACY_ACTIVE_PROZORRO_STATUSES = new Set([
  'active.tendering',
  'active.enquiries',
  'active.auction',
  'active.qualification',
  'active.qualification.stand-still',
  'active.awarded',
  'active',
  'active.pre-qualification',
  'active.pre-qualification.stand-still',
])

export const classifyProzorroTenderStatus = (
  status: string,
): ProzorroTenderStatusGroup => {
  if (LEGACY_ACTIVE_PROZORRO_STATUSES.has(status)) {
    return 'active'
  }
  switch (status) {
    case 'complete':
      return 'completed'
    case 'unsuccessful':
    case 'draft.unsuccessful':
      return 'unsuccessful'
    case 'cancelled':
      return 'cancelled'
    default:
      return 'other'
  }
}
