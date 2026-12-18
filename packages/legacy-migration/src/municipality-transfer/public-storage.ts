import { createHash } from 'node:crypto'
import { open, rm } from 'node:fs/promises'
import type { LegacyS3ObjectTransferConfig } from '../s3-object-transfer/s3-object-transfer-config'
import { type ObjectCoordinate, TransferError } from './transfer-model'

class RetryableDownloadError extends TransferError {}

export class PublicAttachmentUnavailableError extends TransferError {
  constructor(
    readonly httpStatus: 403 | 404,
    application: string,
    objectKey: string,
  ) {
    super(
      `Public storage returned HTTP ${httpStatus} for ${application} attachment ${JSON.stringify(objectKey)}`,
    )
  }
}

const contentLength = (response: Response): number | undefined => {
  const value = response.headers.get('content-length')
  if (value === null || response.headers.has('content-encoding'))
    return undefined
  const length = Number(value)
  if (!/^\d+$/u.test(value) || !Number.isSafeInteger(length)) {
    throw new TransferError('Public storage returned an invalid Content-Length')
  }
  return length
}

export const createPublicStorageReader = (
  municipalityKey: string,
  legacyApplicationName: string,
  limits: Pick<
    LegacyS3ObjectTransferConfig['limits'],
    'maxObjectBytes' | 'operationTimeoutMs'
  >,
) => {
  const urlFor = (objectKey: string) => {
    const segments = objectKey.split('/')
    if (
      segments.some(
        (segment) =>
          !segment ||
          segment === '.' ||
          segment === '..' ||
          segment.includes('\\'),
      )
    ) {
      throw new TransferError(
        'Attachment key is outside the public storage path',
      )
    }
    const path = segments.map(encodeURIComponent).join('/')
    return `https://${municipalityKey}.dosvit.org.ua/storage/${legacyApplicationName}/${path}`
  }
  const fetchObject = (url: string, method: 'GET' | 'HEAD') =>
    fetch(url, {
      credentials: 'omit',
      redirect: 'error',
      method,
      headers: { 'accept-encoding': 'identity' },
      signal: AbortSignal.timeout(
        method === 'HEAD'
          ? Math.min(limits.operationTimeoutMs, 10_000)
          : limits.operationTimeoutMs,
      ),
    })
  return {
    head: async ({ objectKey }: ObjectCoordinate) => {
      const url = urlFor(objectKey)
      try {
        const response = await fetchObject(url, 'HEAD')
        const etag = response.headers.get('etag')
        const byteSize = contentLength(response)
        const md5 = /^"([0-9a-f]{32})"$/iu.exec(etag ?? '')?.[1]?.toLowerCase()
        if (response.status === 200 && md5 && byteSize !== undefined)
          return { md5, byteSize }
      } catch {
        // Without verifiable metadata, the caller fetches the source again.
      }
      return undefined
    },
    read: async ({ objectKey }: ObjectCoordinate, path: string) => {
      const url = urlFor(objectKey)
      for (let attempt = 1; ; attempt++) {
        let created = false
        try {
          const response = await fetchObject(url, 'GET').catch(
            (error: unknown) => {
              throw new RetryableDownloadError(
                error instanceof Error && error.name === 'TimeoutError'
                  ? `Download timed out after ${limits.operationTimeoutMs} ms`
                  : 'Public storage request failed',
              )
            },
          )
          try {
            if (response.status === 403 || response.status === 404)
              throw new PublicAttachmentUnavailableError(
                response.status,
                legacyApplicationName,
                objectKey,
              )
            if (response.status === 429 || response.status >= 500)
              throw new RetryableDownloadError(
                `Public storage returned HTTP ${response.status}`,
              )
            if (response.status !== 200)
              throw new TransferError(
                `Public storage returned HTTP ${response.status}`,
              )
            const media = response.headers
              .get('content-type')
              ?.split(';')[0]
              ?.trim()
              .toLowerCase()
            if (
              media === 'text/html' &&
              !/\.(?:html?|xhtml)$/iu.test(objectKey)
            )
              throw new TransferError(
                'Public storage returned a web page for an attachment',
              )

            const expected = contentLength(response)
            if (expected !== undefined && expected > limits.maxObjectBytes)
              throw new TransferError(
                `Attachment is ${expected} bytes and exceeds the ${limits.maxObjectBytes}-byte limit`,
              )
            const file = await open(path, 'wx', 0o600)
            created = true
            const stream = response.body?.getReader()
            try {
              let byteSize = 0
              const hash = createHash('sha256')
              while (stream) {
                const chunk = await stream.read().catch(() => {
                  throw new RetryableDownloadError(
                    `Attachment response was interrupted or timed out after ${limits.operationTimeoutMs} ms`,
                  )
                })
                if (chunk.done) break
                byteSize += chunk.value.byteLength
                if (byteSize > limits.maxObjectBytes)
                  throw new TransferError(
                    `Attachment exceeds the ${limits.maxObjectBytes}-byte limit`,
                  )
                hash.update(chunk.value)
                await file.writeFile(chunk.value)
              }
              if (expected !== undefined && byteSize !== expected)
                throw new RetryableDownloadError(
                  `Attachment response ended at ${byteSize} of ${expected} bytes`,
                )
              return { byteSize, sha256: hash.digest('hex') }
            } finally {
              stream?.releaseLock()
              await file.close()
            }
          } finally {
            await response.body?.cancel().catch(() => undefined)
          }
        } catch (error) {
          if (created) await rm(path, { force: true })
          if (error instanceof PublicAttachmentUnavailableError) throw error
          if (error instanceof RetryableDownloadError && attempt < 3) {
            await new Promise((resolve) => setTimeout(resolve, attempt * 500))
            continue
          }
          if (error instanceof TransferError)
            throw new TransferError(
              `${error.message} for ${legacyApplicationName} attachment ${JSON.stringify(objectKey)}`,
              { cause: error },
            )
          throw error
        }
      }
    },
  }
}
