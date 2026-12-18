<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'
import { useLandingSurfaceBindings } from '../../landing-surface'
import { useLandingClient } from '../../use-landing-client'
import LandingPageSurface from '../components/LandingPageSurface.vue'

const client = useLandingClient()
const bindings = useLandingSurfaceBindings()
const {
  data: page,
  error,
  pending,
} = await useAsyncData('landing-public-page', () => client.page({}))

useHead({
  title: () => `${bindings.municipality.name} · Головна сторінка`,
  meta: [
    {
      name: 'description',
      content: `Офіційна головна сторінка громади ${bindings.municipality.name}.`,
    },
  ],
})
</script>

<template>
  <p v-if="pending" class="dv-state" aria-live="polite">
    Завантажуємо головну сторінку…
  </p>
  <section v-else-if="error" class="dv-state" role="alert">
    <h1>Головна сторінка тимчасово недоступна</h1>
    <p>Оновіть сторінку або спробуйте трохи пізніше.</p>
  </section>
  <LandingPageSurface
    v-else-if="page"
    :page="page"
    :bindings="bindings"
  />
</template>

<style scoped>
</style>
