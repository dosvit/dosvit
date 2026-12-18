import { createHash } from 'node:crypto'

import { z } from 'zod'

import type { MunicipalityCandidateObjectConditionalDeleteClient } from './municipality-candidate-object-reset'
import {
  createBunLegacyS3BucketClient,
  type LegacyS3BucketClient,
} from './s3-object-transfer/s3-bucket-client'
import type { LegacyS3Connection } from './s3-object-transfer/s3-object-transfer-config'

type S3Method = 'DELETE' | 'GET' | 'HEAD'

export type MunicipalityCandidateConditionalS3Transport = {
  readonly request: (
    objectKey: string,
    method: S3Method,
    headers?: Readonly<Record<string, string>>,
    signal?: AbortSignal,
  ) => Promise<Response>
}

const deletionInputSchema = z
  .object({
    objectKey: z.string().min(1).max(1_024),
    byteSize: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    sha256: z.string().regex(/^[a-f0-9]{64}$/u),
  })
  .strict()

const probeInputSchema = z
  .object({ probeKey: z.string().min(1).max(1_024) })
  .strict()

const cancelBody = async (response: Response): Promise<void> => {
  await response.body?.cancel().catch(() => undefined)
}

const hasControlCharacter = (value: string): boolean =>
  [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return codePoint <= 31 || codePoint === 127
  })

const etag = (response: Response): string => {
  const value = response.headers.get('etag')?.trim()
  if (
    !value ||
    value.length > 256 ||
    hasControlCharacter(value) ||
    value.startsWith('W/')
  ) {
    throw new Error('S3 GET omitted a usable strong ETag')
  }
  return value
}

const contentLength = (response: Response): number => {
  const raw = response.headers.get('content-length')
  const value = raw === null ? Number.NaN : Number(raw)
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('S3 response returned an invalid content length')
  }
  return value
}

const readAtMost = async (
  response: Response,
  maximumBytes: number,
): Promise<Uint8Array | null> => {
  const declared = response.headers.get('content-length')
  if (declared !== null) {
    const byteSize = Number(declared)
    if (!Number.isSafeInteger(byteSize) || byteSize < 0) {
      await cancelBody(response)
      throw new Error('S3 GET returned an invalid content length')
    }
    if (byteSize > maximumBytes) {
      await cancelBody(response)
      return null
    }
  }
  if (!response.body) return new Uint8Array()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let byteSize = 0
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) break
    byteSize += chunk.value.byteLength
    if (byteSize > maximumBytes) {
      await reader.cancel()
      return null
    }
    chunks.push(chunk.value)
  }
  const bytes = new Uint8Array(byteSize)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

const createTransport = (
  input: LegacyS3Connection & {
    readonly bucket: string
    readonly operationTimeoutMs: number
  },
): MunicipalityCandidateConditionalS3Transport => {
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
    throw new Error('Conditional S3 client initialization failed')
  }
  return {
    request: async (objectKey, method, headers, signal) => {
      try {
        const timeoutSignal = AbortSignal.timeout(input.operationTimeoutMs)
        return await fetch(
          client.presign(objectKey, { method, expiresIn: 60 }),
          {
            method,
            headers,
            signal: signal
              ? AbortSignal.any([signal, timeoutSignal])
              : timeoutSignal,
          },
        )
      } catch {
        throw new Error(`Conditional S3 ${method} request failed`)
      }
    },
  }
}

const changedStatus = (status: number): boolean =>
  status === 409 || status === 412

const wrongEtag = (actual: string): string =>
  actual === '"00000000000000000000000000000000"'
    ? '"11111111111111111111111111111111"'
    : '"00000000000000000000000000000000"'

/**
 * Adds server-enforced DeleteObject If-Match to the normal Bun S3 client.
 * The capability probe is destructive only to its dedicated probe object and
 * fails closed when an S3-compatible endpoint ignores conditional deletion.
 */
export const createMunicipalityCandidateObjectConditionalS3Client = (
  input: LegacyS3Connection & {
    readonly bucket: string
    readonly operationTimeoutMs: number
  },
  dependencies: {
    readonly baseClient?: LegacyS3BucketClient
    readonly transport?: MunicipalityCandidateConditionalS3Transport
  } = {},
): MunicipalityCandidateObjectConditionalDeleteClient => {
  const base = dependencies.baseClient ?? createBunLegacyS3BucketClient(input)
  const transport = dependencies.transport ?? createTransport(input)

  const deleteWithEtag = async (
    objectKey: string,
    expectedEtag: string,
    signal?: AbortSignal,
  ): Promise<Response> =>
    transport.request(objectKey, 'DELETE', { 'if-match': expectedEtag }, signal)

  const readSnapshot = async (
    objectKey: string,
    maximumBytes: number,
    signal?: AbortSignal,
  ): Promise<
    | { readonly kind: 'missing' }
    | { readonly kind: 'oversized' }
    | {
        readonly kind: 'present'
        readonly bytes: Uint8Array
        readonly etag: string
      }
  > => {
    const response = await transport.request(
      objectKey,
      'GET',
      undefined,
      signal,
    )
    if (response.status === 404) {
      await cancelBody(response)
      return { kind: 'missing' }
    }
    if (!response.ok) {
      const status = response.status
      await cancelBody(response)
      throw new Error(`Conditional S3 GET failed with HTTP ${status}`)
    }
    const snapshotEtag = etag(response)
    const bytes = await readAtMost(response, maximumBytes)
    return bytes
      ? { kind: 'present', bytes, etag: snapshotEtag }
      : { kind: 'oversized' }
  }

  const headSnapshot = async (
    objectKey: string,
    signal?: AbortSignal,
  ): Promise<{ readonly byteSize: number; readonly etag: string } | null> => {
    const response = await transport.request(
      objectKey,
      'HEAD',
      undefined,
      signal,
    )
    if (response.status === 404) {
      await cancelBody(response)
      return null
    }
    if (!response.ok) {
      const status = response.status
      await cancelBody(response)
      throw new Error(`Conditional S3 HEAD failed with HTTP ${status}`)
    }
    const result = { byteSize: contentLength(response), etag: etag(response) }
    await cancelBody(response)
    return result
  }

  const readStable = async (
    objectKey: string,
    maximumBytes: number,
    signal?: AbortSignal,
  ): Promise<{ readonly bytes: Uint8Array; readonly etag: string } | null> => {
    const snapshot = await readSnapshot(objectKey, maximumBytes, signal)
    if (snapshot.kind === 'missing') return null
    if (snapshot.kind === 'oversized') {
      throw new Error('Candidate S3 object exceeds its reviewed byte bound')
    }
    const confirmation = await headSnapshot(objectKey, signal)
    if (
      !confirmation ||
      confirmation.etag !== snapshot.etag ||
      confirmation.byteSize !== snapshot.bytes.byteLength
    ) {
      throw new Error('Candidate S3 object changed between GET and HEAD')
    }
    return { bytes: snapshot.bytes, etag: snapshot.etag }
  }

  const cleanupProbe = async (probeKey: string): Promise<void> => {
    const snapshot = await readSnapshot(probeKey, 1_024)
    if (snapshot.kind === 'missing') return
    if (snapshot.kind === 'oversized') {
      throw new Error('Conditional S3 capability probe cleanup found drift')
    }
    const response = await deleteWithEtag(probeKey, snapshot.etag)
    const status = response.status
    const succeeded = response.ok || status === 404
    await cancelBody(response)
    if (!succeeded || (await headSnapshot(probeKey)) !== null) {
      throw new Error(
        `Conditional S3 capability probe cleanup failed (HTTP ${status})`,
      )
    }
  }

  return {
    head: base.head,
    listPage: base.listPage,
    read: base.read,
    readStable,
    assertConditionalDeleteSupported: async (rawInput) => {
      const { signal, ...payload } = rawInput
      const { probeKey } = probeInputSchema.parse(payload)
      if ((await headSnapshot(probeKey, signal)) !== null) {
        throw new Error('Conditional S3 capability probe key is not empty')
      }
      const probeBytes = new TextEncoder().encode(
        'dosvit-delete-object-if-match-capability-v1',
      )
      await base.put(probeKey, probeBytes, 'application/octet-stream')
      try {
        const snapshot = await readStable(
          probeKey,
          probeBytes.byteLength,
          signal,
        )
        if (!snapshot) {
          throw new Error('Conditional S3 capability probe was not readable')
        }
        const refused = await deleteWithEtag(
          probeKey,
          wrongEtag(snapshot.etag),
          signal,
        )
        const refusedStatus = refused.status
        await cancelBody(refused)
        if (!changedStatus(refusedStatus)) {
          throw new Error(
            `S3 endpoint does not prove DeleteObject If-Match support (HTTP ${refusedStatus})`,
          )
        }
        if ((await headSnapshot(probeKey, signal)) === null) {
          throw new Error(
            'S3 endpoint deleted a capability probe after refusing If-Match',
          )
        }
        const deleted = await deleteWithEtag(probeKey, snapshot.etag, signal)
        const deletedStatus = deleted.status
        const deletedSuccessfully = deleted.ok
        await cancelBody(deleted)
        if (
          !deletedSuccessfully ||
          (await headSnapshot(probeKey, signal)) !== null
        ) {
          throw new Error(
            `S3 endpoint did not honor matching DeleteObject If-Match (HTTP ${deletedStatus})`,
          )
        }
      } finally {
        await cleanupProbe(probeKey)
      }
    },
    deleteIfUnchanged: async (rawInput) => {
      const { signal, ...payload } = rawInput
      const input = deletionInputSchema.parse(payload)
      const maximumBytes =
        input.byteSize === Number.MAX_SAFE_INTEGER
          ? input.byteSize
          : input.byteSize + 1
      const snapshot = await readSnapshot(input.objectKey, maximumBytes, signal)
      if (snapshot.kind === 'missing') return 'missing'
      if (
        snapshot.kind === 'oversized' ||
        snapshot.bytes.byteLength !== input.byteSize ||
        createHash('sha256').update(snapshot.bytes).digest('hex') !==
          input.sha256
      ) {
        return 'changed'
      }
      const response = await deleteWithEtag(
        input.objectKey,
        snapshot.etag,
        signal,
      )
      const status = response.status
      const succeeded = response.ok
      await cancelBody(response)
      if (status === 404) return 'missing'
      if (changedStatus(status)) return 'changed'
      if (!succeeded) {
        throw new Error(`Conditional S3 DELETE failed with HTTP ${status}`)
      }
      return 'deleted'
    },
  }
}
