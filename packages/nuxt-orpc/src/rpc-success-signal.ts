import type { SessionRecoveryFetch } from './session-recovery'

/** Dispatched on `window` with the procedure path, e.g. `news/admin/update`. */
export const rpcSucceededEvent = 'dosvit:rpc-succeeded'

/**
 * Announces every RPC call that succeeded, by procedure path.
 *
 * The transport is the one place every administration action passes through,
 * so this is where "it worked" is observable once rather than in each of the
 * dozens of save handlers. What to make of it — which procedures are writes,
 * what to tell the administrator — is the host's business, not the
 * transport's.
 */
export const withRpcSuccessSignal =
  (
    fetch: SessionRecoveryFetch,
    signal: (procedurePath: string) => void,
  ): SessionRecoveryFetch =>
  async (request, init) => {
    const response = await fetch(request, init)
    if (response.ok) {
      const path = new URL(request.url).pathname
      const procedure = path.startsWith('/rpc/')
        ? path.slice('/rpc/'.length)
        : null
      if (procedure) {
        signal(procedure)
      }
    }
    return response
  }
