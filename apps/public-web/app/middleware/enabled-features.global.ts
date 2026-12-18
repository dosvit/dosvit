import {
  abortNavigation,
  createError,
  defineNuxtRouteMiddleware,
  navigateTo,
} from 'nuxt/app'

import {
  findPublicFeatureByPath,
  isPublicHostOwnedPath,
  resolvePublicLegacyRedirect,
} from '../platform/features'
import { usePlatformClient } from '../platform/platform-client'
import { usePlatformBootstrap } from '../platform/use-platform-bootstrap'

export default defineNuxtRouteMiddleware(async (to) => {
  const { data: state } = await usePlatformBootstrap()

  if (state.value?.status !== 'ready') {
    return
  }

  if (isPublicHostOwnedPath(to.path)) {
    return
  }

  const legacyRedirect = await usePlatformClient().legacyRedirect({
    fromPath: to.path,
  })
  const targetPath = resolvePublicLegacyRedirect(
    to.path,
    legacyRedirect.redirect,
    state.value.bootstrap.navigation,
  )
  if (targetPath) {
    return navigateTo(
      { path: targetPath, query: to.query, hash: to.hash },
      { redirectCode: 301, replace: true },
    )
  }

  const compiledFeature = findPublicFeatureByPath(to.path)
  if (!compiledFeature) {
    return
  }

  const isEnabled = state.value.bootstrap.navigation.enabledFeatures.some(
    (feature) => feature.key === compiledFeature.key,
  )

  if (!isEnabled) {
    return abortNavigation(
      createError({
        statusCode: 404,
        message: 'Цей модуль не ввімкнено для громади',
      }),
    )
  }
})
