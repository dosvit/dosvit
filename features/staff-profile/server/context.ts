import type { StaffProfileRepository } from '@dosvit/database/staff-profiles'

export type StaffProfileActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type StaffProfileServerContext = {
  readonly actor: StaffProfileActor | null
  readonly municipality: {
    readonly id: string
    readonly organizationId: string | null
  }
  readonly requestId: string
  readonly now: Date
  readonly staffProfileRepository: StaffProfileRepository
}
