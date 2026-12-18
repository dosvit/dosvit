import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createMysql2SnapshotConnection } from '../mysql-source-collector/mysql2-connection'
import { writeSnapshotData } from './feature-data'
import { withMysqlSnapshot } from './mysql-snapshot'
import { writeRelationalSnapshot } from './relational-snapshot'

vi.mock('../mysql-source-collector/mysql2-connection', () => ({
  createMysql2SnapshotConnection: vi.fn(),
}))

describe('relational source export', () => {
  it('batches linked document files and exports type, session, and convocation links', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dosvit-document-files-'))
    const tables = {
      Document: ['id', 'session', 'convocation'],
      Attachment: ['id'],
      File: ['id', 'path', 'filename'],
      Type: ['id'],
      TypeTranslation: ['id', 'lang', 'title'],
      Session: ['id', 'title'],
      Convocation: ['id', 'title'],
      Sessions: ['id'],
      _DocumentToFile: ['A', 'B'],
      _DocumentAttachments: ['A', 'B'],
      _AttachmentToFile: ['A', 'B'],
      _DocumentType: ['A', 'B'],
      _TypeTranslations: ['A', 'B'],
      _DocumentSession: ['A', 'B'],
      _SessionConvocation: ['A', 'B'],
    }
    const columns = Object.entries(tables).flatMap(([tableName, fields]) =>
      fields.map((columnName) => ({
        tableName,
        columnName,
        dataType: 'varchar',
        engine: 'InnoDB',
      })),
    )
    const ids = Array.from({ length: 500 }, (_, index) => `document-${index}`)
    const reads: string[][] = []
    vi.mocked(createMysql2SnapshotConnection).mockResolvedValue({
      queryRows: async (sql) =>
        sql.includes('information_schema.COLUMNS') ? columns : [],
      streamRows: async function* (sql, parameters) {
        expect(sql).not.toContain('FROM `Sessions`')
        if (sql.includes('FROM `File`')) {
          expect(sql).toContain('WHERE `id` IN (?)')
          const fileIds = parameters[0] as string[]
          reads.push(fileIds)
          for (const id of fileIds)
            yield { id, path: `pdf/${id}.pdf`, filename: `${id}.pdf` }
        } else if (sql.includes('FROM `_DocumentToFile`')) {
          for (const id of ids) yield { A: id, B: `main-${id}` }
          yield { A: 'deleted-document', B: 'orphan-file' }
        } else if (sql.includes('FROM `_DocumentAttachments`')) {
          yield { A: 'attachment', B: ids[0] }
        } else if (sql.includes('FROM `_AttachmentToFile`')) {
          yield { A: 'attachment', B: 'attachment-file' }
        } else if (sql.includes('FROM `_DocumentType`')) {
          yield { A: ids[0], B: 'type-1' }
        } else if (sql.includes('FROM `_TypeTranslations`')) {
          yield { A: 'type-1', B: 'translation-1' }
        } else if (sql.includes('FROM `_DocumentSession`')) {
          yield { A: ids[0], B: 'session-1' }
        } else if (sql.includes('FROM `_SessionConvocation`')) {
          yield { A: 'convocation-1', B: 'session-1' }
        } else if (sql.includes('FROM `Type`')) {
          yield { id: 'type-1' }
        } else if (sql.includes('FROM `TypeTranslation`')) {
          yield { id: 'translation-1', lang: 'uk', title: 'Рішення' }
        } else if (sql.includes('FROM `Session`')) {
          yield { id: 'session-1', title: 'Позачергова сесія' }
        } else if (sql.includes('FROM `Convocation`')) {
          yield { id: 'convocation-1', title: 'VIII' }
        } else if (sql.includes('FROM `Document`')) {
          for (const [index, id] of ids.entries()) {
            yield index === 1 || index === 2
              ? { id, session: 7, convocation: ' IX ' }
              : { id, session: null, convocation: null }
          }
        } else if (sql.includes('FROM `Attachment`')) {
          yield { id: 'attachment' }
        }
      },
      close: async () => undefined,
    })
    try {
      const snapshot = join(directory, 'snapshot.ndjson')
      const files = await writeRelationalSnapshot(
        {
          host: '127.0.0.1',
          port: 3306,
          user: 'fixture',
          password: 'fixture',
          database: 'fictional_documents',
          connectTimeoutMs: 2_000,
          tls: { mode: 'disabled' },
        },
        'documents',
        snapshot,
      )
      expect(reads.map((batch) => batch.length)).toEqual([500, 1])
      expect(reads.flat()).not.toContain('orphan-file')
      const output = join(directory, 'data.json')
      const unavailable = files.find(
        ({ objectKey }) => objectKey === 'pdf/main-document-2.pdf',
      )
      if (!unavailable) throw new Error('Missing test attachment')
      await writeSnapshotData(
        output,
        snapshot,
        { feature: 'documents', version: '0.1.1-beta.26' },
        files
          .filter((file) => file !== unavailable)
          .map((file) => ({
            ...file,
            archivePath: `features/documents/attachments/${file.filename}`,
            byteSize: 1,
            sha256: 'a'.repeat(64),
          })),
        true,
        [
          {
            storageArea: unavailable.storageArea,
            objectKey: unavailable.objectKey,
            httpStatus: 403,
          },
        ],
      )
      const data = JSON.parse(await readFile(output, 'utf8'))
      expect(data).not.toHaveProperty('details')
      expect(data.records).not.toHaveProperty('File')
      expect(data.records.Document[0]).toMatchObject({
        id: ids[0],
        file: { path: `attachments/main-${ids[0]}.pdf` },
        attachments: [{ file: { path: 'attachments/attachment-file.pdf' } }],
        type: { id: 'type-1', title: 'Рішення' },
        sessionRel: { id: 'session-1', title: 'Позачергова сесія' },
        convocationRel: { id: 'convocation-1', title: 'VIII' },
      })
      expect(data.records.Document[0].type).not.toHaveProperty('documents')
      const second = data.records.Document.find(
        ({ id }: { id: string }) => id === ids[1],
      )
      const third = data.records.Document.find(
        ({ id }: { id: string }) => id === ids[2],
      )
      expect(second).toMatchObject({
        session: 7,
        convocation: ' IX ',
        sessionRel: { title: '7', number: 7, convocation: { title: 'IX' } },
        convocationRel: { title: 'IX' },
      })
      expect(third.sessionRel.id).toBe(second.sessionRel.id)
      expect(third.file).toMatchObject({
        filename: 'main-document-2.pdf',
        availability: 'unavailable',
        path: null,
        archivePath: null,
        httpStatus: 403,
      })
      expect(data.records.Session).toHaveLength(2)
      expect(data.records.Convocation).toHaveLength(2)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('reports the MySQL read failure even if disconnecting also fails', async () => {
    const cause = Object.assign(new Error('query text with private values'), {
      code: 'ER_BAD_FIELD_ERROR',
    })
    const close = vi.fn().mockRejectedValue(new Error('close failure'))
    vi.mocked(createMysql2SnapshotConnection).mockResolvedValue({
      queryRows: vi.fn().mockResolvedValue([]),
      streamRows: vi.fn(),
      close,
    })
    await expect(
      withMysqlSnapshot(
        {
          host: '127.0.0.1',
          port: 3306,
          user: 'fixture',
          password: 'fixture',
          database: 'coreapi',
          connectTimeoutMs: 2_000,
          tls: { mode: 'disabled' },
        },
        () => Promise.reject(cause),
        'Legacy Core',
      ),
    ).rejects.toThrow(
      'Legacy Core. Reading the snapshot failed (ER_BAD_FIELD_ERROR)',
    )
    expect(close).toHaveBeenCalledOnce()
  })

  it('selects the reviewed rows in a read-only snapshot and blocks personal columns before reading records', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dosvit-mysql-fixture-'))
    const metadata = [
      {
        tableName: 'File',
        columnName: 'id',
        dataType: 'varchar',
        engine: 'InnoDB',
      },
      {
        tableName: 'File',
        columnName: 'path',
        dataType: 'varchar',
        engine: 'InnoDB',
      },
      {
        tableName: 'File',
        columnName: 'full_name',
        dataType: 'varchar',
        engine: 'InnoDB',
      },
      {
        tableName: 'UsersUser',
        columnName: 'email',
        dataType: 'varchar',
        engine: 'InnoDB',
      },
    ]
    const queryRows = vi.fn(async (sql: string) =>
      sql.includes('information_schema.COLUMNS') ? metadata : [],
    )
    const streamRows = vi.fn(async function* () {
      yield { id: 'file-1', path: 'documents/report.pdf' }
    })
    vi.mocked(createMysql2SnapshotConnection).mockResolvedValue({
      queryRows,
      streamRows,
      close: async () => undefined,
    })
    try {
      const config = {
        host: '127.0.0.1',
        port: 3306,
        user: 'fixture',
        password: 'fixture',
        database: 'fictional_documents',
        connectTimeoutMs: 2_000,
        tls: { mode: 'disabled' as const },
      }
      const table = {
        table: 'File',
        columns: ['id', 'path'],
        orderBy: ['id'],
        attachments: [
          {
            ownerIdColumn: 'id',
            objectKeyColumn: 'path',
            storageArea: 'public-documents',
          },
        ],
        includeIds: { column: 'id', values: ['file-1'] },
      }
      const snapshot = join(directory, 'snapshot.ndjson')
      const objects = await writeRelationalSnapshot(
        config,
        { tables: [table], excludedTables: ['UsersUser'] },
        snapshot,
      )
      expect(objects).toEqual([
        { storageArea: 'public-documents', objectKey: 'documents/report.pdf' },
      ])
      const saved = await readFile(snapshot, 'utf8')
      expect(saved).toContain('"ownerId":"file-1"')
      expect(saved).toContain('"rowCount":1')
      expect(queryRows.mock.calls.map(([sql]) => sql)).toContain(
        'SET SESSION TRANSACTION READ ONLY',
      )
      expect(streamRows).toHaveBeenCalledWith(
        'SELECT `id`, `path` FROM `File` WHERE `id` IN (?) ORDER BY `id`',
        [['file-1']],
        expect.any(Number),
      )

      streamRows.mockClear()
      await expect(
        writeRelationalSnapshot(
          config,
          {
            tables: [{ ...table, columns: [...table.columns, 'full_name'] }],
            excludedTables: ['UsersUser'],
          },
          join(directory, 'private.ndjson'),
        ),
      ).rejects.toThrow('private, unsupported, or unavailable column')
      expect(streamRows).not.toHaveBeenCalled()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
