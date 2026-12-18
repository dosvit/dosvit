const maximumPage = 500

const firstQueryValue = (value: unknown): string =>
  Array.isArray(value)
    ? typeof value[0] === 'string'
      ? value[0]
      : ''
    : typeof value === 'string'
      ? value
      : ''

export const readPublicSearchQuery = (value: unknown): string =>
  firstQueryValue(value).trim().slice(0, 200)

export const readPublicSearchPage = (value: unknown): number => {
  const raw = firstQueryValue(value)
  if (!/^[1-9]\d*$/u.test(raw)) {
    return 1
  }
  return Math.min(Number(raw), maximumPage)
}

export const createPublicSearchLocation = (
  query: string,
  page = 1,
): {
  readonly path: '/search'
  readonly query: { readonly page?: string; readonly q: string }
} => ({
  path: '/search',
  query: {
    q: query.trim().slice(0, 200),
    ...(page > 1 ? { page: String(Math.min(page, maximumPage)) } : {}),
  },
})
