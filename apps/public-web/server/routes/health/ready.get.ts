import { defineEventHandler, setResponseHeader, setResponseStatus } from 'h3'

const readinessTimeoutMilliseconds = 2_000

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  const config = useRuntimeConfig(event)

  try {
    const response = await fetch(
      new URL('/health/ready', `${config.dosvitApiBaseUrl}/`),
      {
        method: 'HEAD',
        signal: AbortSignal.timeout(readinessTimeoutMilliseconds),
      },
    )
    if (!response.ok) throw new Error('API is not ready')
    return {
      service: 'dosvit-public-web',
      state: 'ready',
    }
  } catch {
    setResponseStatus(event, 503)
    return {
      service: 'dosvit-public-web',
      state: 'not-ready',
    }
  }
})
