import { type ApiRuntime, createApiRuntime } from '@dosvit/api/runtime'
import { createPreviewRuntimeEnvironment } from '../preview-environment'

/*
 * The DOSVIT API, mounted as a Netlify Function.
 *
 * `createApiRuntime` is the same composition root the Bun server uses, so a
 * deploy preview answers `/rpc` with the real API rather than a stand-in. The
 * public site never calls this directly: the browser talks to the Nuxt host's
 * own `/rpc` proxy, which forwards here server-side.
 *
 * No `path` is declared, so the function keeps its default
 * `/.netlify/functions/api` URL. Netlify matches functions before redirects
 * and before static assets, and the Nitro server function already claims
 * `/*`; leaving this one on the reserved prefix keeps the two from racing for
 * the same request.
 */

const mountPath = '/.netlify/functions/api'

/*
 * Built on the first request, not at module scope: the object store and image
 * endpoints hang off whichever origin the preview was reached on — its branch
 * URL, its deploy URL, or a custom domain — and only a request knows which.
 */
let runtime: ApiRuntime | undefined

export default async (request: Request): Promise<Response> => {
  const url = new URL(request.url)
  runtime ??= createApiRuntime({
    ...process.env,
    ...createPreviewRuntimeEnvironment(process.env, url.origin),
  })

  const target = new URL(
    `${url.pathname.slice(mountPath.length) || '/'}${url.search}`,
    url.origin,
  )
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD'

  return runtime.fetch(
    new Request(target, {
      method: request.method,
      headers: request.headers,
      // A streamed body needs half-duplex opt-in, which is not yet in the
      // DOM lib's `RequestInit`.
      ...(hasBody
        ? ({ body: request.body, duplex: 'half' } as RequestInit)
        : {}),
    }),
  )
}
