<script setup lang="ts">
import { useLandingClient } from '@dosvit/landing/runtime/client'
import LandingPageSurface from '@dosvit/landing/runtime/page-surface'
import { useLandingSurfaceBindings } from '@dosvit/landing/runtime/surface'
import { useAsyncData, useHead } from 'nuxt/app'

const client = useLandingClient()
const bindings = useLandingSurfaceBindings()
const {
  data: page,
  error,
  pending,
} = await useAsyncData('landing-host-root', () => client.page({}))

useHead({
  title: () => `${bindings.municipality.name} · Головна`,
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

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
