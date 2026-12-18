import { readImagorConfig } from '@dosvit/storage/config'
import { createImagorUrl } from '@dosvit/storage/imagor'
import { beforeEach, describe, expect, it } from 'vitest'

import imagor from './functions/imagor'
import { createPreviewRuntimeEnvironment } from './preview-environment'

const origin = 'https://deploy-preview-42--dosvit.netlify.app'
const municipalityId = '00000000-0000-4000-8000-000000000001'
const objectKey = `originals/${municipalityId}/news/20000000-0000-4000-8000-000000000001.jpg`
const environment = {
  NETLIFY_DB_URL:
    'postgresql://neondb_owner:npg_preview_secret@ep-preview.neon.tech/neondb',
}

const request = (url: string): Request => new Request(url)

describe('the Imagor stand-in', () => {
  beforeEach(() => {
    for (const [name, value] of Object.entries(
      createPreviewRuntimeEnvironment(environment, origin),
    )) {
      process.env[name] = value
    }
    process.env.NETLIFY_DB_URL = environment.NETLIFY_DB_URL
  })

  it('sends a signed transform to the original it was derived from', async () => {
    /*
     * Built by the API's own URL builder rather than by hand: the point of the
     * test is that whatever `createImagorUrl` emits, this function can read.
     */
    const signed = createImagorUrl(
      readImagorConfig(createPreviewRuntimeEnvironment(environment, origin)),
      municipalityId,
      objectKey,
      { mode: 'fit-in', width: 1280, height: 720, smart: true, format: 'webp' },
    )
    expect(signed.startsWith(`${origin}/.netlify/functions/imagor/`)).toBe(true)

    const response = await imagor(request(signed))

    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe(
      `/__s3/dosvit-preview-images/${objectKey}`,
    )
  })

  it('refuses a transform nothing on the site signed', async () => {
    const signed = createImagorUrl(
      readImagorConfig(createPreviewRuntimeEnvironment(environment, origin)),
      municipalityId,
      objectKey,
      { width: 320, height: 240 },
    )
    // Ask for a larger picture under the signature issued for a smaller one.
    const forged = signed.replace('320x240', '3200x2400')

    expect((await imagor(request(forged))).status).toBe(404)
    expect(
      (
        await imagor(
          request(
            `${origin}/.netlify/functions/imagor/unsafe/320x240/${municipalityId}/news/20000000-0000-4000-8000-000000000001.jpg`,
          ),
        )
      ).status,
    ).toBe(404)
  })

  it.each([
    'not-a-uuid/news/20000000-0000-4000-8000-000000000001.jpg',
    `${municipalityId}/news/../../etc/passwd`,
    `${municipalityId}/news/no-extension`,
  ])('refuses a source path it cannot vouch for: %s', async (source) => {
    const secret = createPreviewRuntimeEnvironment(environment, origin)
      .DOSVIT_IMAGOR_SECRET as string
    const { signImagorPath } = await import('@dosvit/storage/imagor')
    const path = `320x240/${source}`

    const response = await imagor(
      request(
        `${origin}/.netlify/functions/imagor/${signImagorPath(path, secret)}/${path}`,
      ),
    )

    expect(response.status).toBe(404)
  })
})
