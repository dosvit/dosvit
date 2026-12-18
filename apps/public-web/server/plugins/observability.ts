import { startNodeObservability } from '@dosvit/observability'

import {
  getServerRequestObservation,
  setServerRequestObservation,
} from '../utils/observability'

const runtime = startNodeObservability({
  serviceName: 'dosvit-public-web',
  serviceVersion: process.env.DOSVIT_PUBLIC_WEB_APP_VERSION ?? 'unknown',
})

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('request', (event) => {
    const observation = runtime.startServerRequest({
      method: getMethod(event),
      pathname: getRequestURL(event).pathname,
      ...(getHeader(event, 'x-request-id')
        ? { requestId: getHeader(event, 'x-request-id') }
        : {}),
      ...(getHeader(event, 'traceparent')
        ? { traceparent: getHeader(event, 'traceparent') }
        : {}),
    })
    setServerRequestObservation(event, observation)
    setResponseHeader(event, 'x-request-id', observation.requestId)
  })

  nitroApp.hooks.hook('afterResponse', (event) => {
    getServerRequestObservation(event)?.finish({
      status: event.node.res.statusCode,
    })
  })

  nitroApp.hooks.hook('error', (error, context) => {
    if (context.event) {
      const statusCode = (error as { readonly statusCode?: unknown }).statusCode
      getServerRequestObservation(context.event)?.finish({
        status: typeof statusCode === 'number' ? statusCode : 500,
      })
    }
  })

  nitroApp.hooks.hook('close', () => runtime.shutdown())
})
