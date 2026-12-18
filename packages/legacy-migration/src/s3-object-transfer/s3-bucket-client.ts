import type { LegacyS3Connection } from './s3-object-transfer-config'

export type LegacyS3ObjectHead = {
  readonly byteSize: number
  readonly mediaType: string | null
}

export type LegacyS3ListPage = {
  readonly items: readonly {
    readonly byteSize: number
    readonly objectKey: string
  }[]
  readonly nextCursor: string | null
}

export type LegacyS3BucketClient = {
  readonly delete: (objectKey: string) => Promise<void>
  readonly head: (objectKey: string) => Promise<LegacyS3ObjectHead | null>
  readonly listPage: (
    prefix: string,
    cursor: string | null,
  ) => Promise<LegacyS3ListPage>
  readonly put: (
    objectKey: string,
    bytes: Uint8Array,
    mediaType: string,
  ) => Promise<void>
  readonly read: (
    objectKey: string,
    maximumBytes: number,
  ) => Promise<Uint8Array | null>
}

export type LegacyS3BucketClientFactory = (
  input: LegacyS3Connection & {
    readonly bucket: string
    readonly operationTimeoutMs: number
  },
) => LegacyS3BucketClient

const integerHeader = (response: Response, name: string): number => {
  const raw = response.headers.get(name)
  if (raw === null || raw.trim() === '') {
    throw new Error('S3 response omitted its object length')
  }
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('S3 response returned an invalid object length')
  }
  return value
}

const cancelBody = async (response: Response): Promise<void> => {
  await response.body?.cancel()
}

const assertSuccess = async (
  response: Response,
  operation: string,
): Promise<void> => {
  if (response.ok) return
  await cancelBody(response)
  throw new Error(`S3 ${operation} failed with HTTP ${response.status}`)
}

export const readBoundedObjectBody = async (
  response: Response,
  maximumBytes: number,
): Promise<Uint8Array> => {
  const declaredLength = response.headers.get('content-length')
  if (
    declaredLength !== null &&
    integerHeader(response, 'content-length') > maximumBytes
  ) {
    await cancelBody(response)
    throw new Error('Object exceeds the configured byte limit')
  }
  if (!response.body) return new Uint8Array()

  const chunks: Uint8Array[] = []
  const reader = response.body.getReader()
  let byteSize = 0
  while (true) {
    const result = await reader.read()
    if (result.done) break
    byteSize += result.value.byteLength
    if (byteSize > maximumBytes) {
      await reader.cancel()
      throw new Error('Object exceeds the configured byte limit')
    }
    chunks.push(result.value)
  }
  const bytes = new Uint8Array(byteSize)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

const withinTimeout = async <Value>(
  promise: Promise<Value>,
  timeoutMs: number,
): Promise<Value> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error('S3 operation exceeded its timeout')),
      timeoutMs,
    )
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export const createBunLegacyS3BucketClient: LegacyS3BucketClientFactory = (
  input,
) => {
  let client: Bun.S3Client
  try {
    client = new Bun.S3Client({
      endpoint: input.endpoint,
      accessKeyId: input.accessKeyId,
      secretAccessKey: input.secretAccessKey,
      region: input.region,
      bucket: input.bucket,
      virtualHostedStyle: false,
    })
  } catch {
    throw new Error('S3 client initialization failed')
  }
  const request = async (
    objectKey: string,
    method: 'DELETE' | 'GET' | 'HEAD' | 'PUT',
    init?: Omit<RequestInit, 'method' | 'signal'>,
  ): Promise<Response> => {
    try {
      return await fetch(client.presign(objectKey, { method, expiresIn: 60 }), {
        ...init,
        method,
        signal: AbortSignal.timeout(input.operationTimeoutMs),
      })
    } catch {
      throw new Error(`S3 ${method} request failed`)
    }
  }

  return {
    head: async (objectKey) => {
      const response = await request(objectKey, 'HEAD')
      if (response.status === 404) return null
      await assertSuccess(response, 'HEAD')
      return {
        byteSize: integerHeader(response, 'content-length'),
        mediaType: response.headers.get('content-type'),
      }
    },
    read: async (objectKey, maximumBytes) => {
      const response = await request(objectKey, 'GET')
      if (response.status === 404) {
        await cancelBody(response)
        return null
      }
      await assertSuccess(response, 'GET')
      return readBoundedObjectBody(response, maximumBytes)
    },
    put: async (objectKey, bytes, mediaType) => {
      const response = await request(objectKey, 'PUT', {
        body: bytes,
        headers: {
          'content-length': String(bytes.byteLength),
          'content-type': mediaType,
        },
      })
      await assertSuccess(response, 'PUT')
      await cancelBody(response)
    },
    delete: async (objectKey) => {
      const response = await request(objectKey, 'DELETE')
      if (response.status !== 404) await assertSuccess(response, 'DELETE')
      await cancelBody(response)
    },
    listPage: async (prefix, cursor) => {
      let response: Awaited<ReturnType<typeof client.list>>
      try {
        response = await withinTimeout(
          client.list({
            prefix,
            maxKeys: 1_000,
            ...(cursor ? { continuationToken: cursor } : {}),
          }),
          input.operationTimeoutMs,
        )
      } catch {
        throw new Error('S3 LIST request failed')
      }
      const items = (response.contents ?? []).map((item) => {
        if (!Number.isSafeInteger(item.size) || (item.size ?? -1) < 0) {
          throw new Error('S3 LIST returned an invalid object length')
        }
        return { objectKey: item.key, byteSize: item.size as number }
      })
      if (response.isTruncated && !response.nextContinuationToken) {
        throw new Error('S3 LIST omitted a required continuation cursor')
      }
      return {
        items,
        nextCursor: response.isTruncated
          ? (response.nextContinuationToken ?? null)
          : null,
      }
    },
  }
}
