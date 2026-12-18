import type {
  MunicipalityOrganizationRole,
  OrganizationInvitation,
} from '@dosvit/contracts/organization-membership'

export const organizationRoleOptions = [
  { value: 'member', label: 'Учасник' },
  { value: 'manager', label: 'Менеджер' },
  { value: 'admin', label: 'Адміністратор' },
] as const satisfies readonly {
  readonly value: MunicipalityOrganizationRole
  readonly label: string
}[]

const roleLabelByValue = Object.fromEntries(
  organizationRoleOptions.map(({ label, value }) => [value, label]),
) as Readonly<Record<MunicipalityOrganizationRole, string>>

const invitationStatusLabels = {
  pending: 'Очікує',
  accepted: 'Прийнято',
  expired: 'Прострочено',
  revoked: 'Відкликано',
} as const satisfies Record<OrganizationInvitation['status'], string>

export const organizationRoleLabel = (
  role: MunicipalityOrganizationRole,
): string => roleLabelByValue[role]

export const organizationRolesLabel = (
  roles: readonly MunicipalityOrganizationRole[],
): string =>
  roles.length === 0 ? 'Без ролі' : roles.map(organizationRoleLabel).join(', ')

export const invitationStatusLabel = (
  status: OrganizationInvitation['status'],
): string => invitationStatusLabels[status]

export const isPendingInvitation = (
  invitation: Pick<OrganizationInvitation, 'status'>,
): boolean => invitation.status === 'pending'
