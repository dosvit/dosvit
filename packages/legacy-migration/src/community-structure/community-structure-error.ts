export class CommunityStructureImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'CommunityStructureImportError'
    this.code = code
  }
}
