<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useHead } from 'nuxt/app'

import {
  appealTypeLabels,
  createAdminAppealListInput,
  formatAppealDateTime,
} from '../../appeals-view'
import { useAppealsClient } from '../../use-appeals-client'
import AppealStatusBadge from '../components/AppealStatusBadge.vue'
import AppealsAdminNav from '../components/AppealsAdminNav.vue'

const client = useAppealsClient()
const attemptForms = {
  one: 'спроба',
  few: 'спроби',
  many: 'спроб',
} as const
const filters = createAdminAppealListInput()
const { data, error, pending, refresh } = await useAsyncData(
  'appeals-admin-dashboard',
  async () => {
    const [statistics, appeals, notifications] = await Promise.all([
      client.admin.statistics(filters),
      client.admin.list({ ...filters, pageSize: 8 }),
      client.admin.notifications.list({
        appealId: null,
        states: ['pending', 'failed'],
        page: 1,
        pageSize: 8,
      }),
    ])
    return { statistics, appeals, notifications }
  },
)

useHead({ title: 'Звернення громадян · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy appeals-dashboard">
    <header class="dv-page-header">
      <div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Службовий журнал</p><h1 class="dv-page-header__title">Звернення громадян</h1></div>
      <NuxtLink to="/appeals/new"><UIcon name="i-lucide-plus" aria-hidden="true" /> Зареєструвати звернення</NuxtLink>
    </header>
    <AppealsAdminNav />

    <p v-if="pending" class="dv-state" aria-live="polite">Завантажуємо службові дані…</p>
    <section v-else-if="error" class="dv-state appeals-dashboard__state--error" role="alert">
      <h2>Панель не завантажено</h2>
      <p>Перевірте доступ до модуля або повторіть запит.</p>
      <button type="button" @click="refresh()">Повторити</button>
    </section>

    <template v-else-if="data">
      <section class="appeals-dashboard__metrics" aria-label="Ключові показники">
        <article><span>Усього</span><strong>{{ data.statistics.total }}</strong></article>
        <article><span>Авторів</span><strong>{{ data.statistics.uniqueAuthors }}</strong></article>
        <article><span>Публічні</span><strong>{{ data.statistics.public }}</strong></article>
        <article><span>Приватні</span><strong>{{ data.statistics.private }}</strong></article>
      </section>

      <div class="appeals-dashboard__columns">
        <section class="appeals-dashboard__panel">
          <header><div><span>01</span><h2>За поточним станом</h2></div></header>
          <div class="appeals-dashboard__bars">
            <div v-for="item in data.statistics.byStatus" :key="item.key">
              <span>{{ item.label }}</span><strong>{{ item.count }}</strong>
              <i :style="{ width: `${data.statistics.total ? (item.count / data.statistics.total) * 100 : 0}%` }" />
            </div>
            <p v-if="!data.statistics.byStatus.length">Даних ще немає.</p>
          </div>
        </section>
        <section class="appeals-dashboard__panel">
          <header><div><span>02</span><h2>За типом</h2></div></header>
          <ul class="appeals-dashboard__counts">
            <li v-for="item in data.statistics.byType" :key="item.key">
              <span>{{ appealTypeLabels[item.key as keyof typeof appealTypeLabels] ?? item.label }}</span><strong>{{ item.count }}</strong>
            </li>
          </ul>
        </section>
      </div>

      <section class="appeals-dashboard__panel">
        <header>
          <div><span>03</span><h2>Останні звернення</h2></div>
          <NuxtLink to="/appeals/list">Увесь журнал <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
        </header>
        <div class="dv-table-scroll appeals-dashboard__table-wrap">
          <table>
            <thead><tr><th>Номер / тема</th><th>Автор</th><th>Приватність</th><th>Стан</th><th>Оновлено</th><th><span class="sr-only">Дія</span></th></tr></thead>
            <tbody>
              <tr v-for="appeal in data.appeals.items" :key="appeal.id">
                <td><strong>{{ appeal.number }}</strong><small>{{ appeal.topic.label }}</small></td>
                <td>{{ appeal.author.displayName }}</td>
                <td><span :class="appeal.isPublic ? 'privacy-public' : 'privacy-private'">{{ appeal.isPublic ? 'Публічне' : 'Приватне' }}</span></td>
                <td><AppealStatusBadge :behavior="appeal.status.behavior" :label="appeal.status.label" /></td>
                <td>{{ formatAppealDateTime(appeal.updatedAt) }}</td>
                <td><NuxtLink :to="`/appeals/${appeal.id}`">Відкрити <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink></td>
              </tr>
              <tr v-if="!data.appeals.items.length"><td colspan="6">Звернень ще немає.</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="appeals-dashboard__panel appeals-dashboard__delivery">
        <header>
          <div><span>04</span><h2>Доставка повідомлень</h2></div>
          <NuxtLink to="/notifications">
            Керувати чергою
            <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </NuxtLink>
        </header>
        <p>
          Фоновий обробник автоматично повторює тимчасово невдалі доставки.
          На сторінці черги можна повторити або скасувати запит і керувати
          блокуваннями адрес.
        </p>
        <ul v-if="data.notifications.items.length">
          <li v-for="delivery in data.notifications.items" :key="delivery.id">
            <span :data-state="delivery.state">{{ delivery.state === 'failed' ? 'Помилка' : 'Очікує' }}</span>
            <strong>{{ delivery.templateKey }}</strong>
            <small>
              {{ delivery.attemptCount }}
              {{ ukrainianPlural(delivery.attemptCount, attemptForms) }} ·
              {{ formatAppealDateTime(delivery.updatedAt) }}
            </small>
          </li>
        </ul>
        <p v-else>Невідправлених повідомлень немає.</p>
      </section>
    </template>
  </main>
</template>

<style scoped>

.appeals-dashboard__heading,
.appeals-dashboard__panel > header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--dv-space-4);
}



.appeals-dashboard h1 {
  margin: var(--dv-space-1) 0 0;
  color: var(--dv-text);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}



.appeals-dashboard__metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1px;
  background: var(--dv-surface-muted);
}

.appeals-dashboard__metrics article {
  display: grid;
  padding: var(--dv-space-5);
  background: var(--dv-surface);
}

.appeals-dashboard__metrics span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.appeals-dashboard__metrics strong {
  margin-top: var(--dv-space-1);
  font-size: 2.6rem;
  line-height: var(--dv-leading-tight);
}

.appeals-dashboard__columns {
  display: grid;
  grid-template-columns: 1.35fr 0.65fr;
  gap: var(--dv-space-4);
}

.appeals-dashboard__panel {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-5);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

.appeals-dashboard__panel > header > div {
  display: flex;
  align-items: center;
  gap: var(--dv-space-2);
}

.appeals-dashboard__panel h2 {
  margin: 0;
  font-size: var(--dv-text-xl);
}

.appeals-dashboard__panel header span,
.appeals-dashboard__panel header a,
.appeals-dashboard table a {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.appeals-dashboard__bars {
  display: grid;
  gap: var(--dv-space-3);
}

.appeals-dashboard__bars > div {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: var(--dv-space-1) var(--dv-space-4);
}

.appeals-dashboard__bars i {
  grid-column: 1 / -1;
  min-width: 2px;
  height: 0.28rem;
  background: var(--dv-accent);
}

.appeals-dashboard__counts,
.appeals-dashboard__delivery ul {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.appeals-dashboard__counts li {
  display: flex;
  justify-content: space-between;
  gap: var(--dv-space-4);
  padding: var(--dv-space-3) 0;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.appeals-dashboard__table-wrap {
  overflow-x: auto;
}

.appeals-dashboard table {
  width: 100%;
  border-collapse: collapse;
}

.appeals-dashboard th,
.appeals-dashboard td {
  padding: var(--dv-space-3);
  border-top: var(--dv-border-width) solid var(--dv-border);
  text-align: left;
  vertical-align: middle;
}

.appeals-dashboard th {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

.appeals-dashboard td strong,
.appeals-dashboard td small {
  display: block;
}

.appeals-dashboard td small {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
}

.privacy-public,
.privacy-private {
  display: inline-block;
  padding: var(--dv-space-1) var(--dv-space-2);
  color: var(--dv-text);
  background: var(--dv-success-soft);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.privacy-private {
  color: var(--dv-text);
  background: var(--dv-warning-soft);
}

.appeals-dashboard__delivery > p {
  max-width: 60rem;
  margin: 0;
  color: var(--dv-text-muted);
}

.appeals-dashboard__delivery li {
  display: grid;
  grid-template-columns: 6rem 1fr auto;
  gap: var(--dv-space-4);
  padding: var(--dv-space-3) 0;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.appeals-dashboard__delivery li > span {
  color: var(--dv-text);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.appeals-dashboard__delivery li > span[data-state='failed'] {
  color: var(--dv-text);
}



.appeals-dashboard__state--error {
  color: var(--dv-text);
  background: var(--dv-accent-soft);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}

@media (max-width: 58rem) {
  .appeals-dashboard__columns {
    grid-template-columns: 1fr;
  }

  .appeals-dashboard__metrics {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 42rem) {


  .appeals-dashboard__delivery li {
    grid-template-columns: 1fr;
    gap: var(--dv-space-1);
  }
}
</style>
