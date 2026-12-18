export type AdminIdentity = {
  readonly displayName: string
  readonly email?: string
}

export type AdminSession =
  | {
      readonly status: 'disabled'
    }
  | {
      readonly status: 'anonymous'
    }
  | {
      readonly status: 'authenticated'
      readonly identity: AdminIdentity
    }

export const createIdentityInitials = (identity: AdminIdentity): string => {
  const words = identity.displayName
    .split(/\s+/u)
    .filter((word) => word.length > 0)

  return (
    words
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toLocaleUpperCase('uk-UA') || 'D'
  )
}
