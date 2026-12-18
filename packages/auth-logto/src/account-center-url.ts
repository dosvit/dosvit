export type LogtoAccountCenterPage =
  | 'profile'
  | 'security'
  | 'email'
  | 'phone'
  | 'username'
  | 'password'

const requireHttpUrl = (value: string, label: string): URL => {
  const url = new URL(value)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username.length > 0 ||
    url.password.length > 0
  ) {
    throw new Error(`${label} must be an absolute HTTP(S) URL.`)
  }
  return url
}

/** Builds an official hosted Account Center deep link with a safe return URL. */
export const createLogtoAccountCenterUrl = (
  endpoint: string,
  page: LogtoAccountCenterPage,
  returnUrl: string,
): string => {
  const accountEndpoint = requireHttpUrl(endpoint, 'Logto endpoint')
  const destination = requireHttpUrl(returnUrl, 'Account Center return URL')
  const url = new URL(`/account/${page}`, accountEndpoint.origin)
  url.searchParams.set('redirect', destination.href)
  url.searchParams.set('show_success', 'true')
  url.searchParams.set('ui_locales', 'uk')
  return url.href
}
