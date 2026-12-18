import type { MeilisearchConfig } from './config'
import {
  assertSearchProjectionDocument,
  parseSearchProjectionDocument,
  SEARCH_PROJECTION_ATTRIBUTES,
  type SearchProjectionDocument,
} from './document'
import { MeilisearchError } from './error'
import {
  assertFeatureKey,
  assertLocale,
  assertMunicipalityId,
  createFeatureIndexUid,
  createRebuildIndexUid,
  quoteFilterValue,
} from './identifiers'
import {
  type FeatureSearchIndexDefinition,
  type FeatureSearchIndexSettings,
  normalizeFeatureSearchIndexDefinition,
} from './settings'

const maximumResponseBytes = 2_000_000
const maximumWriteBatchSize = 1_000
const maximumSearchLimit = 50

type JsonRecord = Record<string, unknown>

type MeilisearchFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>

type MeilisearchClientDependencies = {
  readonly fetch?: MeilisearchFetch
  readonly now?: () => number
  readonly sleep?: (milliseconds: number) => Promise<void>
}

type TaskStatus =
  | 'canceled'
  | 'enqueued'
  | 'failed'
  | 'processing'
  | 'succeeded'

export type MeilisearchTask = {
  readonly status: TaskStatus
  readonly type: string
  readonly uid: number
}

export type PublicSearchInput = {
  readonly featureKey: string
  readonly indexVersion?: number
  readonly limit?: number
  readonly locale?: string
  readonly municipalityId: string
  readonly nowUnix?: number
  readonly offset?: number
  readonly query: string
}

export type PublicFederatedSearchInput = {
  readonly featureKeys: readonly string[]
  readonly indexVersion?: number
  readonly locale?: string
  readonly municipalityId: string
  readonly nowUnix?: number
  readonly page?: number
  readonly pageSize?: number
  readonly query: string
}

export type PublicSearchResponse = {
  readonly estimatedTotalHits: number
  readonly hits: readonly SearchProjectionDocument[]
  readonly limit: number
  readonly offset: number
  readonly processingTimeMs: number
  readonly query: string
}

export type PublicSearchResult =
  | {
      readonly status: 'ok'
      readonly value: PublicSearchResponse
    }
  | {
      readonly reason: 'invalid-response' | 'network' | 'timeout' | 'upstream'
      readonly status: 'unavailable'
    }

export type PublicFederatedSearchResponse = {
  readonly hits: readonly SearchProjectionDocument[]
  readonly page: number
  readonly pageSize: number
  readonly processingTimeMs: number
  readonly query: string
  readonly totalHits: number
  readonly totalPages: number
}

export type PublicFederatedSearchResult =
  | {
      readonly status: 'ok'
      readonly value: PublicFederatedSearchResponse
    }
  | {
      readonly reason: 'invalid-response' | 'network' | 'timeout' | 'upstream'
      readonly status: 'unavailable'
    }

export type RebuildFeatureIndexInput = {
  readonly definition: FeatureSearchIndexDefinition
  readonly documents: readonly SearchProjectionDocument[]
  readonly generation: string
}

export type RebuildFeatureIndexResult = {
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const defaultSleep = async (milliseconds: number): Promise<void> => {
  await new Promise<void>((resolve) => setTimeout(resolve, milliseconds))
}

const createEndpoint = (baseUrl: string, path: string): URL => {
  const endpoint = new URL(baseUrl)
  endpoint.pathname = `${endpoint.pathname.replace(/\/+$/u, '')}/${path.replace(
    /^\/+/u,
    '',
  )}`.replace(/\/{2,}/gu, '/')
  endpoint.search = ''
  endpoint.hash = ''
  return endpoint
}

const readBoundedJson = async (response: Response): Promise<unknown> => {
  const contentLength = response.headers.get('content-length')
  if (
    contentLength !== null &&
    Number.isFinite(Number(contentLength)) &&
    Number(contentLength) > maximumResponseBytes
  ) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      'Meilisearch response exceeds the accepted size.',
    )
  }

  const text = await response.text()
  if (new TextEncoder().encode(text).byteLength > maximumResponseBytes) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      'Meilisearch response exceeds the accepted size.',
    )
  }
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      'Meilisearch returned invalid JSON.',
    )
  }
}

const readTaskSummary = (value: unknown): number => {
  if (
    !isRecord(value) ||
    !Number.isSafeInteger(value.taskUid) ||
    (value.taskUid as number) < 0
  ) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      'Meilisearch returned an invalid task summary.',
    )
  }
  return value.taskUid as number
}

const isTaskStatus = (value: unknown): value is TaskStatus =>
  value === 'canceled' ||
  value === 'enqueued' ||
  value === 'failed' ||
  value === 'processing' ||
  value === 'succeeded'

const readTask = (value: unknown): MeilisearchTask => {
  if (
    !isRecord(value) ||
    !Number.isSafeInteger(value.uid) ||
    (value.uid as number) < 0 ||
    !isTaskStatus(value.status) ||
    typeof value.type !== 'string' ||
    value.type.length < 1 ||
    value.type.length > 100
  ) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      'Meilisearch returned an invalid task.',
    )
  }
  return {
    uid: value.uid as number,
    status: value.status,
    type: value.type,
  }
}

const assertIndexUid = (value: string): void => {
  if (
    value.length < 1 ||
    value.length > 128 ||
    !/^[A-Za-z0-9_-]+$/u.test(value)
  ) {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      'Meilisearch index UID is invalid.',
    )
  }
}

const assertWriteBatch = (
  documents: readonly SearchProjectionDocument[],
  featureKey: string,
): void => {
  if (documents.length < 1 || documents.length > maximumWriteBatchSize) {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      `Document writes must contain 1 to ${maximumWriteBatchSize} records.`,
    )
  }
  const ids = new Set<string>()
  for (const document of documents) {
    assertSearchProjectionDocument(document, featureKey)
    if (ids.has(document.id)) {
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        'Document write contains a duplicate id.',
      )
    }
    ids.add(document.id)
  }
}

const parseSearchResponse = (
  value: unknown,
  query: string,
  offset: number,
  limit: number,
): PublicSearchResponse => {
  if (
    !isRecord(value) ||
    !Array.isArray(value.hits) ||
    value.hits.length > limit ||
    !Number.isSafeInteger(value.estimatedTotalHits) ||
    (value.estimatedTotalHits as number) < 0 ||
    !Number.isSafeInteger(value.processingTimeMs) ||
    (value.processingTimeMs as number) < 0
  ) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      'Meilisearch returned an invalid search response.',
    )
  }
  return {
    hits: value.hits.map(parseSearchProjectionDocument),
    estimatedTotalHits: value.estimatedTotalHits as number,
    processingTimeMs: value.processingTimeMs as number,
    query,
    offset,
    limit,
  }
}

const parseFederatedSearchResponse = (
  value: unknown,
  query: string,
  page: number,
  pageSize: number,
): PublicFederatedSearchResponse => {
  if (
    !isRecord(value) ||
    !Array.isArray(value.hits) ||
    value.hits.length > pageSize ||
    !Number.isSafeInteger(value.totalHits) ||
    (value.totalHits as number) < 0 ||
    !Number.isSafeInteger(value.totalPages) ||
    (value.totalPages as number) < 0 ||
    !Number.isSafeInteger(value.processingTimeMs) ||
    (value.processingTimeMs as number) < 0
  ) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      'Meilisearch returned an invalid federated search response.',
    )
  }
  return {
    hits: value.hits.map(parseSearchProjectionDocument),
    totalHits: value.totalHits as number,
    totalPages: value.totalPages as number,
    processingTimeMs: value.processingTimeMs as number,
    query,
    page,
    pageSize,
  }
}

const publicFilter = (
  municipalityId: string,
  featureKey: string,
  locale: string,
  nowUnix: number,
): readonly unknown[] => [
  `municipalityId = ${quoteFilterValue(municipalityId)}`,
  `featureKey = ${quoteFilterValue(featureKey)}`,
  `locale = ${quoteFilterValue(locale)}`,
  'visibility = "public"',
  'publicationState = "published"',
  [`publicFromUnix IS NULL`, `publicFromUnix <= ${nowUnix}`],
  [`publicUntilUnix IS NULL`, `publicUntilUnix > ${nowUnix}`],
]

const classifyPublicFailure = (
  error: MeilisearchError,
):
  | {
      readonly reason: 'invalid-response' | 'network' | 'timeout' | 'upstream'
      readonly status: 'unavailable'
    }
  | undefined => {
  if (error.code === 'PROTOCOL_INVALID') {
    return { status: 'unavailable', reason: 'invalid-response' }
  }
  if (error.code === 'TASK_TIMEOUT') {
    return { status: 'unavailable', reason: 'timeout' }
  }
  if (error.code === 'UNAVAILABLE') {
    if (error.message === 'Meilisearch request timed out.') {
      return { status: 'unavailable', reason: 'timeout' }
    }
    if (error.status !== undefined && error.status >= 500) {
      return { status: 'unavailable', reason: 'upstream' }
    }
    return { status: 'unavailable', reason: 'network' }
  }
  return undefined
}

export const createMeilisearchClient = (
  config: MeilisearchConfig,
  dependencies: MeilisearchClientDependencies = {},
) => {
  const fetchImplementation = dependencies.fetch ?? globalThis.fetch
  const now = dependencies.now ?? Date.now
  const sleep = dependencies.sleep ?? defaultSleep

  const request = async (
    method: string,
    path: string,
    options: {
      readonly body?: unknown
      readonly expectedStatuses: readonly number[]
    },
  ): Promise<unknown> => {
    const endpoint = createEndpoint(config.baseUrl, path)
    const controller = new AbortController()
    const timeout = setTimeout(
      () => controller.abort(),
      config.requestTimeoutMs,
    )
    let response: Response
    try {
      response = await fetchImplementation(endpoint, {
        method,
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${config.apiKey}`,
          ...(options.body === undefined
            ? {}
            : { 'content-type': 'application/json' }),
        },
        ...(options.body === undefined
          ? {}
          : { body: JSON.stringify(options.body) }),
        signal: controller.signal,
      })
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        throw new MeilisearchError(
          'UNAVAILABLE',
          'Meilisearch request timed out.',
        )
      }
      throw new MeilisearchError('UNAVAILABLE', 'Meilisearch request failed.')
    } finally {
      clearTimeout(timeout)
    }

    if (!options.expectedStatuses.includes(response.status)) {
      if (response.status === 401 || response.status === 403) {
        throw new MeilisearchError(
          'UNAUTHORIZED',
          'Meilisearch rejected the server credential.',
          response.status,
        )
      }
      if (response.status === 404) {
        throw new MeilisearchError(
          'INDEX_NOT_FOUND',
          'Meilisearch index was not found.',
          response.status,
        )
      }
      if (response.status === 409) {
        throw new MeilisearchError(
          'INDEX_ALREADY_EXISTS',
          'Meilisearch index already exists.',
          response.status,
        )
      }
      if (response.status >= 500) {
        throw new MeilisearchError(
          'UNAVAILABLE',
          'Meilisearch is unavailable.',
          response.status,
        )
      }
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        `Meilisearch rejected the request with HTTP ${response.status}.`,
        response.status,
      )
    }
    return readBoundedJson(response)
  }

  const waitForTask = async (taskUid: number): Promise<MeilisearchTask> => {
    if (!Number.isSafeInteger(taskUid) || taskUid < 0) {
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        'Meilisearch task UID is invalid.',
      )
    }
    const deadline = now() + config.taskTimeoutMs
    while (true) {
      const task = readTask(
        await request('GET', `/tasks/${taskUid}`, {
          expectedStatuses: [200],
        }),
      )
      if (task.status === 'succeeded') {
        return task
      }
      if (task.status === 'failed') {
        throw new MeilisearchError(
          'TASK_FAILED',
          `Meilisearch task ${task.uid} failed.`,
        )
      }
      if (task.status === 'canceled') {
        throw new MeilisearchError(
          'TASK_CANCELED',
          `Meilisearch task ${task.uid} was canceled.`,
        )
      }
      if (now() >= deadline) {
        throw new MeilisearchError(
          'TASK_TIMEOUT',
          `Meilisearch task ${task.uid} did not finish in time.`,
        )
      }
      await sleep(config.taskPollIntervalMs)
    }
  }

  const enqueue = async (
    method: string,
    path: string,
    body?: unknown,
  ): Promise<MeilisearchTask> => {
    const taskUid = readTaskSummary(
      await request(method, path, {
        ...(body === undefined ? {} : { body }),
        expectedStatuses: [202],
      }),
    )
    return waitForTask(taskUid)
  }

  const getIndex = async (
    indexUid: string,
  ): Promise<{ readonly primaryKey: string | null; readonly uid: string }> => {
    assertIndexUid(indexUid)
    const value = await request('GET', `/indexes/${indexUid}`, {
      expectedStatuses: [200],
    })
    if (
      !isRecord(value) ||
      value.uid !== indexUid ||
      (value.primaryKey !== null && typeof value.primaryKey !== 'string')
    ) {
      throw new MeilisearchError(
        'PROTOCOL_INVALID',
        'Meilisearch returned an invalid index.',
      )
    }
    return {
      uid: value.uid,
      primaryKey: value.primaryKey as string | null,
    }
  }

  const getIndexOrNull = async (
    indexUid: string,
  ): Promise<{
    readonly primaryKey: string | null
    readonly uid: string
  } | null> => {
    try {
      return await getIndex(indexUid)
    } catch (error) {
      if (
        error instanceof MeilisearchError &&
        error.code === 'INDEX_NOT_FOUND'
      ) {
        return null
      }
      throw error
    }
  }

  const createIndex = async (indexUid: string): Promise<MeilisearchTask> => {
    assertIndexUid(indexUid)
    return enqueue('POST', '/indexes', {
      uid: indexUid,
      primaryKey: 'id',
    })
  }

  const ensureIndexIdentity = async (indexUid: string): Promise<void> => {
    let index = await getIndexOrNull(indexUid)
    if (index === null) {
      try {
        await createIndex(indexUid)
      } catch (error) {
        if (
          !(error instanceof MeilisearchError) ||
          error.code !== 'INDEX_ALREADY_EXISTS'
        ) {
          throw error
        }
      }
      index = await getIndex(indexUid)
    }
    if (index.primaryKey !== 'id') {
      throw new MeilisearchError(
        'INDEX_SCHEMA_MISMATCH',
        `Meilisearch index ${indexUid} must use id as its primary key.`,
      )
    }
  }

  const updateSettings = async (
    indexUid: string,
    settings: FeatureSearchIndexSettings,
  ): Promise<MeilisearchTask> => {
    assertIndexUid(indexUid)
    return enqueue('PATCH', `/indexes/${indexUid}/settings`, settings)
  }

  const ensureFeatureIndex = async (
    definition: FeatureSearchIndexDefinition,
  ): Promise<string> => {
    const normalized = normalizeFeatureSearchIndexDefinition(definition)
    await ensureIndexIdentity(normalized.indexUid)
    await updateSettings(normalized.indexUid, normalized.settings)
    return normalized.indexUid
  }

  const addOrUpdateDocuments = async (
    featureKey: string,
    documents: readonly SearchProjectionDocument[],
    indexVersion = 1,
    overrideIndexUid?: string,
  ): Promise<MeilisearchTask> => {
    assertFeatureKey(featureKey)
    assertWriteBatch(documents, featureKey)
    const indexUid =
      overrideIndexUid ?? createFeatureIndexUid(featureKey, indexVersion)
    assertIndexUid(indexUid)
    return enqueue('POST', `/indexes/${indexUid}/documents`, documents)
  }

  const deleteDocuments = async (
    featureKey: string,
    documentIds: readonly string[],
    indexVersion = 1,
  ): Promise<MeilisearchTask> => {
    assertFeatureKey(featureKey)
    if (
      documentIds.length < 1 ||
      documentIds.length > maximumWriteBatchSize ||
      new Set(documentIds).size !== documentIds.length ||
      documentIds.some(
        (id) => id.length < 1 || id.length > 128 || !/^[0-9a-f_-]+$/u.test(id),
      )
    ) {
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        `Document deletes must contain 1 to ${maximumWriteBatchSize} unique projection IDs.`,
      )
    }
    return enqueue(
      'POST',
      `/indexes/${createFeatureIndexUid(
        featureKey,
        indexVersion,
      )}/documents/delete-batch`,
      documentIds,
    )
  }

  const deleteIndex = async (indexUid: string): Promise<MeilisearchTask> => {
    assertIndexUid(indexUid)
    return enqueue('DELETE', `/indexes/${indexUid}`)
  }

  const swapIndexes = async (
    firstIndexUid: string,
    secondIndexUid: string,
  ): Promise<MeilisearchTask> => {
    assertIndexUid(firstIndexUid)
    assertIndexUid(secondIndexUid)
    if (firstIndexUid === secondIndexUid) {
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        'Cannot swap an index with itself.',
      )
    }
    return enqueue('POST', '/swap-indexes', [
      { indexes: [firstIndexUid, secondIndexUid] },
    ])
  }

  const searchPublic = async (
    input: PublicSearchInput,
  ): Promise<PublicSearchResult> => {
    assertFeatureKey(input.featureKey)
    assertMunicipalityId(input.municipalityId)
    const locale = input.locale ?? 'uk-UA'
    assertLocale(locale)
    const query = input.query.trim()
    if (query.length < 2 || query.length > 200) {
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        'Search query must contain 2 to 200 characters.',
      )
    }
    const limit = input.limit ?? 20
    const offset = input.offset ?? 0
    const nowUnix = input.nowUnix ?? Math.floor(now() / 1_000)
    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > maximumSearchLimit ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      offset > 10_000 ||
      !Number.isSafeInteger(nowUnix) ||
      nowUnix < 0
    ) {
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        'Search pagination or evaluation time is invalid.',
      )
    }

    const filter = publicFilter(
      input.municipalityId,
      input.featureKey,
      locale,
      nowUnix,
    )

    try {
      const response = await request(
        'POST',
        `/indexes/${createFeatureIndexUid(
          input.featureKey,
          input.indexVersion ?? 1,
        )}/search`,
        {
          body: {
            q: query,
            offset,
            limit,
            filter,
            attributesToRetrieve: SEARCH_PROJECTION_ATTRIBUTES,
            locales: [locale.split('-')[0]],
          },
          expectedStatuses: [200],
        },
      )
      return {
        status: 'ok',
        value: parseSearchResponse(response, query, offset, limit),
      }
    } catch (error) {
      if (
        error instanceof MeilisearchError &&
        error.code === 'INDEX_NOT_FOUND'
      ) {
        return {
          status: 'ok',
          value: {
            hits: [],
            estimatedTotalHits: 0,
            processingTimeMs: 0,
            query,
            offset,
            limit,
          },
        }
      }
      if (error instanceof MeilisearchError) {
        const unavailable = classifyPublicFailure(error)
        if (unavailable) {
          return unavailable
        }
      }
      throw error
    }
  }

  const searchPublicFederated = async (
    input: PublicFederatedSearchInput,
  ): Promise<PublicFederatedSearchResult> => {
    assertMunicipalityId(input.municipalityId)
    const featureKeys = [...new Set(input.featureKeys)]
    if (
      featureKeys.length !== input.featureKeys.length ||
      featureKeys.length > 20
    ) {
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        'Federated search feature keys must be unique and bounded.',
      )
    }
    for (const featureKey of featureKeys) assertFeatureKey(featureKey)
    const locale = input.locale ?? 'uk-UA'
    assertLocale(locale)
    const query = input.query.trim()
    if (query.length < 2 || query.length > 200) {
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        'Search query must contain 2 to 200 characters.',
      )
    }
    const page = input.page ?? 1
    const pageSize = input.pageSize ?? 20
    const nowUnix = input.nowUnix ?? Math.floor(now() / 1_000)
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 500 ||
      !Number.isSafeInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > maximumSearchLimit ||
      !Number.isSafeInteger(nowUnix) ||
      nowUnix < 0
    ) {
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        'Search pagination or evaluation time is invalid.',
      )
    }
    if (featureKeys.length === 0) {
      return {
        status: 'ok',
        value: {
          hits: [],
          page,
          pageSize,
          processingTimeMs: 0,
          query,
          totalHits: 0,
          totalPages: 0,
        },
      }
    }

    try {
      const response = await request('POST', '/multi-search', {
        body: {
          federation: { page, hitsPerPage: pageSize },
          queries: featureKeys.map((featureKey) => ({
            indexUid: createFeatureIndexUid(
              featureKey,
              input.indexVersion ?? 1,
            ),
            q: query,
            filter: publicFilter(
              input.municipalityId,
              featureKey,
              locale,
              nowUnix,
            ),
            attributesToRetrieve: SEARCH_PROJECTION_ATTRIBUTES,
            locales: [locale.split('-')[0]],
          })),
        },
        expectedStatuses: [200],
      })
      return {
        status: 'ok',
        value: parseFederatedSearchResponse(response, query, page, pageSize),
      }
    } catch (error) {
      if (error instanceof MeilisearchError) {
        const unavailable = classifyPublicFailure(error)
        if (unavailable) return unavailable
      }
      throw error
    }
  }

  const rebuildFeatureIndex = async (
    input: RebuildFeatureIndexInput,
  ): Promise<RebuildFeatureIndexResult> => {
    const normalized = normalizeFeatureSearchIndexDefinition(input.definition)
    const stagingIndexUid = createRebuildIndexUid(
      input.definition.featureKey,
      normalized.version,
      input.generation,
    )
    for (const document of input.documents) {
      assertSearchProjectionDocument(document, input.definition.featureKey)
    }
    if (
      new Set(input.documents.map((document) => document.id)).size !==
      input.documents.length
    ) {
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        'Index rebuild contains duplicate document IDs.',
      )
    }

    const existingStagingIndex = await getIndexOrNull(stagingIndexUid)
    if (existingStagingIndex !== null) {
      await deleteIndex(stagingIndexUid)
    }

    let swapped = false
    try {
      await createIndex(stagingIndexUid)
      await updateSettings(stagingIndexUid, normalized.settings)
      for (
        let offset = 0;
        offset < input.documents.length;
        offset += maximumWriteBatchSize
      ) {
        await addOrUpdateDocuments(
          input.definition.featureKey,
          input.documents.slice(offset, offset + maximumWriteBatchSize),
          normalized.version,
          stagingIndexUid,
        )
      }
      await ensureIndexIdentity(normalized.indexUid)
      await swapIndexes(normalized.indexUid, stagingIndexUid)
      swapped = true
      await deleteIndex(stagingIndexUid)
      return {
        liveIndexUid: normalized.indexUid,
        indexedDocuments: input.documents.length,
      }
    } catch (error) {
      if (!swapped) {
        try {
          if ((await getIndexOrNull(stagingIndexUid)) !== null) {
            await deleteIndex(stagingIndexUid)
          }
        } catch {
          // The failed staging index is harmless and can be reconciled later.
        }
      }
      throw error
    }
  }

  return {
    addOrUpdateDocuments,
    createIndex,
    deleteDocuments,
    deleteIndex,
    ensureFeatureIndex,
    getIndex,
    getIndexOrNull,
    rebuildFeatureIndex,
    searchPublic,
    searchPublicFederated,
    swapIndexes,
    updateSettings,
    waitForTask,
  }
}

export type MeilisearchClient = ReturnType<typeof createMeilisearchClient>
