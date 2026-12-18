import { describe, expect, it } from 'vitest'

import { describeMutationFailure } from './mutation-failure'

const messages = {
  conflict: 'Категорія неактивна.',
  fallback: 'Не вдалося опублікувати матеріал.',
}

describe('describeMutationFailure', () => {
  it('blames the record only when the server refused it for its own reason', () => {
    expect(describeMutationFailure({ code: 'CONFLICT' }, messages)).toBe(
      messages.conflict,
    )
  })

  it('does not blame the record for an expired sign-in', () => {
    const fromApi = describeMutationFailure({ code: 'UNAUTHORIZED' }, messages)
    const fromProxy = describeMutationFailure({ status: 401 }, messages)

    expect(fromApi).toMatch(/Сеанс входу завершився/u)
    expect(fromProxy).toBe(fromApi)
    expect(fromApi).not.toBe(messages.conflict)
  })

  it('names missing permission and stale records separately', () => {
    expect(describeMutationFailure({ code: 'FORBIDDEN' }, messages)).toMatch(
      /бракує прав/u,
    )
    expect(describeMutationFailure({ status: 403 }, messages)).toMatch(
      /бракує прав/u,
    )
    expect(describeMutationFailure({ code: 'NOT_FOUND' }, messages)).toMatch(
      /Оновіть сторінку/u,
    )
  })

  it.each([
    new TypeError('Failed to fetch'),
    { code: 'INTERNAL_SERVER_ERROR' },
    null,
    'broken',
  ])('falls back for anything it cannot place: %s', (error) => {
    expect(describeMutationFailure(error, messages)).toBe(messages.fallback)
  })
})
