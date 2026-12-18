import {
  abortNavigation,
  createError,
  defineNuxtRouteMiddleware,
} from 'nuxt/app'

import { findAdminFeatureByPath } from '../platform/features'
import { usePlatformBootstrap } from '../platform/use-platform-bootstrap'

export default defineNuxtRouteMiddleware(async (to) => {
  const compiledFeature = findAdminFeatureByPath(to.path)

  if (!compiledFeature) {
    return
  }

  const { data: state } = await usePlatformBootstrap()

  if (state.value?.status !== 'ready') {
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
