import { describe, expect, it } from 'vitest'

import { saveConfirmationFor } from './save-confirmation'

describe('saveConfirmationFor', () => {
  it.each([
    ['news/admin/create', 'Інформацію успішно додано'],
    ['news/admin/update', 'Зміни збережено'],
    ['documents/admin/archive', 'Перенесено в архів'],
    ['calendar/admin/restore', 'Відновлено'],
    ['news/admin/publish', 'Опубліковано'],
    ['news/admin/unpublish', 'Знято з публікації'],
    ['links/admin/reorder', 'Порядок збережено'],
    ['municipalityProfile/update', 'Зміни збережено'],
  ])('confirms %s', (procedure, message) => {
    expect(saveConfirmationFor(procedure)).toBe(message)
  })

  it.each([
    'news/admin/list',
    'news/admin/get',
    'news/admin/references',
    'documents/admin/statistics',
    'documents/files/download',
    'platform/bootstrap',
    // Reported by the form that performs it; the save after it is confirmed.
    'news/admin/uploadObject',
    'documents/admin/uploadFile',
    '',
  ])('stays silent for %s', (procedure) => {
    expect(saveConfirmationFor(procedure)).toBeNull()
  })
})
