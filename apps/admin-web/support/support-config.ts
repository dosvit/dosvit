export const loadAdminSupportUrl = (
  environment: Record<string, string | undefined>,
): string => {
  const raw = environment.NUXT_PUBLIC_DOSVIT_SUPPORT_URL?.trim() ?? ''
  if (raw === '') return ''

  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('NUXT_PUBLIC_DOSVIT_SUPPORT_URL must be an HTTPS URL.')
  }
  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    url.hash !== ''
  ) {
    throw new Error(
      'NUXT_PUBLIC_DOSVIT_SUPPORT_URL must be HTTPS without credentials or a fragment.',
    )
  }
  return url.toString()
}
