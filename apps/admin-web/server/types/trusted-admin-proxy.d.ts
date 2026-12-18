import type { AdminIdentity } from '../../app/auth/admin-session'

declare module 'h3' {
  interface H3EventContext {
    dosvitAdminIdentity?: AdminIdentity
  }
}
