import { createHash, randomUUID } from 'node:crypto'

import { createMunicipalityCandidateObjectConditionalS3Client } from './municipality-candidate-object-conditional-s3'
import { createBunLegacyS3BucketClient } from './s3-object-transfer/s3-bucket-client'

const sha256 = (value: Uint8Array): string =>
  createHash('sha256').update(value).digest('hex')

export const verifyLocalVersityConditionalDelete = async (
  environment: Readonly<Record<string, string | undefined>> = process.env,
): Promise<{
  readonly kind: 'dosvit-local-versity-conditional-delete-proof/v1'
  readonly capabilityProbe: 'matched'
  readonly staleEtagStatus: 409 | 412
  readonly changedObjectRetained: true
  readonly exactObjectDeleted: true
}> => {
  const connection = {
    endpoint: environment.DOSVIT_S3_ENDPOINT ?? 'http://127.0.0.1:7070',
    accessKeyId: environment.DOSVIT_S3_ACCESS_KEY ?? 'dosvit-local-access-key',
    secretAccessKey:
      environment.DOSVIT_S3_SECRET_KEY ??
      'dosvit-local-secret-key-not-for-production',
    region: environment.DOSVIT_S3_REGION ?? 'us-east-1',
    bucket: environment.DOSVIT_S3_BUCKET ?? 'dosvit-local-images',
    operationTimeoutMs: 5_000,
  } as const
  const prefix = 'originals/00000000-0000-4000-8000-000000000799/'
  const base = createBunLegacyS3BucketClient(connection)
  const client = createMunicipalityCandidateObjectConditionalS3Client(
    connection,
    { baseClient: base },
  )
  await client.assertConditionalDeleteSupported({
    probeKey: `${prefix}.dosvit-reset-capability-${randomUUID()}`,
  })

  const key = `${prefix}conditional-race-${randomUUID()}.bin`
  const before = new TextEncoder().encode('before-overwrite')
  const after = new TextEncoder().encode('after-overwrite')
  const signer = new Bun.S3Client({
    ...connection,
    virtualHostedStyle: false,
  })
  try {
    await base.put(key, before, 'application/octet-stream')
    const get = await fetch(
      signer.presign(key, { method: 'GET', expiresIn: 60 }),
    )
    if (!get.ok) {
      await get.body?.cancel()
      throw new Error(`Versity proof GET returned HTTP ${get.status}`)
    }
    const oldEtag = get.headers.get('etag')
    await get.body?.cancel()
    if (!oldEtag) throw new Error('Versity proof GET omitted ETag')

    await base.put(key, after, 'application/octet-stream')
    const deletion = await fetch(
      signer.presign(key, { method: 'DELETE', expiresIn: 60 }),
      { method: 'DELETE', headers: { 'if-match': oldEtag } },
    )
    const staleEtagStatus = deletion.status
    await deletion.body?.cancel()
    if (staleEtagStatus !== 409 && staleEtagStatus !== 412) {
      throw new Error(
        `Versity did not refuse stale DeleteObject If-Match (HTTP ${staleEtagStatus})`,
      )
    }
    const retained = await base.read(key, 1_024)
    if (!retained || sha256(retained) !== sha256(after)) {
      throw new Error(
        'Versity deleted or changed the concurrently replaced object',
      )
    }
    const exactDeletion = await client.deleteIfUnchanged({
      objectKey: key,
      byteSize: after.byteLength,
      sha256: sha256(after),
    })
    if (exactDeletion !== 'deleted' || (await base.head(key)) !== null) {
      throw new Error('Versity did not delete the exact matching object')
    }
    return {
      kind: 'dosvit-local-versity-conditional-delete-proof/v1',
      capabilityProbe: 'matched',
      staleEtagStatus,
      changedObjectRetained: true,
      exactObjectDeleted: true,
    }
  } finally {
    const remaining = await base.read(key, 1_024).catch(() => null)
    if (remaining) {
      await client.deleteIfUnchanged({
        objectKey: key,
        byteSize: remaining.byteLength,
        sha256: sha256(remaining),
      })
    }
  }
}

if (import.meta.main) {
  console.log(JSON.stringify(await verifyLocalVersityConditionalDelete()))
}
