import type { H3Event } from 'h3'

/*
 * The RPC proxy answers its own failures as JSON instead of throwing.
 *
 * A thrown error hands the request to Nuxt's error handler, which — for any
 * request it does not classify as JSON — renders the HTML error page by
 * re-running the app with the original request headers, cookie included. The
 * app's server-side RPC client reaches this proxy through the public origin,
 * so the error page for a failing proxy call made the same failing proxy call,
 * which rendered an error page, and so on: one held connection per level until
 * the runtime could not fetch anything at all. An RPC endpoint never renders a
 * page, so it never enters that handler.
 */
export const sendRpcProxyError = (
  event: H3Event,
  statusCode: number,
  message: string,
): { readonly statusCode: number; readonly message: string } => {
  setResponseStatus(event, statusCode)
  setResponseHeader(event, 'content-type', 'application/json; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'no-store')
  return { statusCode, message }
}
