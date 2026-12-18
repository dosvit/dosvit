import { describe, expect, it, vi } from 'vitest'
import { inspectMunicipalityCandidateObjects } from './postgres-municipality-blue-green-admission'
import type { LegacyS3BucketClient } from './s3-object-transfer'

const clientWithList = (
  listPage: LegacyS3BucketClient['listPage'],
): LegacyS3BucketClient => ({
  delete: vi.fn(),
  head: vi.fn(),
  listPage,
  put: vi.fn(),
  read: vi.fn(),
})

describe('municipality candidate object admission inventory', () => {
  it('rejects an insertion between exact-empty listing passes', async () => {
    let pass = 0
    const client = clientWithList(
      vi.fn(async () => {
        pass += 1
        return {
          items:
            pass === 1
              ? []
              : [{ objectKey: 'originals/fictional/late', byteSize: 1 }],
          nextCursor: null,
        }
      }),
    )
    await expect(
      inspectMunicipalityCandidateObjects({
        bucket: 'fictional-bucket',
        client,
        prefix: 'originals/fictional/',
        maximumBytes: 10,
        maximumObjects: 10,
      }),
    ).rejects.toThrow(/changed between listing passes/u)
  })

  it('rejects a deletion between listing passes', async () => {
    let pass = 0
    const client = clientWithList(
      vi.fn(async () => {
        pass += 1
        return {
          items:
            pass === 1
              ? [{ objectKey: 'originals/fictional/removed', byteSize: 1 }]
              : [],
          nextCursor: null,
        }
      }),
    )
    await expect(
      inspectMunicipalityCandidateObjects({
        bucket: 'fictional-bucket',
        client,
        prefix: 'originals/fictional/',
        maximumBytes: 10,
        maximumObjects: 10,
      }),
    ).rejects.toThrow(/changed between listing passes/u)
  })

  it('rejects a repeated opaque cursor instead of looping forever', async () => {
    const client = clientWithList(
      vi.fn(async () => ({ items: [], nextCursor: 'repeated' })),
    )
    await expect(
      inspectMunicipalityCandidateObjects({
        bucket: 'fictional-bucket',
        client,
        prefix: 'originals/fictional/',
        maximumBytes: 10,
        maximumObjects: 10,
      }),
    ).rejects.toThrow(/cursor did not advance/u)
    expect(client.listPage).toHaveBeenCalledTimes(2)
  })

  it('bounds endless empty pagination even when byte and object counts stay zero', async () => {
    let page = 0
    const client = clientWithList(
      vi.fn(async () => {
        page += 1
        return { items: [], nextCursor: `page-${page}` }
      }),
    )
    await expect(
      inspectMunicipalityCandidateObjects({
        bucket: 'fictional-bucket',
        client,
        prefix: 'originals/fictional/',
        maximumBytes: 0,
        maximumObjects: 0,
      }),
    ).rejects.toThrow(/pagination bound/u)
    expect(client.listPage).toHaveBeenCalledOnce()
  })
})
