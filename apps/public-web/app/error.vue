<script setup lang="ts">
import dosvitLogoUrl from '@dosvit/design-assets/logo.svg?url'
import { computed } from 'vue'
import type { NuxtError } from '#app'

const props = defineProps<{
  readonly error: NuxtError
}>()

const isNotFound = computed(() => props.error.statusCode === 404)
const statusLabel = computed(() => (isNotFound.value ? '404' : 'На жаль'))
const title = computed(() =>
  isNotFound.value ? 'Сторінку не знайдено' : 'Сторінка тимчасово недоступна',
)
const description = computed(() =>
  isNotFound.value
    ? 'Можливо, адресу змінено або матеріал більше не оприлюднений.'
    : 'Спробуйте відкрити сторінку ще раз. Якщо проблема не зникне, поверніться на головну.',
)

const retry = (): void => {
  void clearError()
}

const goHome = (): void => {
  void clearError({ redirect: '/' })
}

useHead({ title: () => `${title.value} · DOSVIT` })
</script>

<template>
  <main class="public-error">
    <section aria-labelledby="public-error-title">
      <img :src="dosvitLogoUrl" alt="DOSVIT" />
      <p>{{ statusLabel }}</p>
      <h1 id="public-error-title">{{ title }}</h1>
      <span>{{ description }}</span>
      <div>
        <button v-if="!isNotFound" type="button" @click="retry">
          Спробувати ще раз
        </button>
        <button type="button" :class="{ secondary: !isNotFound }" @click="goHome">
          На головну
        </button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.public-error {
  display: grid;
  min-height: 100vh;
  padding: var(--dv-section-gap);
  place-items: center;
  color: var(--dv-text-inverse);
  background: linear-gradient(147deg, color-mix(in oklab, var(--dv-warning) 92%, transparent), color-mix(in oklab, var(--dv-accent) 96%, transparent)),
    var(--dv-surface-inverse);
  font-family: "Montserrat", "Helvetica Neue", sans-serif;
}

.public-error section {
  width: min(100%, 58rem);
}

.public-error img {
  width: 7.5rem;
  margin-bottom: var(--dv-section-gap);
  filter: brightness(0) invert(1);
}

.public-error p,
.public-error h1,
.public-error span {
  margin: 0;
}

.public-error p {
  font-size: var(--dv-title-page);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.public-error h1 {
  max-width: 13ch;
  margin-top: var(--dv-space-8);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.public-error span {
  display: block;
  max-width: 52rem;
  margin-top: var(--dv-space-6);
  color: var(--dv-text-inverse-muted);
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-normal);
}

.public-error div {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-3);
  margin-top: var(--dv-space-8);
}

.public-error button {
  min-height: 3.25rem;
  padding: 0 var(--dv-space-6);
  color: var(--dv-text);
  background: var(--dv-surface);
  border: 2px solid var(--dv-border);
  border-radius: 0.25rem;
  font: inherit;
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.public-error button.secondary {
  color: var(--dv-text-inverse);
  background: transparent;
}

.public-error button:focus-visible {
  outline: 3px solid var(--dv-text);
  outline-offset: 3px;
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
