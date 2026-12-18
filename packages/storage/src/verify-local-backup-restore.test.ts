import { describe, expect, it } from 'vitest'

import type { ObjectStorageConfig } from './config'
import {
  assertLocalObjectRestoreTarget,
  type LocalObjectRestoreTarget,
  localObjectRestoreScratchBucket,
  readLocalInstallationId,
} from './local-object-restore-target'

const config = {
  endpoint: 'http://127.0.0.1:7070',
  publicEndpoint: 'http://127.0.0.1:7070',
  accessKeyId: 'local-key',
  secretAccessKey: 'local-secret',
  region: 'us-east-1',
  bucket: 'dosvit-local-images',
  maxUploadBytes: 10_485_760,
} satisfies ObjectStorageConfig
const target = {
  installationId: '10000000-0000-4000-8000-000000000001',
  invocationId: '20000000-0000-4000-8000-000000000002',
  scratchBucket: localObjectRestoreScratchBucket(
    '20000000-0000-4000-8000-000000000002',
  ),
} satisfies LocalObjectRestoreTarget

describe('local object backup/restore guard', () => {
  it('accepts only an installation and invocation-owned loopback target', () => {
    expect(() => assertLocalObjectRestoreTarget(config, target)).not.toThrow()
    expect(() =>
      assertLocalObjectRestoreTarget(
        { ...config, endpoint: 'https://objects.example.test' },
        target,
      ),
    ).toThrow(/loopback/u)
    expect(() =>
      assertLocalObjectRestoreTarget(config, {
        ...target,
        scratchBucket: 'dosvit-local-other-probe',
      }),
    ).toThrow(/invocation-owned scratch bucket/u)
  })

  it('rejects a source/scratch collision and non-local source name', () => {
    expect(() =>
      assertLocalObjectRestoreTarget(
        { ...config, bucket: 'customer-files' },
        target,
      ),
    ).toThrow(/installation-owned source/u)
    expect(() =>
      assertLocalObjectRestoreTarget(
        { ...config, bucket: target.scratchBucket },
        target,
      ),
    ).toThrow(/installation-owned source/u)
  })

  it('requires an explicit unpredictable installation identifier', () => {
    expect(
      readLocalInstallationId({
        DOSVIT_LOCAL_INSTALLATION_ID: target.installationId,
      }),
    ).toBe(target.installationId)
    expect(() =>
      readLocalInstallationId({
        DOSVIT_LOCAL_INSTALLATION_ID: '00000000-0000-0000-0000-000000000000',
      }),
    ).toThrow(/unpredictable UUIDv4/u)
  })
})
