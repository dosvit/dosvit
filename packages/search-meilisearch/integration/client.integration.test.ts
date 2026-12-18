import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createMeilisearchClient,
  createProjectionDocumentId,
  readMeilisearchConfig,
  type SearchProjectionDocument,
} from '../src'

const integrationEnabled = process.env.DOSVIT_MEILISEARCH_INTEGRATION === 'true'
const featureKey = 'adapter-integration'
const secondFeatureKey = 'adapter-integration-news'
const indexVersion = 901
const municipalityId = '10000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '10000000-0000-4000-8000-000000000002'
const recordId = '29000000-0000-4000-8000-000000000001'
const secondRecordId = '29000000-0000-4000-8000-000000000002'

const config = readMeilisearchConfig({
  DOSVIT_MEILISEARCH_URL:
    process.env.DOSVIT_MEILISEARCH_URL ?? 'http://127.0.0.1:7700',
  DOSVIT_MEILISEARCH_API_KEY:
    process.env.DOSVIT_MEILISEARCH_API_KEY ??
    'dosvit-local-search-master-key-not-for-production',
  DOSVIT_MEILISEARCH_REQUEST_TIMEOUT_MS: '5000',
  DOSVIT_MEILISEARCH_TASK_POLL_INTERVAL_MS: '25',
  DOSVIT_MEILISEARCH_TASK_TIMEOUT_MS: '30000',
})
const endpoint = new URL(config.baseUrl)
if (
  integrationEnabled &&
  !['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)
) {
  throw new Error(
    'The Meilisearch integration test is destructive and restricted to a loopback endpoint.',
  )
}

const client = createMeilisearchClient(config)
const indexUid = `dosvit_adapter_integration_v${indexVersion}`
const secondIndexUid = `dosvit_adapter_integration_news_v${indexVersion}`

const createDocument = (
  tenantId: string,
  sourceRecordId: string,
  sourceVersion = 1,
  sourceFeatureKey = featureKey,
): SearchProjectionDocument => ({
  id: createProjectionDocumentId(tenantId, sourceRecordId),
  municipalityId: tenantId,
  featureKey: sourceFeatureKey,
  recordId: sourceRecordId,
  locale: 'uk-UA',
  visibility: 'public',
  publicationState: 'published',
  publishedAtUnix: 1_785_000_000,
  publicFromUnix: null,
  publicUntilUnix: null,
  updatedAtUnix: 1_785_000_000 + sourceVersion,
  sourceVersion,
  path: `/integration/${sourceFeatureKey}/${sourceRecordId}`,
  title: 'Громадський бюджет',
  summary: null,
  text: `Перевірка пошуку, версія ${sourceVersion}.`,
  keywords: ['бюджет'],
})

describe.runIf(integrationEnabled)('Meilisearch real-service adapter', () => {
  beforeAll(async () => {
    if ((await client.getIndexOrNull(indexUid)) !== null) {
      await client.deleteIndex(indexUid)
    }
    if ((await client.getIndexOrNull(secondIndexUid)) !== null) {
      await client.deleteIndex(secondIndexUid)
    }
  })

  afterAll(async () => {
    if ((await client.getIndexOrNull(indexUid)) !== null) {
      await client.deleteIndex(indexUid)
    }
    if ((await client.getIndexOrNull(secondIndexUid)) !== null) {
      await client.deleteIndex(secondIndexUid)
    }
  })

  it('initializes an empty index, isolates tenants, and converges through update, rebuild, and delete', async () => {
    const first = createDocument(municipalityId, recordId)
    const second = createDocument(secondMunicipalityId, secondRecordId)
    await expect(client.getIndexOrNull(indexUid)).resolves.toBeNull()
    await client.ensureFeatureIndex({ featureKey, version: indexVersion })
    await client.addOrUpdateDocuments(featureKey, [first, second], indexVersion)
    const federated = createDocument(
      municipalityId,
      '29000000-0000-4000-8000-000000000003',
      1,
      secondFeatureKey,
    )
    await client.ensureFeatureIndex({
      featureKey: secondFeatureKey,
      version: indexVersion,
    })
    await client.addOrUpdateDocuments(
      secondFeatureKey,
      [
        federated,
        createDocument(
          secondMunicipalityId,
          '29000000-0000-4000-8000-000000000004',
          1,
          secondFeatureKey,
        ),
      ],
      indexVersion,
    )

    await expect(
      client.searchPublic({
        featureKey,
        indexVersion,
        municipalityId,
        query: 'бюджет',
      }),
    ).resolves.toMatchObject({
      status: 'ok',
      value: {
        estimatedTotalHits: 1,
        hits: [{ municipalityId, recordId }],
      },
    })

    await expect(
      client.searchPublicFederated({
        featureKeys: [featureKey, secondFeatureKey],
        indexVersion,
        municipalityId,
        query: 'бюджет',
        page: 1,
        pageSize: 10,
      }),
    ).resolves.toMatchObject({
      status: 'ok',
      value: {
        totalHits: 2,
        hits: expect.arrayContaining([
          expect.objectContaining({ featureKey, municipalityId, recordId }),
          expect.objectContaining({
            featureKey: secondFeatureKey,
            municipalityId,
            recordId: federated.recordId,
          }),
        ]),
      },
    })

    await client.addOrUpdateDocuments(
      featureKey,
      [{ ...first, visibility: 'staff', sourceVersion: 2 }],
      indexVersion,
    )
    await expect(
      client.searchPublic({
        featureKey,
        indexVersion,
        municipalityId,
        query: 'бюджет',
      }),
    ).resolves.toMatchObject({
      status: 'ok',
      value: { estimatedTotalHits: 0, hits: [] },
    })

    const rebuilt = createDocument(municipalityId, recordId, 3)
    await client.rebuildFeatureIndex({
      definition: { featureKey, version: indexVersion },
      generation: 'integration_20260731',
      documents: [rebuilt, second],
    })
    await expect(
      client.searchPublic({
        featureKey,
        indexVersion,
        municipalityId,
        query: 'бюджет',
      }),
    ).resolves.toMatchObject({
      status: 'ok',
      value: {
        estimatedTotalHits: 1,
        hits: [{ sourceVersion: 3 }],
      },
    })

    await client.deleteDocuments(featureKey, [rebuilt.id], indexVersion)
    await expect(
      client.searchPublic({
        featureKey,
        indexVersion,
        municipalityId,
        query: 'бюджет',
      }),
    ).resolves.toMatchObject({
      status: 'ok',
      value: { estimatedTotalHits: 0, hits: [] },
    })
  })
})
