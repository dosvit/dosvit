import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { platformFeatureManagementPermission } from '@dosvit/contracts/platform'
import {
  readFeatureRecords,
  writeArchive,
} from '@dosvit/legacy-migration/municipality-archive'
import { describe, expect, it, vi } from 'vitest'
import type { Context } from '../context'
import { municipalityImportResponse } from './http'
import type { MunicipalityImport } from './service'

function required<T>(value: T | null | undefined): T {
  if (!value) throw new Error('Missing test fixture')
  return value
}
const key = 'test-community'
const report = {
  features: 1,
  records: 1,
  files: 0,
  unavailable: 0,
  unlinkedDocumentFiles: 0,
  omissions: [],
  retained: [],
}
function context(apply: MunicipalityImport): Context {
  return {
    municipality: { id: randomUUID(), key, organizationId: 'tenant' },
    actor: {
      actorId: randomUUID(),
      organizationId: 'tenant',
      scopes: [platformFeatureManagementPermission],
    },
    importMunicipality: apply,
  } as unknown as Context
}
async function archive(
  records: unknown = { Document: [{ id: 'one', title: 'Рішення' }] },
) {
  const dir = await mkdtemp(join(tmpdir(), 'test-municipality-'))
  try {
    const path = join(dir, 'test.tar')
    await mkdir(join(dir, 'features/documents'), { recursive: true })
    await writeFile(
      join(dir, 'features/documents/data.json'),
      JSON.stringify({
        format: 'dosvit-municipality-feature-data/v1',
        feature: 'documents',
        sourceVersion: 'v1',
        records,
      }),
    )
    await writeArchive(dir, path, {
      format: 'dosvit-municipality-transfer/v1',
      municipalityKey: key,
      municipalityId: randomUUID(),
      capturedAt: new Date().toISOString(),
      core: false,
      features: [
        {
          feature: 'documents',
          version: 'v1',
          database: 'legacy',
          native: false,
          decisions: false,
          snapshot: false,
          data: true,
          objects: [],
        },
      ],
    })
    return new Uint8Array(await readFile(path))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function post(
  ctx: Context,
  bytes: Uint8Array,
  start = 0,
  end = bytes.length,
  id?: string,
) {
  const headers = new Headers({
    'Content-Type': 'application/x-tar',
    'X-Dosvit-Import': 'replace',
    'Content-Range': `bytes ${start}-${end - 1}/${bytes.length}`,
  })
  if (id) headers.set('X-Dosvit-Upload', id)
  return municipalityImportResponse(
    new Request('https://admin.test/rpc/municipality-import', {
      method: 'POST',
      headers,
      body: bytes.slice(start, end),
    }),
    ctx,
  )
}
describe('municipality archive upload', () => {
  it('checks permissions and declared sizes before accepting any bytes', async () => {
    const ctx = context(vi.fn())
    const bytes = new Uint8Array(1024)
    expect((await post({ ...ctx, actor: null }, bytes)).status).toBe(401)
    expect(
      (
        await post(
          { ...ctx, actor: { ...required(ctx.actor), scopes: [] } },
          bytes,
        )
      ).status,
    ).toBe(403)
    expect(
      (
        await post(
          {
            ...ctx,
            actor: { ...required(ctx.actor), organizationId: 'other' },
          },
          bytes,
        )
      ).status,
    ).toBe(403)
    expect((await post(ctx, new Uint8Array(8 * 1024 ** 2 + 1))).status).toBe(
      413,
    )
    const partial = await post(ctx, bytes, 0, 900)
    expect(partial.status).toBe(202)
    const { id } = await partial.json()
    const cancel = await municipalityImportResponse(
      new Request('https://admin.test/rpc/municipality-import', {
        method: 'DELETE',
        headers: { 'x-dosvit-upload': id, 'x-dosvit-import': 'replace' },
      }),
      ctx,
    )
    expect(cancel.status).toBe(204)
  })
  it('persists ordered parts, binds the session to one user and cleans up after applying', async () => {
    const bytes = await archive()
    let work = ''
    const ctx = context(async (dir, manifest) => {
      work = dir
      expect(existsSync(join(dir, 'upload.tar'))).toBe(false)
      const rows = []
      for await (const batch of readFeatureRecords(
        dir,
        required(manifest.features[0]),
      ))
        rows.push(...batch)
      expect(rows).toEqual([
        {
          ordinal: 0,
          collection: 'Document',
          value: { id: 'one', title: 'Рішення' },
        },
      ])
      return report
    })
    const first = await post(ctx, bytes, 0, 777)
    expect(first.status).toBe(202)
    const { id, offset } = await first.json()
    expect(offset).toBe(777)
    expect((await post(ctx, bytes, offset + 1, bytes.length, id)).status).toBe(
      409,
    )
    expect((await post(ctx, bytes, offset, bytes.length, 'wrong')).status).toBe(
      409,
    )
    expect(
      (
        await post(
          { ...ctx, actor: { ...required(ctx.actor), actorId: randomUUID() } },
          bytes,
          offset,
          bytes.length,
          id,
        )
      ).status,
    ).toBe(409)
    const reply = await post(ctx, bytes, offset, bytes.length, id)
    expect(await reply.text()).toContain('"stage":"complete"')
    expect(work).toBeTruthy()
    expect(existsSync(work)).toBe(false)
  })
  it('rejects another municipality and a truncated TAR before applying', async () => {
    const apply = vi.fn()
    const ctx = context(apply)
    const bytes = await archive()
    const wrong = await post(
      { ...ctx, municipality: { ...ctx.municipality, key: 'other' } },
      bytes,
    )
    expect(await wrong.text()).toContain('іншій громаді')
    const bad = await post(ctx, bytes.slice(0, -1))
    expect(await bad.text()).toContain('"stage":"error"')
    expect(apply).not.toHaveBeenCalled()
  })
  it('discards a malformed collection and allows a subsequent upload', async () => {
    let work = ''
    const ctx = context(async (dir, manifest) => {
      work = dir
      for await (const rows of readFeatureRecords(
        dir,
        required(manifest.features[0]),
      ))
        expect(rows.length).toBeGreaterThan(0)
      return report
    })
    const bad = await post(ctx, await archive({ Document: {} }))
    expect(await bad.text()).toContain('Пошкоджені дані модуля')
    expect(existsSync(work)).toBe(false)
    expect(await (await post(ctx, await archive())).text()).toContain(
      '"stage":"complete"',
    )
  })
  it('reads records across UTF-8 and buffer boundaries in bounded batches', async () => {
    const entries = Array.from({ length: 1500 }, (_, i) => ({
      id: String(i),
      title: `Рішення ради № ${i}`,
      translations: [{ lang: 'uk', title: 'Текст' }],
    }))
    let batches = 0
    let count = 0
    const ctx = context(async (directory, manifest) => {
      for await (const rows of readFeatureRecords(
        directory,
        required(manifest.features[0]),
      )) {
        batches++
        for (const record of rows) {
          expect(record.ordinal).toBe(count)
          expect(record.value).toEqual(entries[count++])
        }
      }
      return { ...report, records: count }
    })
    const reply = await post(ctx, await archive({ Document: entries }))
    expect(await reply.text()).toContain('"stage":"complete"')
    expect(batches).toBeGreaterThan(1)
    expect(count).toBe(entries.length)
  })
  it('stops on a premature TAR end marker before processing padding', async () => {
    const apply = vi.fn()
    const ctx = context(apply)
    const padded = new Uint8Array(1024 * 1024)
    padded.set(await archive())
    const response = await post(ctx, padded)
    expect(await response.text()).toContain('"stage":"error"')
    expect(apply).not.toHaveBeenCalled()
  })
})
