<script setup lang="ts">
import type { MunicipalityFeedbackStatus } from '@dosvit/contracts/municipality-profile'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, reactive } from 'vue'

import { useMunicipalityProfileClient } from '../../use-municipality-profile-client'
import MunicipalityProfileAdminNav from '../components/MunicipalityProfileAdminNav.vue'

const client = useMunicipalityProfileClient()
const newAppealForms = {
  one: 'нове звернення',
  few: 'нові звернення',
  many: 'нових звернень',
} as const
const fileForms = {
  one: 'файл',
  few: 'файли',
  many: 'файлів',
} as const
const filters = reactive<{
  page: number
  pageSize: number
  status: MunicipalityFeedbackStatus | undefined
  search: string
}>({ page: 1, pageSize: 20, status: undefined, search: '' })
const { data, error, refresh, status } = await useAsyncData(
  'municipality-feedback-admin-list',
  () =>
    client.feedback.admin.list({
      page: filters.page,
      pageSize: filters.pageSize,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.search.trim() ? { search: filters.search.trim() } : {}),
    }),
)
const pages = computed(() =>
  Math.max(1, Math.ceil((data.value?.total ?? 0) / filters.pageSize)),
)
const applyFilters = async (): Promise<void> => {
  filters.page = 1
  await refresh()
}
const movePage = async (next: number): Promise<void> => {
  filters.page = Math.min(Math.max(1, next), pages.value)
  await refresh()
}
const formatDate = (value: string): string =>
  new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(value))

useHead({ title: 'Зворотний зв’язок · Адміністрування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy feedback-list">
    <MunicipalityProfileAdminNav />
    <header class="dv-page-header">
      <div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Вхідні повідомлення</p><h1 class="dv-page-header__title">Зворотний зв’язок</h1><span class="dv-page-header__lead">Переглядайте звернення з контактної сторінки, залишайте службовий коментар і позначайте опрацьовані.</span></div>
      <aside class="dv-page-header__aside"><b>{{ data?.newCount ?? '—' }}</b><span>{{ ukrainianPlural(data?.newCount ?? 0, newAppealForms) }}</span></aside>
    </header>

    <form class="feedback-filters" role="search" @submit.prevent="applyFilters">
      <label><span>Пошук</span><input v-model="filters.search" placeholder="Тема, ім’я, email або текст" /></label>
      <label><span>Статус</span><select v-model="filters.status"><option :value="undefined">Усі</option><option value="new">Нові</option><option value="processed">Опрацьовані</option></select></label>
      <button type="submit">Застосувати</button>
    </form>

    <div v-if="error" class="feedback-alert" role="alert">Не вдалося завантажити звернення. Повторіть спробу.</div>
    <div v-else-if="status === 'pending'" class="feedback-empty">Завантаження…</div>
    <div v-else-if="!data?.items.length" class="feedback-empty"><b>Звернень не знайдено</b><span>Змініть фільтри або зачекайте на нові повідомлення.</span></div>
    <section v-else class="feedback-table" aria-label="Звернення">
      <article v-for="item in data.items" :key="item.id">
        <div>
          <NuxtLink :to="`/municipality-profile/feedback/${item.id}`">{{ item.subject }}</NuxtLink>
          <span>{{ item.name }}</span>
        </div>
        <span :class="['status', `status--${item.status}`]">{{ item.status === 'new' ? 'Нове' : 'Опрацьоване' }}</span>
        <span>{{ formatDate(item.submittedAt) }}</span>
        <span>{{ item.attachmentCount ? `${item.attachmentCount} ${ukrainianPlural(item.attachmentCount, fileForms)}` : 'Без файлів' }}<small v-if="item.hasStaffComment">Є коментар</small></span>
      </article>
    </section>

    <footer v-if="data?.items.length" class="pagination"><button type="button" :disabled="filters.page <= 1" @click="movePage(filters.page - 1)"><UIcon name="i-lucide-arrow-left" aria-hidden="true" /> Назад</button><span>Сторінка {{ filters.page }} з {{ pages }}</span><button type="button" :disabled="filters.page >= pages" @click="movePage(filters.page + 1)">Далі <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></button></footer>
  </main>
</template>

<style scoped>
.feedback-list > header { display: flex; gap: var(--dv-space-8); align-items: flex-end; justify-content: space-between; margin-bottom: var(--dv-space-6); }
.feedback-list > header p { margin: 0; color: var(--ui-primary, var(--dv-accent)); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.feedback-list > header h1 { margin: var(--dv-space-2) 0 var(--dv-space-2); font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.feedback-list > header > div > span { display: block; max-width: 700px; color: var(--ui-text-muted, var(--dv-text-muted)); font-size: var(--dv-text-sm); line-height: var(--dv-leading-normal); }
.feedback-list > header aside { display: grid; min-width: 120px; padding: var(--dv-space-4); background: var(--ui-bg-elevated, var(--dv-surface)); border-top: .3rem solid var(--ui-primary, var(--dv-accent)); text-align: center; }
.feedback-list > header aside b { font-size: 2rem; }
.feedback-list > header aside span { color: var(--ui-text-muted, var(--dv-text-muted)); font-size: var(--dv-text-2xs); }
.feedback-filters { display: grid; grid-template-columns: 1fr 220px auto; gap: var(--dv-space-3); align-items: end; margin-bottom: var(--dv-space-4); padding: var(--dv-space-4); background: var(--ui-bg-elevated, var(--dv-surface)); border: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); }
.feedback-filters label { display: grid; gap: var(--dv-space-1); }
.feedback-filters label > span { font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); }
.feedback-filters input,.feedback-filters select { width: 100%; padding: var(--dv-space-3); background: var(--ui-bg, var(--dv-surface)); border: var(--dv-border-width) solid var(--ui-border-accented, var(--dv-border)); font: inherit; }
.feedback-filters button,.pagination button { padding: var(--dv-space-3) var(--dv-space-4); color: var(--dv-text-inverse); background: var(--ui-primary, var(--dv-accent)); border: 0; font: inherit; font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); }
.feedback-table { overflow: hidden; background: var(--ui-bg-elevated, var(--dv-surface)); border: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); }
.feedback-table article { display: grid; grid-template-columns: minmax(230px, 1fr) 120px 180px 120px; gap: var(--dv-space-4); align-items: center; padding: var(--dv-space-4); }
.feedback-table article + article { border-top: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); }
.feedback-table article > div { display: grid; gap: var(--dv-space-1); }
.feedback-table article a { color: var(--ui-text, var(--dv-text)); font-weight: var(--dv-weight-bold); text-decoration: none; }
.feedback-table article a:hover { color: var(--ui-primary, var(--dv-accent)); }
.feedback-table article > div span,.feedback-table article > span { color: var(--ui-text-muted, var(--dv-text-muted)); font-size: var(--dv-text-xs); }
.feedback-table article > span:last-child { display: grid; gap: var(--dv-space-1); }
.feedback-table small { font-size: var(--dv-text-2xs); }
.status { justify-self: start; padding: var(--dv-space-1) var(--dv-space-2); font-weight: var(--dv-weight-bold); }


.pagination { display: flex; gap: var(--dv-space-4); align-items: center; justify-content: flex-end; padding-top: var(--dv-space-4); color: var(--ui-text-muted, var(--dv-text-muted)); font-size: var(--dv-text-xs); }
.pagination button:disabled { opacity: .45; }
.feedback-empty,.feedback-alert { display: grid; gap: var(--dv-space-2); padding: var(--dv-space-8); background: var(--ui-bg-elevated, var(--dv-surface)); border: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); text-align: center; }
.feedback-empty span { color: var(--ui-text-muted, var(--dv-text-muted)); font-size: var(--dv-text-xs); }
.feedback-alert { border-left: .35rem solid var(--ui-error, var(--dv-accent)); }
@media (max-width: 850px) { .feedback-table article { grid-template-columns: 1fr auto; } .feedback-table article > span:nth-child(3),.feedback-table article > span:nth-child(4) { grid-column: 1; } }
@media (max-width: 600px) { .feedback-list > header { align-items: stretch; flex-direction: column; } .feedback-filters { grid-template-columns: 1fr; } .feedback-list > header aside { align-self: start; } }
</style>
