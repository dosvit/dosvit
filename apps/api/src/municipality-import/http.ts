import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { platformFeatureManagementPermission } from '@dosvit/contracts/platform'
import {
  InvalidImport,
  maximumTarBytes,
  verifyMunicipalityArchive,
} from '@dosvit/legacy-migration/municipality-archive'
import type { Context } from '../context'
import type { MunicipalityImport } from './service'

const maximumPart = 8 * 1024 ** 2
const expiryMs = 10 * 60 * 1000
type Upload = {
  id: string
  actor: string
  directory: string
  size: number
  offset: number
  busy: boolean
  expiry?: ReturnType<typeof setTimeout>
}
const uploads = new Map<string, Upload>()

async function removeUpload(tenant: string, upload: Upload) {
  if (uploads.get(tenant) !== upload) return
  uploads.delete(tenant)
  clearTimeout(upload.expiry)
  await rm(upload.directory, {
    recursive: true,
    force: true,
    maxRetries: 3,
  }).catch((error) => {
    console.error('municipality.import.cleanup.failed', {
      tenant,
      code: error.code,
    })
  })
}

async function* chunks(stream: ReadableStream<Uint8Array>, length: number) {
  const reader = stream.getReader()
  let bytes = 0
  while (true) {
    const part = await reader.read()
    if (part.done) break
    bytes += part.value.byteLength
    if (bytes > length) throw new InvalidImport('Завелика частина архіву.')
    yield part.value
  }
  if (bytes !== length) throw new InvalidImport('Завантаження перервано.')
}

function processUpload(
  upload: Upload,
  context: Context,
  apply: MunicipalityImport,
) {
  let disconnected = false
  async function run(controller: ReadableStreamDefaultController<Uint8Array>) {
    const send = (data: object) => {
      if (!disconnected)
        controller.enqueue(
          new TextEncoder().encode(`${JSON.stringify(data)}\n`),
        )
    }
    const heartbeat = setInterval(() => send({ heartbeat: true }), 5000)
    let outcome: object
    try {
      send({ stage: 'verify' })
      const manifest = await verifyMunicipalityArchive(
        upload.directory,
        context.municipality.key,
      )
      const result = await apply(upload.directory, manifest, send)
      outcome = { stage: 'complete', ...result }
    } catch (error) {
      const failure = error as NodeJS.ErrnoException
      // Drizzle wraps the PostgreSQL error. Preserve its diagnostic fields
      // without logging the SQL statement, parameters or source records.
      const cause = failure?.cause as
        | { code?: string; constraint?: string }
        | undefined
      const code = failure?.code ?? cause?.code
      console.error('municipality.import.failed', {
        requestId: context.requestId,
        code,
        constraint: cause?.constraint,
        name: (error as Error)?.name,
      })
      outcome = {
        stage: 'error',
        message:
          error instanceof InvalidImport
            ? error.message
            : code === 'ENOSPC'
              ? 'На сервері бракує місця для розпакування архіву.'
              : 'Не вдалося завершити імпорт. Код запиту для підтримки: ' +
                context.requestId,
      }
    } finally {
      await removeUpload(context.municipality.id, upload)
      clearInterval(heartbeat)
    }
    send(outcome)
    if (!disconnected) controller.close()
  }
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      // Returning the import promise from start blocks readers on Bun.
      void run(controller).catch((error) => controller.error(error))
    },
    cancel() {
      disconnected = true
    },
  })
  return new Response(stream, {
    headers: {
      'content-type': 'application/x-ndjson',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
    },
  })
}

export async function municipalityImportResponse(
  request: Request,
  context: Context,
) {
  const { actor, municipality, importMunicipality } = context
  if (!actor) return new Response(null, { status: 401 })
  if (
    !municipality.organizationId ||
    actor.organizationId !== municipality.organizationId ||
    !actor.scopes.includes(platformFeatureManagementPermission)
  )
    return new Response(null, { status: 403 })
  if (!importMunicipality) return new Response(null, { status: 503 })
  const tenant = municipality.id
  let upload = uploads.get(tenant)
  const id = request.headers.get('x-dosvit-upload')
  if (request.headers.get('x-dosvit-import') !== 'replace')
    return new Response(null, { status: 400 })
  if (request.method === 'DELETE') {
    if (
      upload &&
      upload.id === id &&
      upload.actor === actor.actorId &&
      !upload.busy
    )
      await removeUpload(tenant, upload)
    return new Response(null, { status: 204 })
  }
  const range = /^bytes (\d+)-(\d+)\/(\d+)$/u.exec(
    request.headers.get('content-range') ?? '',
  )
  const body = request.body
  if (
    request.method !== 'POST' ||
    request.headers.get('content-type') !== 'application/x-tar' ||
    !body ||
    !range
  )
    return new Response(null, { status: 400 })
  const start = Number(range[1])
  const end = Number(range[2])
  const size = Number(range[3])
  const length = end - start + 1
  if (size > maximumTarBytes || length > maximumPart)
    return new Response(null, { status: 413 })
  if (size < 1024 || end >= size || length < 1 || !Number.isSafeInteger(size))
    return new Response(null, { status: 400 })
  if (!upload && start === 0 && !id) {
    const directory = await mkdtemp(join(tmpdir(), 'dosvit-upload-'))
    if (uploads.has(tenant)) {
      await rm(directory, { recursive: true, force: true })
      return new Response(null, { status: 409 })
    }
    upload = {
      id: randomUUID(),
      actor: actor.actorId,
      directory,
      size,
      offset: 0,
      busy: false,
    }
    uploads.set(tenant, upload)
  } else if (
    !upload ||
    id !== upload.id ||
    upload.actor !== actor.actorId ||
    upload.busy ||
    size !== upload.size ||
    start !== upload.offset
  ) {
    return new Response(null, { status: 409 })
  }
  const current = upload
  current.busy = true
  clearTimeout(current.expiry)
  try {
    const path = join(current.directory, 'upload.tar')
    await pipeline(
      chunks(body, length),
      createWriteStream(path, { flags: start === 0 ? 'wx' : 'a', mode: 0o600 }),
      { signal: AbortSignal.timeout(expiryMs) },
    )
    current.offset = end + 1
    if (current.offset === size)
      return processUpload(current, context, importMunicipality)
    current.busy = false
    current.expiry = setTimeout(
      () => void removeUpload(tenant, current),
      expiryMs,
    )
    current.expiry.unref()
    return Response.json(
      { id: current.id, offset: current.offset },
      { status: 202 },
    )
  } catch (error) {
    await removeUpload(tenant, current)
    return new Response(null, {
      status: (error as NodeJS.ErrnoException)?.code === 'ENOSPC' ? 507 : 400,
    })
  }
}
