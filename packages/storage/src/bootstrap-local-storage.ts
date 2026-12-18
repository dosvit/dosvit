import { S3Client } from 'bun'

import { readObjectStorageConfig } from './config'
import {
  assertBucketName,
  assertLocalStorageEndpoint,
  requestLocalBucket,
} from './local-bucket'
import { localStorageEnvironment } from './local-environment'
import {
  localObjectInstallationMarker,
  localObjectInstallationMarkerKey,
  readLocalInstallationId,
} from './local-object-restore-target'
import { StorageError } from './storage-error'

const config = readObjectStorageConfig(localStorageEnvironment(process.env))
const installationId = readLocalInstallationId(process.env)
assertLocalStorageEndpoint(config.endpoint)
assertBucketName(config.bucket)

const existingStatus = await requestLocalBucket('HEAD', config.bucket, config)

if (existingStatus === 200) {
  console.log(`Local storage bucket ${config.bucket} is ready.`)
} else if (existingStatus === 404) {
  const createStatus = await requestLocalBucket('PUT', config.bucket, config)
  if (createStatus !== 200) {
    throw new StorageError(
      'OBJECT_STORE_REQUEST_FAILED',
      `Local bucket creation returned HTTP ${createStatus}.`,
    )
  }

  console.log(`Created local storage bucket ${config.bucket}.`)
} else {
  throw new StorageError(
    'OBJECT_STORE_REQUEST_FAILED',
    `Local bucket inspection returned HTTP ${existingStatus}.`,
  )
}

if (installationId) {
  const client = new S3Client({
    endpoint: config.endpoint,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    region: config.region,
    bucket: config.bucket,
    virtualHostedStyle: false,
  })
  const expectedMarker = localObjectInstallationMarker(
    installationId,
    config.bucket,
  )
  if (await client.exists(localObjectInstallationMarkerKey)) {
    const response = await fetch(
      client.presign(localObjectInstallationMarkerKey, {
        method: 'GET',
        expiresIn: 60,
      }),
    )
    const actualMarker = response.ok ? await response.text() : null
    if (actualMarker !== expectedMarker) {
      throw new StorageError(
        'CONFIGURATION_INVALID',
        'Local bucket belongs to another DOSVIT installation.',
      )
    }
  } else {
    const response = await fetch(
      client.presign(localObjectInstallationMarkerKey, {
        method: 'PUT',
        expiresIn: 60,
        type: 'application/json',
      }),
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: expectedMarker,
      },
    )
    if (!response.ok) {
      await response.body?.cancel()
      throw new StorageError(
        'OBJECT_STORE_REQUEST_FAILED',
        `Local installation marker upload returned HTTP ${response.status}.`,
      )
    }
  }
}
