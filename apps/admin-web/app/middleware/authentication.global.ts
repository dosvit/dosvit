import { defineNuxtRouteMiddleware, navigateTo } from 'nuxt/app'

import { createAdminLoginUrl, isOauth2ProxyPath } from '../auth/routes'
import { useAdminSession } from '../auth/use-admin-session'

export default defineNuxtRouteMiddleware((to) => {
  if (isOauth2ProxyPath(to.path)) {
    return
  }

  const { session } = useAdminSession()
  if (session.value.status !== 'anonymous') {
    return
  }

  return navigateTo(createAdminLoginUrl(to.fullPath), {
    external: true,
    redirectCode: 302,
    replace: true,
  })
})
