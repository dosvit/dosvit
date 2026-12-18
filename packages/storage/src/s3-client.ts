import { createHash, createHmac } from 'node:crypto'

import { StorageError } from './storage-error'

/*
 * A minimal, runtime-agnostic S3 client.
 *
 * This replaces Bun's built-in `S3Client`. The surface below is the whole of
 * what DOSVIT asks of object storage — presign, HEAD, and nothing else — and
 * Bun's implementation tied every process that touches a stored object to the
 * Bun runtime. The API is otherwise Node-clean, so that single import decided
 * where the API could be deployed; a serverless host that offers Node but not
 * Bun could not run it at all.
 *
 * Requests are addressed path-style (`{endpoint}/{bucket}/{key}`) because the
 * gateways DOSVIT runs against — versity locally, the preview media endpoint
 * on Netlify — do not serve virtual-hosted buckets.
 */

const signingAlgorithm = 'AWS4-HMAC-SHA256'
const signingService = 's3'
/*
 * Presigned URLs commit to the request line, not the body: the uploader is a
 * `fetch` in this same process, and binding a content hash would mean reading
 * a possibly streamed body twice before sending it.
 */
const unsignedPayload = 'UNSIGNED-PAYLOAD'

export type S3RequestMethod = 'DELETE' | 'GET' | 'HEAD' | 'PUT'

export type S3ClientConfig = {
  readonly accessKeyId: string
  readonly bucket: string
  readonly endpoint: string
  readonly region: string
  readonly secretAccessKey: string
}

export type S3PresignOptions = {
  /** Sent back as `content-disposition` when the object is fetched. */
  readonly contentDisposition?: string
  readonly expiresIn: number
  readonly method: S3RequestMethod
  /** Injection point for deterministic signatures in tests. */
  readonly now?: Date
}

export type S3ObjectStat = {
  readonly etag: string
  readonly lastModified: Date
  readonly size: number
  readonly type: string
}

/*
 * `encodeURIComponent` leaves the RFC 3986 sub-delimiters `!'()*` alone; AWS
 * canonicalization percent-encodes every character outside the unreserved set,
 * so a key or filename containing one would sign to a different string than
 * the one the gateway reconstructs.
 */
const encodeRfc3986 = (value: string): string =>
  encodeURIComponent(value).replace(
    /[!'()*]/gu,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  )

const encodePath = (path: string): string =>
  path.split('/').map(encodeRfc3986).join('/')

const hmac = (key: Buffer | string, value: string): Buffer =>
  createHmac('sha256', key).update(value, 'utf8').digest()

const sha256Hex = (value: string): string =>
  createHash('sha256').update(value, 'utf8').digest('hex')

/** `2026-08-08T09:41:12.482Z` becomes `20260808T094112Z`. */
const toAmazonTimestamp = (moment: Date): string =>
  moment.toISOString().replace(/[-:]|\.\d{3}/gu, '')

const parseObjectSize = (value: string | null): number => {
  const size = Number(value)
  if (!Number.isSafeInteger(size) || size < 0) {
    throw new StorageError(
      'OBJECT_STORE_REQUEST_FAILED',
      'Object storage returned an unusable content length.',
    )
  }

  return size
}

const parseLastModified = (value: string | null): Date => {
  const lastModified = new Date(value ?? Number.NaN)
  if (Number.isNaN(lastModified.getTime())) {
    throw new StorageError(
      'OBJECT_STORE_REQUEST_FAILED',
      'Object storage returned an unusable modification time.',
    )
  }

  return lastModified
}

export class S3Client {
  readonly #accessKeyId: string
  readonly #basePath: string
  readonly #origin: string
  readonly #region: string
  readonly #secretAccessKey: string

  constructor(config: S3ClientConfig) {
    let endpoint: URL
    try {
      endpoint = new URL(config.endpoint)
    } catch {
      throw new StorageError(
        'CONFIGURATION_INVALID',
        'Object storage endpoint must be an absolute HTTP URL.',
      )
    }

    this.#origin = endpoint.origin
    this.#basePath = `${endpoint.pathname.replace(/\/+$/u, '')}/${config.bucket}`
    this.#accessKeyId = config.accessKeyId
    this.#secretAccessKey = config.secretAccessKey
    this.#region = config.region
  }

  presign(key: string, options: S3PresignOptions): string {
    const timestamp = toAmazonTimestamp(options.now ?? new Date())
    const scope = `${timestamp.slice(0, 8)}/${this.#region}/${signingService}/aws4_request`
    const host = new URL(this.#origin).host
    const canonicalUri = encodePath(`${this.#basePath}/${key}`)

    const parameters: [string, string][] = [
      ['X-Amz-Algorithm', signingAlgorithm],
      ['X-Amz-Credential', `${this.#accessKeyId}/${scope}`],
      ['X-Amz-Date', timestamp],
      ['X-Amz-Expires', String(options.expiresIn)],
      ['X-Amz-SignedHeaders', 'host'],
      ...(options.contentDisposition
        ? ([
            ['response-content-disposition', options.contentDisposition],
          ] satisfies [string, string][])
        : []),
    ]
    const canonicalQuery = parameters
      .map(
        ([name, value]) => [encodeRfc3986(name), encodeRfc3986(value)] as const,
      )
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([name, value]) => `${name}=${value}`)
      .join('&')

    const canonicalRequest = [
      options.method,
      canonicalUri,
      canonicalQuery,
      `host:${host}\n`,
      'host',
      unsignedPayload,
    ].join('\n')
    const stringToSign = [
      signingAlgorithm,
      timestamp,
      scope,
      sha256Hex(canonicalRequest),
    ].join('\n')

    const signature = createHmac('sha256', this.#signingKey(timestamp))
      .update(stringToSign, 'utf8')
      .digest('hex')

    return `${this.#origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`
  }

  async exists(key: string): Promise<boolean> {
    const response = await this.#head(key)
    if (response.status === 404 || response.status === 403) {
      return false
    }
    if (!response.ok) {
      throw new StorageError(
        'OBJECT_STORE_REQUEST_FAILED',
        `Object storage answered the existence check with HTTP ${response.status}.`,
      )
    }

    return true
  }

  async stat(key: string): Promise<S3ObjectStat> {
    const response = await this.#head(key)
    if (!response.ok) {
      throw new StorageError(
        'OBJECT_STORE_REQUEST_FAILED',
        `Object storage answered the stat request with HTTP ${response.status}.`,
      )
    }

    return {
      size: parseObjectSize(response.headers.get('content-length')),
      lastModified: parseLastModified(response.headers.get('last-modified')),
      etag: (response.headers.get('etag') ?? '').replace(/^"|"$/gu, ''),
      type: response.headers.get('content-type') ?? 'application/octet-stream',
    }
  }

  async #head(key: string): Promise<Response> {
    const response = await fetch(
      this.presign(key, { method: 'HEAD', expiresIn: 60 }),
      { method: 'HEAD' },
    )
    await response.body?.cancel()
    return response
  }

  #signingKey(timestamp: string): Buffer {
    return hmac(
      hmac(
        hmac(
          hmac(`AWS4${this.#secretAccessKey}`, timestamp.slice(0, 8)),
          this.#region,
        ),
        signingService,
      ),
      'aws4_request',
    )
  }
}
