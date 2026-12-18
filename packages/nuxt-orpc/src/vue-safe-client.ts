type ClientProcedure = (...args: never[]) => unknown

const isPlainClientBranch = (
  value: unknown,
): value is Readonly<Record<string, unknown>> => {
  if (value === null || typeof value !== 'object') {
    return false
  }

  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

const createVueSafeClientValue = (value: unknown): unknown => {
  if (typeof value === 'function') {
    const procedure = value as ClientProcedure
    return (...args: never[]) => procedure(...args)
  }

  if (!isPlainClientBranch(value)) {
    return value
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      createVueSafeClientValue(child),
    ]),
  )
}

/**
 * Makes an explicit feature-client facade safe for Vue/Nuxt inspection.
 *
 * oRPC procedures are callable path-building proxies, so reading `toJSON` on
 * one accidentally creates and calls a `/toJSON` RPC route. Feature facades
 * pass their plain object literal through this boundary, which preserves the
 * typed shape while replacing every exposed callable with an ordinary
 * closure. Non-plain values are left untouched.
 */
export function createVueSafeClientFacade<TFacade extends object>(
  facade: TFacade,
): TFacade {
  return createVueSafeClientValue(facade) as TFacade
}
