<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import { useAsyncData, useHead } from 'nuxt/app'
import { nextTick, ref, watchEffect } from 'vue'

import { useBudgetSimulatorClient } from '../../use-budget-simulator-client'

const client = useBudgetSimulatorClient()
const providerPath = ref('')
const saving = ref(false)
const message = ref('')
const { data, error, pending, refresh } = await useAsyncData(
  'budget-simulator-admin-overview',
  () => client.admin.overview({}),
)

watchEffect(() => {
  providerPath.value = data.value?.settings.providerPath ?? ''
})
const { markSaved } = useUnsavedChanges(providerPath)
markSaved()

const save = async (): Promise<void> => {
  if (!data.value) return
  saving.value = true
  message.value = ''
  try {
    await client.admin.updateSettings({
      expectedRevision: data.value.settings.revision,
      providerPath: providerPath.value.trim() || null,
    })
    await refresh()
    await nextTick()
    markSaved()
    message.value = 'Налаштування збережено.'
  } catch {
    message.value = 'Не вдалося зберегти. Оновіть сторінку та повторіть.'
  } finally {
    saving.value = false
  }
}

useHead({ title: 'Симулятор бюджету · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy simulator-admin">
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Зовнішня інтеграція</p>
      <h1 class="dv-page-header__title">Симулятор бюджету</h1></div></header>

    <p v-if="pending" class="dv-state">Завантажуємо…</p>
    <section v-else-if="error" class="dv-state" role="alert">
      <h2>Налаштування не завантажено</h2>
      <button type="button" @click="refresh()">Повторити</button>
    </section>
    <template v-else-if="data">
      <section class="dv-notice">
        <strong>Вбудовування тимчасово вимкнено</strong>
        <p>
          Поточний сервіс постачальника не пройшов перевірку безпечного HTTPS і
          вбудовування. Публічна сторінка показує лише перехід у новій вкладці.
        </p>
      </section>

      <form class="dv-form simulator-admin__form" @submit.prevent="save">
        <header>
          <div>
            <p>Сторінка у сервісі CASE Україна</p>
            <h2>Шлях громади</h2>
          </div>
        </header>
        <p>
          Введіть лише завершальну частину адреси. Домен і протокол задає
          DOSVIT, тому довільний сайт підключити неможливо.
        </p>
        <label>
          <span>https://simulator.cost.ua/</span>
          <input
            v-model="providerPath"
            maxlength="50"
            pattern="[a-z0-9](?:[a-z0-9_\-]{0,48}[a-z0-9])?"
            placeholder="nazva-hromady"
            autocomplete="off"
          />
          <small>Малі латинські літери, цифри, дефіс або підкреслення.</small>
        </label>
        <footer>
          <button type="submit" :disabled="saving">
            {{ saving ? 'Зберігаємо…' : 'Зберегти' }}
          </button>
          <span aria-live="polite">{{ message }}</span>
        </footer>
      </form>

      <section class="simulator-admin__preview">
        <p>Публічний результат</p>
        <template v-if="data.presentation.status === 'external-link-only'">
          <strong>{{ data.presentation.externalUrl }}</strong>
          <a
            :href="data.presentation.externalUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            Перевірити зовнішню сторінку
            <UIcon name="i-lucide-external-link" aria-hidden="true" />
          </a>
        </template>
        <strong v-else>Шлях громади не налаштовано.</strong>
      </section>
    </template>
  </main>
</template>

<style scoped>
.simulator-admin > header p,
.simulator-admin__form header p,
.simulator-admin__preview > p {
  margin: 0;
  color: var(--dv-text);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}
.simulator-admin h1 {
  margin: var(--dv-space-1) 0 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}


.simulator-admin__form,
.simulator-admin__preview {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-5);
  border: var(--dv-border-width) solid var(--dv-border);
}
.simulator-admin__form > header {
  display: flex;
  justify-content: space-between;
  gap: var(--dv-space-4);
}
.simulator-admin__form h2 {
  margin: var(--dv-space-1) 0 0;
  font-size: 1.8rem;
}
.simulator-admin__form label {
  display: grid;
  grid-template-columns: max-content minmax(12rem, 1fr);
  align-items: center;
}
.simulator-admin__form label > span {
  padding: var(--dv-space-3);
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  font-weight: var(--dv-weight-bold);
}
.simulator-admin__form input {
  min-height: 2.85rem;
  padding: var(--dv-space-2) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  font: inherit;
}
.simulator-admin__form small {
  grid-column: 2;
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
}
.simulator-admin__form footer {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
}
.simulator-admin button,
.simulator-admin__state button {
  min-height: 2.7rem;
  padding: var(--dv-space-2) var(--dv-space-4);
  border: 0;
  color: var(--dv-accent-contrast);
  background: var(--dv-accent);
  font: inherit;
  font-weight: var(--dv-weight-bold);
}
.simulator-admin button:disabled {
  opacity: 0.55;
}
.simulator-admin__preview strong {
  overflow-wrap: anywhere;
}
.simulator-admin__preview a {
  width: fit-content;
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
}

@media (max-width: 42rem) {
  .simulator-admin__form > header,
  .simulator-admin__form footer {
    flex-direction: column;
  }
  .simulator-admin__form label {
    grid-template-columns: 1fr;
  }
  .simulator-admin__form small {
    grid-column: 1;
  }
}
</style>
