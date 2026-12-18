import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  createDeterministicTestObjectBody,
  deterministicTestObjectMinimumSize,
  deterministicTestObjectSha256,
  normalizeDeterministicTestObjectIdentity,
} from './test-fixture-content'

const identityWithoutSize = {
  objectId: '40000000-0000-4000-8000-000000000001',
  ownerFeature: 'static-pages',
  originalName: 'вигадане-зображення.png',
  mediaType: 'image/png',
} as const
const identity = {
  ...identityWithoutSize,
  sizeBytes: deterministicTestObjectMinimumSize(identityWithoutSize),
} as const

describe('deterministic test object content', () => {
  it('produces stable, checksummed, decodable fixture signatures', () => {
    const first = createDeterministicTestObjectBody(identity)
    const second = createDeterministicTestObjectBody(identity)

    expect(first).toEqual(second)
    expect(first).toHaveLength(identity.sizeBytes)
    expect([...first.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
    const imageHeader = new DataView(
      first.buffer,
      first.byteOffset,
      first.byteLength,
    )
    expect(imageHeader.getUint32(16)).toBeGreaterThan(1)
    expect(imageHeader.getUint32(20)).toBeGreaterThan(1)
    expect(deterministicTestObjectSha256(identity)).toBe(
      createHash('sha256').update(first).digest('hex'),
    )
  })

  it('keeps distinct object identities distinct', () => {
    expect(
      deterministicTestObjectSha256({
        ...identity,
        objectId: '40000000-0000-4000-8000-000000000002',
      }),
    ).not.toBe(deterministicTestObjectSha256(identity))
  })

  it('normalizes undersized selected assets without shrinking larger requests', () => {
    const undersized = normalizeDeterministicTestObjectIdentity({
      ...identityWithoutSize,
      sizeBytes: 43_000,
    })
    const oversized = normalizeDeterministicTestObjectIdentity({
      ...identityWithoutSize,
      sizeBytes: identity.sizeBytes + 1_000,
    })

    expect(undersized.sizeBytes).toBe(identity.sizeBytes)
    expect(createDeterministicTestObjectBody(undersized)).toHaveLength(
      identity.sizeBytes,
    )
    expect(oversized.sizeBytes).toBe(identity.sizeBytes + 1_000)
  })

  it('rejects unnormalized selected assets at the byte-generation boundary', () => {
    expect(() =>
      createDeterministicTestObjectBody({
        ...identityWithoutSize,
        sizeBytes: deterministicTestObjectMinimumSize(identityWithoutSize) - 1,
      }),
    ).toThrow(`must be at least ${identity.sizeBytes} bytes`)
  })
})
