export type MeilisearchErrorCode =
  | 'CONFIGURATION_INVALID'
  | 'INDEX_ALREADY_EXISTS'
  | 'INDEX_NOT_FOUND'
  | 'INDEX_SCHEMA_MISMATCH'
  | 'PROTOCOL_INVALID'
  | 'REQUEST_REJECTED'
  | 'TASK_CANCELED'
  | 'TASK_FAILED'
  | 'TASK_TIMEOUT'
  | 'UNAUTHORIZED'
  | 'UNAVAILABLE'

export class MeilisearchError extends Error {
  readonly code: MeilisearchErrorCode
  readonly status: number | undefined

  constructor(code: MeilisearchErrorCode, message: string, status?: number) {
    super(message)
    this.name = 'MeilisearchError'
    this.code = code
    this.status = status
  }
}
