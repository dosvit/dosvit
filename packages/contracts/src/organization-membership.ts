import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

const identifierSchema = z.string().trim().min(1).max(200)
export const organizationMembershipOperationIdSchema = z.uuid()
const timestampSchema = z.string().datetime({ offset: true })
const emptyInputSchema = z.object({}).strict()

export const municipalityOrganizationRoleSchema = z.enum([
  'member',
  'manager',
  'admin',
])

export const organizationMemberSchema = z
  .object({
    id: identifierSchema,
    displayName: z.string().trim().min(1).max(500),
    email: z.string().trim().email().max(254).nullable(),
    avatarUrl: z.url().max(2_000).nullable(),
    roles: z.array(municipalityOrganizationRoleSchema).max(3),
    isSuspended: z.boolean(),
    lastSignInAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    isCurrentActor: z.boolean(),
  })
  .strict()

export const organizationInvitationStatusSchema = z.enum([
  'pending',
  'accepted',
  'expired',
  'revoked',
])

export const organizationInvitationSchema = z
  .object({
    id: identifierSchema,
    email: z.string().trim().email().max(254),
    status: organizationInvitationStatusSchema,
    roles: z.array(municipalityOrganizationRoleSchema).max(3),
    createdAt: timestampSchema,
    expiresAt: timestampSchema,
  })
  .strict()

export const organizationMembershipSnapshotSchema = z
  .object({
    members: z.array(organizationMemberSchema),
    invitations: z.array(organizationInvitationSchema),
  })
  .strict()

export const organizationInvitationCreateSchema = z
  .object({
    operationId: organizationMembershipOperationIdSchema,
    email: z.string().trim().toLowerCase().email().max(254),
    role: municipalityOrganizationRoleSchema,
    expiresInDays: z.number().int().min(1).max(30).default(7),
  })
  .strict()

export const organizationMemberRoleUpdateSchema = z
  .object({
    operationId: organizationMembershipOperationIdSchema,
    userId: identifierSchema,
    role: municipalityOrganizationRoleSchema,
  })
  .strict()

export const organizationMemberRemoveSchema = z
  .object({
    operationId: organizationMembershipOperationIdSchema,
    userId: identifierSchema,
  })
  .strict()

export const organizationInvitationActionSchema = z
  .object({
    operationId: organizationMembershipOperationIdSchema,
    invitationId: identifierSchema,
  })
  .strict()

export const organizationMembershipMutationResultSchema = z
  .object({ success: z.literal(true) })
  .strict()

const managementErrors = {
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: {
    message: 'Municipality member administration permission is required.',
  },
  NOT_FOUND: { message: 'The member or invitation was not found.' },
  CONFLICT: { message: 'The requested membership change is not valid.' },
  SERVICE_UNAVAILABLE: {
    message: 'The identity provider is temporarily unavailable.',
  },
} as const

export const organizationMembershipContract = {
  list: oc
    .errors(managementErrors)
    .input(emptyInputSchema)
    .output(organizationMembershipSnapshotSchema),
  invite: oc
    .errors(managementErrors)
    .input(organizationInvitationCreateSchema)
    .output(organizationInvitationSchema),
  updateRole: oc
    .errors(managementErrors)
    .input(organizationMemberRoleUpdateSchema)
    .output(organizationMembershipMutationResultSchema),
  removeMember: oc
    .errors(managementErrors)
    .input(organizationMemberRemoveSchema)
    .output(organizationMembershipMutationResultSchema),
  revokeInvitation: oc
    .errors(managementErrors)
    .input(organizationInvitationActionSchema)
    .output(organizationMembershipMutationResultSchema),
  resendInvitation: oc
    .errors(managementErrors)
    .input(organizationInvitationActionSchema)
    .output(organizationMembershipMutationResultSchema),
}

export type MunicipalityOrganizationRole = z.output<
  typeof municipalityOrganizationRoleSchema
>
export type OrganizationMember = z.output<typeof organizationMemberSchema>
export type OrganizationInvitation = z.output<
  typeof organizationInvitationSchema
>
export type OrganizationMembershipSnapshot = z.output<
  typeof organizationMembershipSnapshotSchema
>
export type OrganizationInvitationCreate = z.input<
  typeof organizationInvitationCreateSchema
>
export type OrganizationMembershipContractClient = ContractRouterClient<
  typeof organizationMembershipContract
>
