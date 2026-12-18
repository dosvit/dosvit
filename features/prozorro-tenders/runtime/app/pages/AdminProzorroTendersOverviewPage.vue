<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'

import { formatProzorroDateTime } from '../../prozorro-tenders-view'
import { useProzorroTendersClient } from '../../use-prozorro-tenders-client'
import ProzorroAdminNav from '../components/ProzorroAdminNav.vue'

const client = useProzorroTendersClient()
const { data, error, pending, refresh } = await useAsyncData(
  'prozorro-tenders-admin-overview',
  () => client.admin.overview({}),
)

const runStateLabel = (state: 'running' | 'succeeded' | 'failed'): string =>
  ({
    running: 'Виконується',
    succeeded: 'Успішно',
    failed: 'Помилка',
  })[state]

useHead({ title: 'Імпорт Prozorro · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy prozorro-admin">
    <header class="dv-page-header"><div class="dv-page-header__text"><div><p class="dv-page-header__eyebrow">Зовнішні дані</p><h1 class="dv-page-header__title">Імпорт Prozorro</h1></div></div></header>
    <ProzorroAdminNav />
    <p class="dv-notice">
      Закупівлі оновлює фонове завдання. Тут можна перевірити результат
      останнього запуску та обсяг змін у публічному каталозі.
    </p>
    <p v-if="pending" class="state">Завантажуємо стан…</p>
    <section v-else-if="error" class="state" role="alert"><h2>Стан не завантажено</h2><button type="button" @click="refresh()">Повторити</button></section>
    <template v-else-if="data">
      <section class="prozorro-admin__metrics">
        <article><span>Актуальні закупівлі</span><strong>{{ data.currentTenderCount }}</strong></article>
        <article><span>Збережена історія</span><strong>{{ data.retainedTenderCount }}</strong></article>
        <article><span>Останній запуск</span><strong class="small">{{ data.lastImport ? runStateLabel(data.lastImport.state) : 'Ще не було' }}</strong><small>{{ formatProzorroDateTime(data.lastImport?.finishedAt ?? null) }}</small></article>
      </section>
      <section v-if="data.lastImport" class="prozorro-admin__run">
        <header>
          <div>
            <p>Останнє оновлення</p>
            <h2>{{ formatProzorroDateTime(data.lastImport.startedAt) }}</h2>
          </div>
          <span :data-state="data.lastImport.state">{{ runStateLabel(data.lastImport.state) }}</span>
        </header>
        <dl>
          <div><dt>Знайдено</dt><dd>{{ data.lastImport.discovered }}</dd></div>
          <div><dt>Отримано</dt><dd>{{ data.lastImport.fetched }}</dd></div>
          <div><dt>Створено</dt><dd>{{ data.lastImport.created }}</dd></div>
          <div><dt>Оновлено</dt><dd>{{ data.lastImport.updated }}</dd></div>
          <div><dt>Без змін</dt><dd>{{ data.lastImport.unchanged }}</dd></div>
          <div><dt>Відхилено</dt><dd>{{ data.lastImport.rejected }}</dd></div>
          <div><dt>Переведено в історію</dt><dd>{{ data.lastImport.retired }}</dd></div>
        </dl>
        <p v-if="data.lastImport.failureCode" class="failure">
          Оновлення не завершилося. Перевірте журнал фонового завдання або
          зверніться до оператора платформи.
        </p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.prozorro-admin > header p,
.prozorro-admin__run header p { margin: 0; color: var(--dv-text); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.prozorro-admin h1 { margin: var(--dv-space-1) 0 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }

.prozorro-admin__metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--dv-space-3); }
.prozorro-admin__metrics article { display: grid; gap: var(--dv-space-2); min-height: 10rem; padding: var(--dv-space-4); background: var(--dv-surface-sunken); }
.prozorro-admin__metrics span { color: var(--dv-text-muted); font-weight: var(--dv-weight-bold); }
.prozorro-admin__metrics strong { align-self: end; font-size: 3.5rem; letter-spacing: var(--dv-tracking-tight); }
.prozorro-admin__metrics strong.small { font-size: 1.8rem; }
.prozorro-admin__metrics small { color: var(--dv-text-muted); }
.prozorro-admin__run { padding: var(--dv-space-5); border: var(--dv-border-width) solid var(--dv-border); }
.prozorro-admin__run header { display: flex; align-items: start; justify-content: space-between; gap: var(--dv-space-4); }
.prozorro-admin__run h2 { margin: var(--dv-space-1) 0 0; overflow-wrap: anywhere; }
.prozorro-admin__run header > span { padding: var(--dv-space-2) var(--dv-space-2); color: var(--dv-text-inverse); background: var(--dv-text-subtle); font-weight: var(--dv-weight-bold); }
.prozorro-admin__run header > span[data-state='succeeded'] { background: var(--dv-surface-inverse); }
.prozorro-admin__run header > span[data-state='failed'] { background: var(--dv-accent); }
.prozorro-admin__run dl { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: var(--dv-space-2); margin: var(--dv-space-5) 0 0; }
.prozorro-admin__run dl div { padding: var(--dv-space-3); background: var(--dv-surface-sunken); }
.prozorro-admin__run dt { color: var(--dv-text-muted); font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); }
.prozorro-admin__run dd { margin: var(--dv-space-1) 0 0; font-size: var(--dv-text-2xl); font-weight: var(--dv-weight-bold); }
.failure { padding: var(--dv-space-3); background: var(--dv-accent-soft); }
.state { padding: var(--dv-space-16) var(--dv-space-8); border: 1px dashed var(--dv-border-strong); text-align: center; }
.state button { padding: var(--dv-space-3) var(--dv-space-3); border: 0; color: var(--dv-accent-contrast); background: var(--dv-accent); font: inherit; font-weight: var(--dv-weight-bold); }
@media (max-width: 64rem) { .prozorro-admin__metrics { grid-template-columns: 1fr; } .prozorro-admin__run dl { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 36rem) { .prozorro-admin__run dl { grid-template-columns: 1fr 1fr; } }
</style>
