/**
 * Words for a failed administration action that say why it failed.
 *
 * List pages used to answer every failure with one sentence written for the
 * likeliest domain reason. When the real cause was an expired sign-in, an
 * administrator read "check the category" about an article whose category was
 * fine, and only found out otherwise by signing in again. Authentication,
 * permission and staleness are the same for every action, so they are worded
 * here; only the domain refusal (`CONFLICT`) is the caller's to explain.
 */
export type MutationFailureMessages = {
  /** The server refused the transition for a reason of the record's own. */
  readonly conflict: string
  /** Anything not recognised: network loss, a server fault. */
  readonly fallback: string
}

const failureCode = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null) {
    return null
  }
  const { code, status } = error as { code?: unknown; status?: unknown }
  if (typeof code === 'string' && code.length > 0) {
    return code
  }
  // A proxy in front of the API answers without an RPC body; its status is
  // all that survives.
  if (status === 401) return 'UNAUTHORIZED'
  if (status === 403) return 'FORBIDDEN'
  return null
}

export const describeMutationFailure = (
  error: unknown,
  messages: MutationFailureMessages,
): string => {
  switch (failureCode(error)) {
    case 'UNAUTHORIZED':
      return 'Сеанс входу завершився. Оновіть сторінку, щоб увійти знову, і повторіть дію.'
    case 'FORBIDDEN':
      return 'Для цієї дії бракує прав. Зверніться до адміністратора громади.'
    case 'NOT_FOUND':
      return 'Запис не знайдено: можливо, його вже змінили чи видалили. Оновіть сторінку.'
    case 'CONFLICT':
      return messages.conflict
    default:
      return messages.fallback
  }
}
