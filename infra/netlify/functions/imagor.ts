import { signImagorPath } from '@dosvit/storage/imagor'
import {
  createPreviewRuntimeEnvironment,
  previewObjectRoot,
} from '../preview-environment'

/*
 * Stands in for Imagor on a deploy preview.
 *
 * Imagor is a container, and Netlify runs none, so a preview cannot resize
 * anything. What it can do is answer the URLs the API already signs: every
 * transform request ends in the original it was derived from — Imagor's own
 * `{municipality}/{feature}/{file}` source path — so this hands the browser
 * that original and lets it scale the picture down itself.
 *
 * The signature is still checked. It costs one HMAC and keeps the preview
 * honest about which URLs the API actually issued; an unsigned request is a
 * request nothing on this site produced.
 */

const mountPath = '/.netlify/functions/imagor'

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const featurePattern = /^[a-z][a-z0-9-]{0,62}$/u
const filenamePattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.[a-z0-9]{1,10}$/u

const notFound = (): Response =>
  new Response('Not found', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  })

export default async (request: Request): Promise<Response> => {
  const url = new URL(request.url)
  const segments = url.pathname
    .slice(mountPath.length)
    .split('/')
    .filter(Boolean)

  // `{signature}/{…transform}/{municipality}/{feature}/{file}`
  const [signature, ...path] = segments
  if (!signature || path.length < 3) {
    return notFound()
  }

  const { DOSVIT_IMAGOR_SECRET: secret } = createPreviewRuntimeEnvironment(
    process.env,
    url.origin,
  )
  if (!secret || signImagorPath(path.join('/'), secret) !== signature) {
    return notFound()
  }

  const [municipalityId, feature, filename] = path.slice(-3)
  if (
    !municipalityId ||
    !feature ||
    !filename ||
    !uuidPattern.test(municipalityId) ||
    !featurePattern.test(feature) ||
    !filenamePattern.test(filename)
  ) {
    return notFound()
  }

  return new Response(null, {
    status: 302,
    headers: {
      location: `/${previewObjectRoot}/originals/${municipalityId}/${feature}/${filename}`,
      'cache-control': 'public, max-age=3600',
    },
  })
}
