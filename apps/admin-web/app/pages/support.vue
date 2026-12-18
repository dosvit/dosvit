<script setup lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports lint/correctness/noUnusedVariables: Vue script-setup bindings are consumed by the template.
import { computed, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useRuntimeConfig, useState } from '#app'

import { createAdminSupportReport } from '@/platform/support-report'
import { usePlatformBootstrap } from '@/platform/use-platform-bootstrap'

const route = useRoute()
const { data: platformState } = await usePlatformBootstrap()
const municipality = computed(() =>
  platformState.value?.status === 'ready'
    ? platformState.value.bootstrap.municipality
    : null,
)
const helpdeskUrl = useRuntimeConfig().public.dosvitSupportUrl || ''
const reportOccurredAt = useState('dosvit-admin-support-occurred-at', () =>
  new Date().toISOString(),
)
const copied = ref(false)
const copyError = ref(false)
const form = reactive({ summary: '', steps: '', expected: '', actual: '' })

const report = computed(() => {
  const current = municipality.value
  if (!current) return ''
  return createAdminSupportReport({
    municipalityName: current.name,
    municipalityKey: current.key,
    hostname: current.hostname,
    pagePath: route.fullPath,
    occurredAt: reportOccurredAt.value,
    summary: form.summary,
    steps: form.steps,
    expected: form.expected,
    actual: form.actual,
  })
})

const copyReport = async (): Promise<void> => {
  copied.value = false
  copyError.value = false
  try {
    await navigator.clipboard.writeText(report.value)
    copied.value = true
  } catch {
    copyError.value = true
  }
}

useHead({ title: 'Підтримка · Керування' })
</script>

<template>
  <main v-if="municipality" class="dv-page is-wide dv-stack is-cozy support-page">
    <header class="dv-page-header support-heading">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Допомога</p>
        <h1 class="dv-page-header__title">Повідомити про проблему</h1>
        <span class="dv-page-header__lead">
          Опишіть дію й результат. Ми додамо лише безпечний технічний контекст
          громади — без токенів та даних облікового запису.
        </span>
      </div>
      <UIcon name="i-lucide-life-buoy" aria-hidden="true" />
    </header>

    <UAlert
      color="warning"
      variant="subtle"
      title="Не додавайте персональні дані або секрети"
      description="Не вставляйте паролі, токени, паспортні дані, особисті звернення чи приватні вкладення."
    />

    <form class="support-form" @submit.prevent="copyReport">
      <label>
        <span>Коротко</span>
        <input
          v-model="form.summary"
          required
          maxlength="300"
          placeholder="Наприклад: не публікується документ"
        />
      </label>
      <label>
        <span>Що ви робили</span>
        <textarea
          v-model="form.steps"
          required
          maxlength="4000"
          rows="6"
          placeholder="Опишіть кроки по черзі"
        />
      </label>
      <div class="support-form__columns">
        <label>
          <span>Що мало статися</span>
          <textarea v-model="form.expected" maxlength="2000" rows="4" />
        </label>
        <label>
          <span>Що сталося</span>
          <textarea
            v-model="form.actual"
            required
            maxlength="2000"
            rows="4"
          />
        </label>
      </div>
      <footer>
        <UButton type="submit" icon="i-lucide-copy">
          Скопіювати звіт
        </UButton>
        <UButton
          v-if="helpdeskUrl"
          :to="helpdeskUrl"
          target="_blank"
          rel="noopener noreferrer"
          color="neutral"
          variant="outline"
          trailing-icon="i-lucide-external-link"
        >
          Відкрити службу підтримки
        </UButton>
        <span v-if="copied" class="dv-notice is-success" role="status">
          Звіт скопійовано. Вставте його у звернення.
        </span>
        <span v-else-if="copyError" class="dv-notice is-danger" role="alert">
          Не вдалося скопіювати. Виділіть текст у попередньому перегляді.
        </span>
      </footer>
    </form>

    <section class="support-preview" aria-labelledby="support-preview-title">
      <header>
        <div>
          <p>Перевірка перед надсиланням</p>
          <h2 id="support-preview-title">Попередній перегляд</h2>
        </div>
        <UBadge color="neutral" variant="subtle">
          {{ municipality.shortName }}
        </UBadge>
      </header>
      <textarea
        :value="report"
        aria-label="Текст звіту для копіювання"
        readonly
        rows="18"
      />
    </section>
  </main>
</template>

<style scoped>

.support-heading,
.support-preview > header,
.support-form footer {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
  justify-content: space-between;
}

.support-heading p,
.support-preview header p {
  margin: 0;
  color: var(--dv-text);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.support-heading h1 {
  margin: var(--dv-space-1) 0 var(--dv-space-2);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.support-heading span {
  color: var(--dv-text-muted);
  line-height: var(--dv-leading-normal);
}

.support-heading > svg {
  flex: 0 0 auto;
  width: clamp(3.5rem, 8vw, 6rem);
  height: clamp(3.5rem, 8vw, 6rem);
  padding: var(--dv-space-4);
  color: white;
  background: var(--dosvit-gradient);
}

.support-form,
.support-preview {
  display: grid;
  gap: var(--dv-space-4);
  padding: clamp(1rem, 2vw, 1.5rem);
  border: var(--dv-border-width) solid var(--dv-border);
  background: white;
}

.support-form label {
  display: grid;
  gap: var(--dv-space-2);
}

.support-form label > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.support-form input,
.support-form textarea,
.support-preview textarea {
  width: 100%;
  padding: var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0;
  background: white;
  color: inherit;
  font: inherit;
  line-height: var(--dv-leading-normal);
  resize: vertical;
}

.support-form__columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--dv-space-4);
}

.support-form footer {
  justify-content: flex-start;
  flex-wrap: wrap;
}





.support-preview h2 {
  margin: var(--dv-space-1) 0 0;
  font-size: var(--dv-text-2xl);
}

.support-preview textarea {
  background: var(--dv-surface-sunken);
  font-family: ui-monospace, "SFMono-Regular", monospace;
  font-size: var(--dv-text-xs);
}

@media (max-width: 48rem) {
  .support-heading,
  .support-form footer,
  .support-preview > header {
    align-items: flex-start;
  }

  .support-heading > svg {
    width: 3.25rem;
    height: 3.25rem;
    padding: var(--dv-space-3);
  }

  .support-form__columns {
    grid-template-columns: 1fr;
  }
}
</style>
