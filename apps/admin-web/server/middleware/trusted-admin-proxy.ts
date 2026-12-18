import {
  requireTrustedAdminProxyAssertion,
  TrustedAdminProxyAuthenticationError,
} from '../utils/trusted-admin-proxy'

const privateHealthPaths = new Set(['/health/live', '/health/ready'])

export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  const pathname = getRequestURL(event).pathname

  if (
    config.dosvitAdminProxyAuthEnabled !== true ||
    privateHealthPaths.has(pathname)
  ) {
    return
  }

  try {
    requireTrustedAdminProxyAssertion(event)
  } catch (error) {
    if (error instanceof TrustedAdminProxyAuthenticationError) {
      throw createError({
        statusCode: 401,
        statusMessage: 'Потрібна автентифікація через захищений проксі',
      })
    }

    throw error
  }
})
