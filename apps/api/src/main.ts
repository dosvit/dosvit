import { createApiRuntime } from './runtime'

/*
 * The long-running Bun server. Everything the API is made of lives in
 * `runtime.ts`; this file owns only the socket and the shutdown sequence, so
 * hosts that hand us a request instead of a port — Netlify Functions for the
 * seeded deploy preview — reuse the composition root rather than restate it.
 */
const port = Number(Bun.env.DOSVIT_API_PORT ?? '4000')

if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error('DOSVIT_API_PORT must be an integer between 1 and 65535.')
}

const runtime = createApiRuntime(Bun.env)

const server = Bun.serve({
  hostname: Bun.env.DOSVIT_API_HOST ?? '127.0.0.1',
  port,
  fetch(request, server) {
    if (new URL(request.url).pathname === '/rpc/municipality-import')
      server.timeout(request, 120)
    return runtime.fetch(request)
  },
})

console.log(`DOSVIT API listening on ${server.url}`)

let shuttingDown = false
const shutdown = async (): Promise<void> => {
  if (shuttingDown) {
    return
  }
  shuttingDown = true
  await server.stop()
  await runtime.close()
}

process.once('SIGINT', () => void shutdown())
process.once('SIGTERM', () => void shutdown())
