export const createJobsHealthHandler = (input: {
  readonly isReady: () => boolean | Promise<boolean>
}): ((request: Request) => Promise<Response>) => {
  const respond = (status: number, state: 'live' | 'not-ready' | 'ready') =>
    Response.json(
      {
        service: 'dosvit-jobs',
        state,
      },
      {
        status,
        headers: {
          'cache-control': 'no-store',
        },
      },
    )

  return async (request) => {
    const pathname = new URL(request.url).pathname
    if (pathname === '/health' || pathname === '/health/live') {
      return respond(200, 'live')
    }
    if (pathname === '/ready' || pathname === '/health/ready') {
      const ready = await Promise.resolve(input.isReady()).catch(() => false)
      return ready ? respond(200, 'ready') : respond(503, 'not-ready')
    }
    return Response.json(
      {
        error: 'not-found',
      },
      {
        status: 404,
        headers: {
          'cache-control': 'no-store',
        },
      },
    )
  }
}
