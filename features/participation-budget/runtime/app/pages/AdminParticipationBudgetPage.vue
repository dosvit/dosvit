<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import { useAsyncData, useHead } from 'nuxt/app'
import { nextTick, ref, watchEffect } from 'vue'

import { useParticipationBudgetClient } from '../../use-participation-budget-client'

const client = useParticipationBudgetClient()
const providerBaseUrl = ref('')
const saving = ref(false)
const message = ref('')
const { data, error, pending, refresh } = await useAsyncData(
  'participation-budget-admin-overview',
  () => client.admin.overview({}),
)

watchEffect(() => {
  providerBaseUrl.value = data.value?.settings.providerBaseUrl ?? ''
})
const { markSaved } = useUnsavedChanges(providerBaseUrl)
markSaved()

const save = async (): Promise<void> => {
  if (!data.value) return
  saving.value = true
  message.value = ''
  try {
    await client.admin.updateSettings({
      expectedRevision: data.value.settings.revision,
      providerBaseUrl: providerBaseUrl.value.trim() || null,
    })
    await refresh()
    await nextTick()
    markSaved()
    message.value = 'Налаштування збережено.'
  } catch {
    message.value =
      'Не вдалося зберегти. Перевірте HTTPS-адресу, оновіть сторінку та повторіть.'
  } finally {
    saving.value = false
  }
}

const formatDateTime = (value: string): string =>
  new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(value))

useHead({ title: 'Бюджет участі · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy pb-admin">
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Зовнішня інтеграція</p>
      <h1 class="dv-page-header__title">Бюджет участі</h1></div></header>

    <p v-if="pending" class="dv-state">Завантажуємо…</p>
    <section v-else-if="error" class="dv-state" role="alert">
      <h2>Налаштування не завантажено</h2>
      <button type="button" @click="refresh()">Повторити</button>
    </section>

    <template v-else-if="data">
      <section class="dv-notice">
        <strong>Платформа працює окремо</strong>
        <p>
          DOSVIT показує збережений огляд сесії та безпечні зовнішні посилання.
          Подання проєктів, вхід і голосування залишаються на платформі бюджету
          участі. Автоматичне оновлення огляду не вмикається, доки чинний API
          постачальника не буде перевірено.
        </p>
      </section>

      <form class="dv-form pb-admin__form" @submit.prevent="save">
        <header>
          <div>
            <p>Підключення громади</p>
            <h2>Адреса платформи</h2>
          </div>
        </header>
        <p>
          Вкажіть кореневу HTTPS-адресу без шляху, параметрів і даних для входу.
          Наприклад: <code>https://participation.example.test/</code>
        </p>
        <label>
          <span>HTTPS-адреса</span>
          <input
            v-model="providerBaseUrl"
            type="url"
            maxlength="2048"
            placeholder="https://participation.example.test/"
            autocomplete="url"
          />
          <small>Залиште поле порожнім, щоб прибрати публічний перехід.</small>
        </label>
        <footer>
          <button type="submit" :disabled="saving">
            {{ saving ? 'Зберігаємо…' : 'Зберегти' }}
          </button>
          <span aria-live="polite">{{ message }}</span>
        </footer>
      </form>

      <section class="pb-admin__status">
        <header>
          <p>Публічний результат</p>
          <strong>
            {{
              data.presentation.status === 'cached-summary'
                ? 'Огляд доступний'
                : data.presentation.status === 'external-link-only'
                  ? 'Лише зовнішнє посилання'
                  : 'Не підключено'
            }}
          </strong>
        </header>

        <template v-if="data.presentation.status === 'cached-summary'">
          <dl>
            <div>
              <dt>Збережено</dt>
              <dd>{{ formatDateTime(data.presentation.snapshot.capturedAt) }}</dd>
            </div>
            <div>
              <dt>Проєктів у сесії</dt>
              <dd>{{ data.presentation.snapshot.projectsCount }}</dd>
            </div>
            <div>
              <dt>Карток в огляді</dt>
              <dd>{{ data.presentation.snapshot.projects.length }}</dd>
            </div>
          </dl>
          <a
            :href="data.presentation.links.home"
            target="_blank"
            rel="noopener noreferrer"
          >
            Перевірити платформу
            <UIcon name="i-lucide-external-link" aria-hidden="true" />
          </a>
        </template>
        <template v-else-if="data.presentation.status === 'external-link-only'">
          <p v-if="data.presentation.reason === 'provider-changed'">
            Адреса відрізняється від адреси збереженого огляду. Старі дані
            утримуються, але не показуються публічно.
          </p>
          <p v-else>Для цієї адреси ще немає збереженого огляду.</p>
          <a
            :href="data.presentation.links.home"
            target="_blank"
            rel="noopener noreferrer"
          >
            Перевірити платформу
            <UIcon name="i-lucide-external-link" aria-hidden="true" />
          </a>
        </template>
        <p v-else>Адресу платформи не вказано.</p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.pb-admin > header p,
.pb-admin__form header p,
.pb-admin__status header p {
  margin: 0;
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}
.pb-admin h1 {
  margin: var(--dv-space-1) 0 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}


.pb-admin__form, .pb-admin__status {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-5);
  border: var(--dv-border-width) solid var(--dv-border);
}
.pb-admin__form > header, .pb-admin__status > header {
  display: flex;
  justify-content: space-between;
  gap: var(--dv-space-4);
}
.pb-admin__form h2 { margin: var(--dv-space-1) 0 0; font-size: 1.8rem; }
.pb-admin__form code { overflow-wrap: anywhere; }
.pb-admin__form label { display: grid; gap: var(--dv-space-2); }
.pb-admin__form label > span { font-weight: var(--dv-weight-bold); }
.pb-admin__form input {
  min-height: 2.85rem;
  padding: var(--dv-space-2) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  font: inherit;
}
.pb-admin__form small { color: var(--dv-text-muted); }
.pb-admin__form footer { display: flex; gap: var(--dv-space-4); align-items: center; }
.pb-admin button, .pb-admin__state button {
  min-height: 2.7rem;
  padding: var(--dv-space-2) var(--dv-space-4);
  border: 0;
  color: var(--dv-accent-contrast);
  background: var(--dv-accent);
  font: inherit;
  font-weight: var(--dv-weight-bold);
}
.pb-admin button:disabled { opacity: 0.55; }
.pb-admin__status dl { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--dv-space-4); margin: 0; }
.pb-admin__status dl > div { padding: var(--dv-space-4); background: var(--dv-surface-sunken); }
.pb-admin__status dt { color: var(--dv-text-muted); font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.pb-admin__status dd { margin: var(--dv-space-1) 0 0; font-size: var(--dv-text-lg); font-weight: var(--dv-weight-bold); }
.pb-admin__status a { width: fit-content; color: var(--dv-text); font-weight: var(--dv-weight-bold); }

@media (max-width: 42rem) {
  .pb-admin__form > header, .pb-admin__form footer, .pb-admin__status > header { flex-direction: column; }
  .pb-admin__status dl { grid-template-columns: 1fr; }
}
</style>
