export type SessionRecoveryFetch = (
  request: Request,
  init: { redirect?: Request['redirect'] },
) => Promise<Response>

export type SessionRecoveryEnvironment = {
  readonly now: () => number
  readonly reload: () => void
  readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null
}

const lastReloadKey = 'dosvit:admin-session-recovery'
/*
 * One reload a minute. A reload that does not fix the session — a proxy that
 * lets the page through but an API that still refuses the token — must end in
 * the page's own error state, not in a reload loop.
 */
const reloadIntervalMs = 60_000

/**
 * Reloads the administration page when an RPC call reports that the signed-in
 * session is gone.
 *
 * oauth2-proxy answers script-made RPC calls with 401 once its session has
 * lapsed, because a script cannot follow the redirect to the identity
 * provider. The page can: reloading sends a top-level navigation through the
 * proxy, which signs the administrator back in — silently, while their Logto
 * session is still alive. Without this the page stayed on "Панель тимчасово
 * недоступна" until somebody cleared their cookies.
 */
export const withAdminSessionRecovery =
  (
    fetch: SessionRecoveryFetch,
    environment: SessionRecoveryEnvironment,
  ): SessionRecoveryFetch =>
  async (request, init) => {
    const response = await fetch(request, init)
    if (response.status !== 401) {
      return response
    }

    /*
     * The guard lives in session storage because a reload wipes everything
     * else. Where that storage is unavailable there is no way to tell a first
     * attempt from the hundredth, so the page keeps its error state instead.
     */
    const storage = environment.storage
    if (!storage) {
      return response
    }
    const now = environment.now()
    try {
      const lastReload = Number(storage.getItem(lastReloadKey) ?? 0)
      if (now - lastReload < reloadIntervalMs) {
        return response
      }
      storage.setItem(lastReloadKey, String(now))
    } catch {
      return response
    }
    environment.reload()
    return response
  }
