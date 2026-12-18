export const adminAuthPaths = {
  login: '/oauth2/start',
  logout: '/oauth2/sign_out',
  signIn: '/oauth2/sign_in',
} as const

const safeReturnPath = (path: string, fallback: string): string =>
  path.startsWith('/') && !path.startsWith('//') ? path : fallback

const createProxyAuthUrl = (path: string, returnTo: string): string => {
  const query = new URLSearchParams({ rd: returnTo })
  return `${path}?${query.toString()}`
}

export const createAdminLoginUrl = (returnTo = '/'): string =>
  createProxyAuthUrl(adminAuthPaths.login, safeReturnPath(returnTo, '/'))

export const createAdminLogoutUrl = (
  returnTo: string = adminAuthPaths.signIn,
): string =>
  createProxyAuthUrl(
    adminAuthPaths.logout,
    safeReturnPath(returnTo, adminAuthPaths.signIn),
  )

export const isOauth2ProxyPath = (path: string): boolean =>
  path === '/oauth2' || path.startsWith('/oauth2/')
