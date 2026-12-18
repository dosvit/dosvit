import assert from 'node:assert/strict'

import { readImagorConfig, readObjectStorageConfig } from './config'
import { createImagorUrl } from './imagor'
import { localStorageEnvironment } from './local-environment'
import { createOriginalObjectKey } from './object-key'
import { ObjectStorage } from './object-storage'
import { StorageError } from './storage-error'

const environment = localStorageEnvironment(process.env)
const objectConfig = readObjectStorageConfig(environment)
const imagorConfig = readImagorConfig(environment)
const storage = new ObjectStorage(objectConfig)
const municipalityId = '10000000-0000-4000-8000-000000000001'
const objectKey = createOriginalObjectKey({
  municipalityId,
  featureKey: 'storage-proof',
  objectId: '20000000-0000-4000-8000-000000000099',
  extension: 'png',
})
const png = Uint8Array.fromBase64(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
)

if (await storage.exists(municipalityId, objectKey)) {
  await storage.delete(municipalityId, objectKey)
}

try {
  const stored = await storage.putOriginal(
    municipalityId,
    objectKey,
    new Blob([png]),
    'image/png',
  )
  assert.equal(stored.size, png.byteLength)
  assert.equal(stored.mediaType, 'image/png')

  await assert.rejects(
    storage.putOriginal(
      municipalityId,
      objectKey,
      new Blob([png]),
      'image/png',
    ),
    (error) =>
      error instanceof StorageError && error.code === 'OBJECT_ALREADY_EXISTS',
  )

  const downloadResponse = await fetch(
    storage.createDownloadUrl(municipalityId, objectKey, 60),
  )
  assert.equal(downloadResponse.status, 200)
  assert.equal(
    (await downloadResponse.arrayBuffer()).byteLength,
    png.byteLength,
  )

  const imageResponse = await fetch(
    createImagorUrl(imagorConfig, municipalityId, objectKey, {
      mode: 'fit-in',
      width: 32,
      height: 32,
      format: 'webp',
      quality: 80,
    }),
  )
  assert.equal(imageResponse.status, 200)
  assert.equal(imageResponse.headers.get('content-type'), 'image/webp')
  assert.ok((await imageResponse.arrayBuffer()).byteLength > 0)

  await assert.rejects(
    storage.exists('10000000-0000-4000-8000-000000000002', objectKey),
    (error) =>
      error instanceof StorageError && error.code === 'OBJECT_KEY_INVALID',
  )
} finally {
  if (await storage.exists(municipalityId, objectKey)) {
    await storage.delete(municipalityId, objectKey)
  }
}

assert.equal(await storage.exists(municipalityId, objectKey), false)
console.log(
  'Local storage proof passed: private object lifecycle and Imagor transform.',
)
