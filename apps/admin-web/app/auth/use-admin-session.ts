import { useRequestEvent, useRuntimeConfig, useState } from 'nuxt/app'
import { computed } from 'vue'

import type { AdminIdentity, AdminSession } from './admin-session'

/**
 * Exposes only the presentation identity parsed by the server boundary. The
 * oauth2-proxy bearer assertion remains in server-only request state.
 */
export const useAdminSession = () => {
  const authEnabled = useRuntimeConfig().public.dosvitAdminAuthEnabled === true
  const identity = useState<AdminIdentity | null>(
    'dosvit.admin.identity',
    () => useRequestEvent()?.context.dosvitAdminIdentity ?? null,
  )
  const session = computed<AdminSession>(() => {
    if (!authEnabled) {
      return { status: 'disabled' }
    }

    if (!identity.value) {
      return { status: 'anonymous' }
    }

    return {
      status: 'authenticated',
      identity: identity.value,
    }
  })

  return {
    session,
  }
}
