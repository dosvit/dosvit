import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { createFictionalDocumentsObjectTransfer } from '../../fixtures/documents/fictional-object-transfer'
import { parseMigrationManifest } from '../migration-manifest'
import { DocumentsLegacyImportError } from './documents-error'
import {
  createDocumentsManifest,
  runDocumentsMigration,
} from './documents-migration'
import type { DocumentsObjectTransfer } from './documents-object-transfer'
import {
  checksumDocumentsSourceDecisions,
  checksumDocumentsSourceObjects,
  checksumDocumentsSourceRecords,
  type DocumentsSourceExport,
  documentsBeta26SchemaFingerprint,
  documentsExpectedSourceCounts,
  parseDocumentsSourceExportJson,
} from './documents-source'
import {
  documentsLegacyVersions,
  documentsVersionDispositions,
} from './documents-version'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/documents/${name}`, import.meta.url),
    'utf8',
  )

const raw = readFixture('fictional-beta26.export.json')
const source = parseDocumentsSourceExportJson(raw)
const manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta26.migration.json')),
)

const clone = (): DocumentsSourceExport => JSON.parse(raw)

const verifiedMutation = (mutate: (value: DocumentsSourceExport) => void) => {
  const value = clone()
  mutate(value)
  value.manifest.sourceCounts = documentsExpectedSourceCounts(value.records)
  value.manifest.recordsChecksum = checksumDocumentsSourceRecords(value.records)
  value.manifest.objectsChecksum = checksumDocumentsSourceObjects(value.records)
  value.manifest.decisionsChecksum = checksumDocumentsSourceDecisions(
    value.decisions,
  )
  const verified = parseDocumentsSourceExportJson(JSON.stringify(value))
  return {
    source: verified,
    manifest: createDocumentsManifest({
      municipalityId: value.manifest.municipalityId,
      municipalityKey: 'fictional-documents',
      sourceDatabase: value.manifest.sourceDatabase,
      sourceVersion: '0.1.1-beta.26',
      exportChecksum: verified.rawChecksum,
      batchSize: 6,
    }),
  }
}

describe('Documents legacy migration', () => {
  it('plans the complete immutable beta.26 graph with files, governance, topology, and stable routes', async () => {
    const memory = createFictionalDocumentsObjectTransfer()
    const output = await runDocumentsMigration({
      mode: 'dry-run',
      source,
      manifest,
      objectTransfer: memory.transfer,
    })

    expect(output.result.status).toBe('dry-run')
    expect(output.blockers).toEqual([])
    expect(output.plan.counts).toEqual({
      type: 1,
      'business-status': 1,
      category: 1,
      tag: 1,
      keyword: 1,
      convocation: 1,
      session: 2,
      'stored-object': 4,
      document: 2,
      'document-tag': 2,
      'document-keyword': 1,
      'document-relation': 1,
      'document-attachment': 2,
      archive: 1,
      'archive-directory': 2,
      'archive-file': 2,
    })
    expect(output.plan.records).toHaveLength(25)
    expect(output.objectTransfer).toMatchObject({ verified: 4, copied: 0 })
    expect(output.plan.governanceDecisions).toMatchObject([
      { outcome: 'matched-both', scalarSession: 7 },
      { outcome: 'scalar-only', scalarSession: 8, targetConvocationId: null },
    ])
    expect(
      output.plan.records.find(
        ({ identity }) =>
          identity.entityType === 'Document' &&
          identity.legacyId === 'fictional-document-1',
      )?.value,
    ).toMatchObject({
      kind: 'document',
      number: '№ 42',
      state: 'published',
      publicationDate: '2025-06-10',
      acceptedOn: '2025-06-11',
      expiresOn: '2026-06-11',
      responsibleUnitId: '28000000-0000-4000-8000-000000000101',
    })
    expect(output.plan.routes).toEqual(
      expect.arrayContaining([
        '/documents',
        '/documents/archives/fictional-archive',
      ]),
    )
    expect(output.plan.legacyRedirects).toHaveLength(3)
    expect(output.plan.legacyRedirects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fromPath: '/documents/fictional-document-1',
          featureKey: 'documents',
        }),
        expect.objectContaining({
          fromPath: '/documents/archives/fictional-archive-1',
          toPath: '/documents/archives/fictional-archive',
        }),
      ]),
    )
    expect(output.executionIdentity).toMatchObject({
      transformInputsChecksum: expect.stringMatching(/^[a-f0-9]{64}$/u),
      effectivePlanChecksum: expect.stringMatching(/^[a-f0-9]{64}$/u),
    })
  })

  it('names all 83 tags and 24 schema trees while apply-supporting only beta.26', () => {
    expect(documentsLegacyVersions).toHaveLength(83)
    expect(documentsVersionDispositions.map(({ version }) => version)).toEqual(
      documentsLegacyVersions,
    )
    expect(
      new Set(
        documentsVersionDispositions.map(({ databaseTree }) => databaseTree),
      ).size,
    ).toBe(24)
    expect(
      documentsVersionDispositions.filter(
        ({ applySupported }) => applySupported,
      ),
    ).toMatchObject([{ version: '0.1.1-beta.26' }])
    expect(documentsBeta26SchemaFingerprint).toBe(
      'd00c9d628cac7953d299a6df85f23e713176b028a475b80f4a3c357c218a8c3d',
    )
  })

  it('rejects predecessor, post-production, and unknown versions', () => {
    for (const version of ['0.1.1-beta.25', '0.1.1-beta.27', '9.9.9-private']) {
      const value = clone()
      value.manifest.sourceVersion = version
      expect(() =>
        parseDocumentsSourceExportJson(JSON.stringify(value)),
      ).toThrow(DocumentsLegacyImportError)
    }
  })

  it('rejects schema, table, count, record, object, and decision drift without leaking input', () => {
    const mutations: readonly ((value: DocumentsSourceExport) => void)[] = [
      (value) => {
        value.manifest.sourceCommit = 'a'.repeat(40)
      },
      (value) => {
        value.manifest.featureAssignment = 'inactive'
      },
      (value) => {
        value.manifest.schemaFingerprint = 'a'.repeat(64)
      },
      (value) => {
        value.manifest.tableNames = value.manifest.tableNames.slice(1)
      },
      (value) => {
        value.manifest.sourceCounts.Document += 1
      },
      (value) => {
        const document = value.records.documents[0]
        if (!document) throw new Error('Fictional Document is missing')
        document.number = 'changed'
      },
      (value) => {
        value.manifest.objectsChecksum = 'b'.repeat(64)
      },
      (value) => {
        value.decisions.sessionTitleToScalar = []
      },
    ]
    for (const mutate of mutations) {
      const value = clone()
      mutate(value)
      expect(() =>
        parseDocumentsSourceExportJson(JSON.stringify(value)),
      ).toThrow(DocumentsLegacyImportError)
    }

    const privateValue = 'PRIVATE-DOCUMENT-CONTENT-MUST-NOT-LEAK'
    const value = clone() as DocumentsSourceExport & { privatePayload?: string }
    value.privatePayload = privateValue
    try {
      parseDocumentsSourceExportJson(JSON.stringify(value))
      throw new Error('Expected strict Documents export parsing to fail')
    } catch (error) {
      expect(error).toBeInstanceOf(DocumentsLegacyImportError)
      expect((error as Error).message).not.toContain(privateValue)
    }
  })

  it('reports abandoned residue, invalid ordering/color, unsafe edges, and governance mismatch before apply', async () => {
    const fixture = verifiedMutation((value) => {
      value.manifest.abandonedPrefixedTables = ['___Document']
      const type = value.records.types[0]
      const relation = value.records.relatedDocuments[0]
      const document = value.records.documents[0]
      if (!type || !relation || !document) {
        throw new Error('Fictional graph is incomplete')
      }
      type.sort = -1
      type.color = 'LegacyGreen'
      relation.b = relation.a
      document.scalarConvocation = 'X'.repeat(201)
      value.decisions.sessionTitleToScalar = []
    })
    const memory = createFictionalDocumentsObjectTransfer()
    const output = await runDocumentsMigration({
      mode: 'dry-run',
      ...fixture,
      objectTransfer: memory.transfer,
    })
    expect(output.blockers.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        'abandoned-migration-residue',
        'invalid-order',
        'invalid-color',
        'invalid-related-edge',
        'invalid-target-value',
        'session-representation-mismatch',
      ]),
    )
    await expect(
      runDocumentsMigration({
        mode: 'apply',
        ...fixture,
        objectTransfer: memory.transfer,
      }),
    ).rejects.toMatchObject({ code: 'DOCUMENTS_UNRESOLVED_BLOCKERS' })
  })

  it('blocks dangling session, responsible-unit, and every file-owner reference', async () => {
    const fixture = verifiedMutation((value) => {
      const session = value.records.sessions[0]
      const mirror = value.records.responsibleUnits[0]
      const [main, attachment, archive, directory] = value.records.files
      if (
        !session ||
        !mirror ||
        !main ||
        !attachment ||
        !archive ||
        !directory
      ) {
        throw new Error('Fictional relation graph is incomplete')
      }
      session.documentId = 'missing-session-document'
      mirror.documentId = 'missing-responsible-document'
      main.documentId = 'missing-main-document'
      attachment.attachmentId = 'missing-attachment'
      archive.archiveAttachmentId = 'missing-archive-attachment'
      directory.directoryId = 'missing-directory'
    })
    const memory = createFictionalDocumentsObjectTransfer()
    const output = await runDocumentsMigration({
      mode: 'dry-run',
      ...fixture,
      objectTransfer: memory.transfer,
    })
    expect(
      output.blockers
        .filter(({ code }) => code === 'invalid-reference')
        .map(({ path }) => path),
    ).toEqual(
      expect.arrayContaining([
        'documentId',
        'attachmentId',
        'archiveAttachmentId',
        'directoryId',
      ]),
    )
  })

  it('applies only exact reviewed color, order, slug, and fileless visibility decisions', async () => {
    const fixture = verifiedMutation((value) => {
      const type = value.records.types[0]
      const archive = value.records.archives[0]
      if (!type || !archive) throw new Error('Fictional graph is incomplete')
      type.color = 'LegacyGreen'
      type.sort = -3
      archive.slug = null
      value.records.files = value.records.files.filter(
        ({ id }) => id !== 'fictional-file-main',
      )
      value.decisions.colorMappings = [
        {
          entityType: 'Type',
          legacyId: type.id,
          sourceColor: 'LegacyGreen',
          targetColor: '#00aa44',
        },
      ]
      value.decisions.orderMappings = [
        {
          entityType: 'Type',
          legacyId: type.id,
          sourceOrder: -3,
          targetOrder: 3,
        },
      ]
      value.decisions.archiveSlugMappings = [
        {
          archiveLegacyId: archive.id,
          sourceSlug: null,
          targetSlug: 'reviewed-fictional-archive',
        },
      ]
      value.decisions.filelessPublishedDocuments = [
        {
          documentLegacyId: 'fictional-document-1',
          targetState: 'draft',
          reason: 'missing-main-file',
        },
      ]
    })
    const memory = createFictionalDocumentsObjectTransfer()
    const output = await runDocumentsMigration({
      mode: 'dry-run',
      ...fixture,
      objectTransfer: memory.transfer,
    })
    expect(output.blockers).toEqual([])
    expect(output.plan.counts['stored-object']).toBe(3)
    expect(
      output.plan.records.find(
        ({ identity }) => identity.legacyId === 'fictional-document-1',
      )?.value,
    ).toMatchObject({ kind: 'document', state: 'draft' })
  })

  it('verifies source object bytes before target access', async () => {
    const memory = createFictionalDocumentsObjectTransfer()
    const transfer: DocumentsObjectTransfer = {
      ...memory.transfer,
      reader: { read: async () => new TextEncoder().encode('wrong bytes') },
    }
    await expect(
      runDocumentsMigration({
        mode: 'dry-run',
        source,
        manifest,
        objectTransfer: transfer,
      }),
    ).rejects.toMatchObject({ code: 'DOCUMENTS_SOURCE_OBJECT_MISMATCH' })
  })

  it('retains all data for a disabled assignment without changing feature configuration', async () => {
    const fixture = verifiedMutation((value) => {
      value.manifest.featureAssignment = 'inactive'
      value.manifest.coreAssignment.status = 'inactive'
    })
    const memory = createFictionalDocumentsObjectTransfer()
    const output = await runDocumentsMigration({
      mode: 'dry-run',
      ...fixture,
      objectTransfer: memory.transfer,
    })
    expect(output.plan.featureEnabled).toBe(false)
    expect(output.plan.counts.document).toBe(2)
    expect(output.plan.counts.archive).toBe(1)
  })
})
