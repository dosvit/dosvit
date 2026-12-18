import { describe, expect, it } from 'vitest'

import {
  maximumStoredObjectUploadBytes,
  storedObjectUploadInputSchema,
} from './stored-objects'

describe('stored object contract', () => {
  it('accepts a bounded passive document', () => {
    const file = new File(['рішення'], 'rishennia.txt', {
      type: 'text/plain; charset=utf-8',
    })

    expect(
      storedObjectUploadInputSchema.parse({
        ownerFeature: 'documents',
        file,
      }),
    ).toEqual({ ownerFeature: 'documents', file })
  })

  it.each([
    new File(['<script>'], 'unsafe.html', { type: 'text/html' }),
    new File(['<svg/>'], 'unsafe.svg', { type: 'image/svg+xml' }),
    new File([], 'empty.pdf', { type: 'application/pdf' }),
    new File(
      [new Uint8Array(maximumStoredObjectUploadBytes + 1)],
      'oversized.pdf',
      { type: 'application/pdf' },
    ),
  ])('rejects active content or an oversized file', (file) => {
    expect(() =>
      storedObjectUploadInputSchema.parse({
        ownerFeature: 'documents',
        file,
      }),
    ).toThrow()
  })
})
