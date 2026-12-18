export type DosvitTransportPolicyInput = {
  readonly adminAuthEnabled: boolean
  readonly apiBaseUrl: string
  readonly requestOrigin: string
  readonly server: boolean
}

export type DosvitTransportPolicy = {
  readonly forwardedHeaderNames: readonly ('authorization' | 'cookie')[]
  readonly url: string
}

/** @internal Exported so the security-sensitive transport matrix stays testable. */
export function resolveDosvitTransportPolicy(
  input: DosvitTransportPolicyInput,
): DosvitTransportPolicy {
  if (!input.server) {
    return {
      url: `${input.requestOrigin.replace(/\/+$/u, '')}/rpc`,
      forwardedHeaderNames: [],
    }
  }

  if (input.adminAuthEnabled) {
    return {
      url: `${input.requestOrigin.replace(/\/+$/u, '')}/rpc`,
      forwardedHeaderNames: ['cookie'],
    }
  }

  return {
    url: `${input.apiBaseUrl.replace(/\/+$/u, '')}/rpc`,
    forwardedHeaderNames: ['authorization'],
  }
}
