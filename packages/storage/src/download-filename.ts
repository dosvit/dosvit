import { StorageError } from './storage-error'

export function createDownloadContentDisposition(filename: string): string {
  const normalized = filename.normalize('NFC').trim()
  const containsUnsafeHeaderCharacter = [...normalized].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return (
      codePoint <= 0x1f ||
      codePoint === 0x7f ||
      character === '"' ||
      character === ';'
    )
  })
  if (
    normalized.length === 0 ||
    normalized.length > 255 ||
    normalized.includes('/') ||
    normalized.includes('\\') ||
    containsUnsafeHeaderCharacter
  ) {
    throw new StorageError(
      'OBJECT_KEY_INVALID',
      'Download filename must be a safe name of at most 255 characters.',
    )
  }
  return `attachment; filename="${normalized}"`
}
