/*
 * What to tell an administrator after an action succeeds.
 *
 * Saves used to be silent: the form closed, the list reloaded, and nothing
 * said the change had been kept. The transport announces every successful
 * call; this picks out the writes by the verb that ends every procedure name
 * in the contract and words them.
 *
 * Uploads are left out on purpose. They are a step inside a form that the
 * form reports itself, and the save that follows them gets its own message.
 */
const confirmations = new Map<string, string>([
  ['create', 'Інформацію успішно додано'],
  ['createMine', 'Інформацію успішно додано'],
  ['createForMember', 'Інформацію успішно додано'],
  ['update', 'Зміни збережено'],
  ['updateSettings', 'Зміни збережено'],
  ['updateAbout', 'Зміни збережено'],
  ['replace', 'Зміни збережено'],
  ['reorder', 'Порядок збережено'],
  ['setActive', 'Зміни збережено'],
  ['setState', 'Зміни збережено'],
  ['setPublication', 'Зміни збережено'],
  ['visibility', 'Зміни збережено'],
  ['schedule', 'Публікацію заплановано'],
  ['publish', 'Опубліковано'],
  ['unpublish', 'Знято з публікації'],
  ['archive', 'Перенесено в архів'],
  ['restore', 'Відновлено'],
  ['reactivate', 'Відновлено'],
  ['deactivate', 'Вимкнено'],
  ['remove', 'Видалено'],
])

/** The confirmation for a procedure path, or `null` when it is not a write. */
export const saveConfirmationFor = (procedurePath: string): string | null =>
  confirmations.get(procedurePath.split('/').filter(Boolean).at(-1) ?? '') ??
  null
