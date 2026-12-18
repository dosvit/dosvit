<script setup lang="ts">
import { createError, navigateTo, useRoute } from 'nuxt/app'

import { resolveStaticPagesLegacyRedirect } from '../../legacy-redirect'

const route = useRoute()
const canonicalPath = resolveStaticPagesLegacyRedirect(route.path)

if (!canonicalPath) {
  throw createError({
    statusCode: 404,
    message: 'Сторінку не знайдено',
  })
}

await navigateTo(
  {
    path: canonicalPath,
    query: route.query,
    hash: route.hash,
  },
  {
    redirectCode: 301,
    replace: true,
  },
)
</script>

<template>
  <p aria-live="polite">Переходимо на актуальну адресу…</p>
</template>
