import { createHash } from 'node:crypto'
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import {
  createExportAttachmentStore,
  downloadAttachments,
} from './export-attachment-store'
import { objectCoordinateKey, sha256 } from './transfer-model'

const fixtureDownload = (id: number) => ({
  storageArea: 'documents',
  objectKey: `${id}.pdf`,
  byteSize: 1,
  sha256: '0'.repeat(64),
})

it('keeps the inventory order when later downloads finish first', async () => {
  const slow = Promise.withResolvers<ReturnType<typeof fixtureDownload>>()
  const download = vi.fn((id: number) =>
    id === 1 ? slow.promise : Promise.resolve(fixtureDownload(id)),
  )
  const pending = downloadAttachments([1, 2, 3], 2, download)
  await vi.waitFor(() => expect(download).toHaveBeenLastCalledWith(3))
  slow.resolve(fixtureDownload(1))
  await expect(pending).resolves.toEqual([1, 2, 3].map(fixtureDownload))
})

it('waits for in-flight attachments after a download fails', async () => {
  const slow = Promise.withResolvers<ReturnType<typeof fixtureDownload>>()
  const download = vi.fn((id: number) =>
    id === 1 ? Promise.reject(new Error('Download failed')) : slow.promise,
  )
  const finished = vi.fn()
  const pending = downloadAttachments([1, 2, 3], 2, download).catch(finished)
  await Promise.resolve()
  expect(finished).not.toHaveBeenCalled()
  slow.resolve(fixtureDownload(2))
  await pending
  expect(finished).toHaveBeenCalledWith(new Error('Download failed'))
  expect(download.mock.calls).toEqual([[1], [2]])
})

it('verifies legacy saved bytes and reuses completed downloads on the next attempt', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dosvit-saved-downloads-'))
  const feature = 'documents'
  const previous = join(directory, 'objects', feature)
  const object = {
    storageArea: feature,
    objectKey: 'first/report.pdf',
    filename: 'report.pdf',
  }
  const next = { ...object, objectKey: 'second/report.pdf' }
  try {
    await mkdir(join(directory, 'features', feature), { recursive: true })
    await mkdir(previous, { recursive: true })
    await writeFile(join(previous, 'report.pdf'), 'saved report')
    const head = vi.fn(async () => ({
      md5: createHash('md5').update('saved report').digest('hex'),
      byteSize: 12,
    }))
    const store = await createExportAttachmentStore(directory, feature, 100, [
      object,
      next,
    ])
    const fail = vi.fn(async (path: string) => {
      await writeFile(path, 'partial')
      throw new Error('connection closed')
    })
    const original = await store.archive(object, undefined, head, fail)
    expect(fail).not.toHaveBeenCalled()
    expect(original.archivePath).toBe(
      'features/documents/attachments/report.pdf',
    )
    await expect(
      store.archive(next, undefined, undefined, fail),
    ).rejects.toThrow('connection closed')
    const resumed = await createExportAttachmentStore(directory, feature, 100, [
      object,
      next,
    ])
    const fetch = vi.fn(async (path: string) => {
      await writeFile(path, 'second report', { flag: 'wx' })
      return { byteSize: 13, sha256: sha256('second report') }
    })
    const saved = await resumed.archive(object, undefined, undefined, fetch)
    expect(saved).toEqual(original)
    const second = await resumed.archive(next, undefined, undefined, fetch)
    expect(second.archivePath).toBe(
      'features/documents/attachments/report-2.pdf',
    )
    expect(
      await readFile(join(directory, second.archivePath ?? ''), 'utf8'),
    ).toBe('second report')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(
      (await lstat(join(directory, original.archivePath ?? ''))).nlink,
    ).toBe(2)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

it('renames cached downloads in place with stable, readable names for collisions', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dosvit-cache-names-'))
  const feature = 'documents'
  const old = join(directory, 'features', feature, 'downloads')
  const objects = ['one', 'two'].map((folder) => ({
    storageArea: feature,
    objectKey: `${folder}/Рішення.pdf`,
    filename: 'Рішення.pdf',
  }))
  try {
    await mkdir(old, { recursive: true })
    for (const object of objects) {
      await writeFile(
        join(old, sha256(objectCoordinateKey(object))),
        object.objectKey,
      )
    }
    const store = await createExportAttachmentStore(
      directory,
      feature,
      100,
      objects,
    )
    const download = vi.fn()
    for (const object of objects) {
      const archived = await store.archive(
        object,
        undefined,
        undefined,
        download,
      )
      expect(
        await readFile(join(directory, archived.archivePath ?? ''), 'utf8'),
      ).toBe(object.objectKey)
    }
    expect(download).not.toHaveBeenCalled()
    await expect(lstat(old)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(lstat(join(directory, 'objects'))).rejects.toMatchObject({
      code: 'ENOENT',
    })
    expect(
      (
        await readdir(join(directory, 'features', feature, 'attachments'))
      ).sort(),
    ).toEqual(['Рішення-2.pdf', 'Рішення.pdf'])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
