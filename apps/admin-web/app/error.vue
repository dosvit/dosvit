<script setup lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports lint/correctness/noUnusedVariables: Vue script-setup bindings are consumed by the template.
import dosvitLogoUrl from '@dosvit/design-assets/logo.svg?url'
import { computed } from 'vue'
import type { NuxtError } from '#app'

const props = defineProps<{
  readonly error: NuxtError
}>()

const statusCode = computed(() => props.error.statusCode)
const title = computed(() => {
  if (statusCode.value === 404) return 'Сторінку не знайдено'
  if (statusCode.value === 403) return 'Недостатньо прав'
  return 'Панель тимчасово недоступна'
})
const description = computed(() => {
  if (statusCode.value === 404) {
    return 'Перевірте адресу або поверніться до огляду громади.'
  }
  if (statusCode.value === 403) {
    return 'Ваш обліковий запис не має дозволу на цю дію. Перевірте роль у команді громади.'
  }
  return 'Повторіть спробу. Якщо помилка не зникає, зафіксуйте час і сторінку для служби підтримки.'
})

const retry = (): void => {
  void clearError()
}

const goHome = (): void => {
  void clearError({ redirect: '/' })
}

useHead({ title: () => `${title.value} · Керування DOSVIT` })
</script>

<template>
  <UApp>
    <main class="admin-error">
      <section aria-labelledby="admin-error-title">
        <header>
          <img :src="dosvitLogoUrl" alt="DOSVIT" />
          <span>{{ statusCode }}</span>
        </header>
        <p>Керування громадою</p>
        <h1 id="admin-error-title">{{ title }}</h1>
        <div class="admin-error__rule" />
        <p class="admin-error__description">{{ description }}</p>
        <div class="admin-error__actions">
          <UButton v-if="statusCode !== 404 && statusCode !== 403" @click="retry">
            Спробувати ще раз
          </UButton>
          <UButton color="neutral" :variant="statusCode === 404 || statusCode === 403 ? 'solid' : 'outline'" @click="goHome">
            До огляду
          </UButton>
        </div>
      </section>
    </main>
  </UApp>
</template>

<style scoped>
.admin-error {
  display: grid;
  min-height: 100vh;
  padding: var(--dv-section-gap);
  place-items: center;
  color: var(--dv-text);
  background:
    linear-gradient(color-mix(in oklab, var(--dv-border) 52%, transparent) 1px, transparent 1px) 0 0 / 100% 72px,
    var(--dv-surface-sunken);
}

.admin-error > section {
  width: min(100%, 48rem);
  padding: var(--dv-section-gap);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  box-shadow: var(--dv-shadow-lg);
}

.admin-error header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.admin-error header img {
  width: 7rem;
}

.admin-error header span {
  color: var(--ui-primary, var(--dv-text));
  font-size: var(--dv-text-md);
  font-weight: var(--dv-weight-bold);
}

.admin-error > section > p,
.admin-error h1 {
  margin: 0;
}

.admin-error > section > p:first-of-type {
  margin-top: var(--dv-section-gap);
  color: var(--ui-primary, var(--dv-text));
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.admin-error h1 {
  max-width: 12ch;
  margin-top: var(--dv-space-2);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.admin-error__rule {
  width: 5rem;
  height: 0.35rem;
  margin-top: var(--dv-space-6);
  background: var(--dosvit-gradient, linear-gradient(147deg, var(--dv-warning), var(--dv-accent)));
}

.admin-error .admin-error__description {
  max-width: 42rem;
  margin-top: var(--dv-space-6);
  color: var(--dv-text-muted);
  line-height: var(--dv-leading-relaxed);
}

.admin-error__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-3);
  margin-top: var(--dv-space-8);
}
</style>
