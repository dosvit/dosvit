import { lstat, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPublicStorageReader } from './public-storage'

const reader = createPublicStorageReader('test-hromada', 'documents', {
  maxObjectBytes: 8,
  operationTimeoutMs: 1000,
})
const document = { storageArea: 'documents', objectKey: 'documents/report.pdf' }

let directory: string
let path: string
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'dosvit-public-storage-'))
  path = join(directory, 'report.pdf')
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(directory, { recursive: true, force: true })
})

it('rejects an HTML page returned in place of a document', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response('<html>', {
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }),
    ),
  )
  await expect(reader.read(document, path)).rejects.toThrow(
    'returned a web page',
  )
})

it('bounds the body even when the public route omits Content-Length', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response('over limit', {
          headers: { 'content-type': 'application/pdf' },
        }),
    ),
  )
  await expect(reader.read(document, path)).rejects.toThrow(
    'exceeds the 8-byte limit',
  )
  await expect(lstat(path)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('reports the exact file and declared size over the limit', async () => {
  const fetch = vi.fn(
    async () =>
      new Response('', { headers: { 'content-length': '289618897' } }),
  )
  vi.stubGlobal('fetch', fetch)
  await expect(reader.read(document, path)).rejects.toThrow(
    'Attachment is 289618897 bytes and exceeds the 8-byte limit for documents attachment "documents/report.pdf"',
  )
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('retries a truncated download and saves only the complete response', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response('pdf', { headers: { 'content-length': '5' } }),
    )
    .mockResolvedValueOnce(
      new Response('pdf!!', { headers: { 'content-length': '5' } }),
    )
  vi.stubGlobal('fetch', fetch)
  await expect(reader.read(document, path)).resolves.toMatchObject({
    byteSize: 5,
  })
  expect(await readFile(path, 'utf8')).toBe('pdf!!')
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('refuses to resolve an object key outside the legacy app path', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await expect(
    reader.read({ ...document, objectKey: '../users/file.pdf' }, path),
  ).rejects.toThrow('outside the public storage path')
  expect(fetch).not.toHaveBeenCalled()
})
