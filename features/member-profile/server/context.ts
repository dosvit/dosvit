import type { MemberProfileRepository } from '@dosvit/database/member-profiles'

export type MemberProfileActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type MemberProfileServerContext = {
  readonly actor: MemberProfileActor | null
  readonly municipality: {
    readonly id: string
    readonly organizationId: string | null
  }
  readonly requestId: string
  readonly now: Date
  readonly memberProfileRepository: MemberProfileRepository
}
