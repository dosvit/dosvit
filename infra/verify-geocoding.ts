import {
  buildPhotonVerificationPath,
  evaluatePhotonVerificationCase,
  photonVerificationCorpus,
  photonVerificationTarget,
} from './geocoding-verification-corpus'

const photonUrlEnvironmentName = 'DOSVIT_PHOTON_URL'
const photonDatasetIdEnvironmentName = 'DOSVIT_PHOTON_DATASET_ID'
const baseUrl = new URL(
  Bun.env[photonUrlEnvironmentName] ?? 'http://127.0.0.1:2322',
)

if (!['127.0.0.1', 'localhost', '[::1]'].includes(baseUrl.hostname)) {
  throw new Error(
    `The local Photon verifier refuses non-loopback host ${baseUrl.hostname}.`,
  )
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const request = async (path: string): Promise<Record<string, unknown>> => {
  const response = await fetch(new URL(path, baseUrl), {
    headers: { accept: 'application/json', 'accept-language': 'uk' },
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) {
    throw new Error(`Photon ${path} returned HTTP ${response.status}.`)
  }
  const body = await response.text()
  if (body.length > 1_000_000) {
    throw new Error(`Photon ${path} returned an unexpectedly large response.`)
  }

  const parsed: unknown = JSON.parse(body)
  if (!isRecord(parsed)) {
    throw new Error(`Photon ${path} did not return a JSON object.`)
  }
  return parsed
}

const status = await request('/status')
if (status.status !== 'Ok') {
  throw new Error(`Photon reported unhealthy status ${String(status.status)}.`)
}
if (status.version !== photonVerificationTarget.providerVersion) {
  throw new Error(
    `Photon version ${String(status.version)} does not match corpus target ${photonVerificationTarget.providerVersion}.`,
  )
}
if (typeof status.import_date !== 'string' || !status.import_date) {
  throw new Error('Photon status did not include an import date.')
}

const configuredDatasetId =
  Bun.env[photonDatasetIdEnvironmentName]?.trim() ??
  photonVerificationTarget.datasetId
if (configuredDatasetId !== photonVerificationTarget.datasetId) {
  throw new Error(
    `Photon dataset ${configuredDatasetId} does not match corpus target ${photonVerificationTarget.datasetId}.`,
  )
}

const results = []
for (const verificationCase of photonVerificationCorpus) {
  const payload = await request(buildPhotonVerificationPath(verificationCase))
  const evaluation = evaluatePhotonVerificationCase(payload, verificationCase)
  if (
    verificationCase.verificationClass === 'required' &&
    evaluation.acceptableMatchRank === null
  ) {
    throw new Error(
      `Photon required case ${verificationCase.id} had no acceptable result in ranks 1-${verificationCase.maximumAcceptableRank}.`,
    )
  }

  results.push({
    id: verificationCase.id,
    verificationClass: verificationCase.verificationClass,
    scenario: verificationCase.scenario,
    municipality: verificationCase.municipality,
    featureCount: evaluation.featureCount,
    acceptableMatchRank: evaluation.acceptableMatchRank,
  })
}

console.log(
  JSON.stringify({
    status: 'ok',
    provider: photonVerificationTarget.provider,
    providerVersion: status.version,
    providerImportDate: status.import_date,
    corpusTargetDatasetId: configuredDatasetId,
    datasetScope: photonVerificationTarget.datasetScope,
    requiredCaseCount: results.filter(
      (result) => result.verificationClass === 'required',
    ).length,
    diagnosticCaseCount: results.filter(
      (result) => result.verificationClass === 'diagnostic',
    ).length,
    results,
  }),
)
