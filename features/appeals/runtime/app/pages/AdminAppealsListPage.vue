<script setup lang="ts">
import type { AppealStatusBehavior } from '@dosvit/contracts/appeals'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useHead, useRoute, useRouter } from 'nuxt/app'
import { computed, ref } from 'vue'

import {
  appealBehaviorLabels,
  appealTypeLabels,
  createAdminAppealListInput,
  formatAppealDateTime,
} from '../../appeals-view'
import { useAppealsClient } from '../../use-appeals-client'
import AppealStatusBadge from '../components/AppealStatusBadge.vue'
import AppealsAdminNav from '../components/AppealsAdminNav.vue'

const client = useAppealsClient()
const recordForms = {
  one: 'запис',
  few: 'записи',
  many: 'записів',
} as const
const route = useRoute()
const router = useRouter()
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const privacy = ref<'all' | 'public' | 'private'>('all')
const behaviors = ref<AppealStatusBehavior[]>([])
const page = ref(Math.max(1, Number(route.query.page) || 1))
const exportingFormat = ref<'csv' | 'xlsx' | null>(null)
const exportError = ref('')
const exportResult = ref<{
  readonly download: {
    readonly url: string
    readonly filename: string
    readonly expiresAt: string
  }
  readonly rowCount: number
} | null>(null)

const request = () =>
  createAdminAppealListInput({
    query: query.value,
    page: page.value,
    privacy: privacy.value,
    behaviors: behaviors.value,
  })

const { data, error, pending, refresh } = await useAsyncData(
  'appeals-admin-list',
  () => client.admin.list(request()),
)

const privacyItems: { value: 'all' | 'public' | 'private'; label: string }[] = [
  { value: 'all', label: 'Усі' },
  { value: 'public', label: 'Публічні' },
  { value: 'private', label: 'Приватні' },
]
const behaviorItems = (
  Object.entries(appealBehaviorLabels) as [AppealStatusBehavior, string][]
).map(([value, label]) => ({ value, label }))

const pageCount = computed(() =>
  data.value
    ? Math.max(1, Math.ceil(data.value.total / data.value.pageSize))
    : 1,
)

const apply = async (): Promise<void> => {
  page.value = 1
  await router.replace({
    query: query.value.trim() ? { q: query.value.trim() } : {},
  })
  await refresh()
}

const reset = async (): Promise<void> => {
  query.value = ''
  privacy.value = 'all'
  behaviors.value = []
  await apply()
}

const movePage = async (next: number): Promise<void> => {
  page.value = next
  await router.replace({ query: { ...route.query, page: String(next) } })
  await refresh()
}

const exportRows = async (format: 'csv' | 'xlsx'): Promise<void> => {
  exportingFormat.value = format
  exportError.value = ''
  exportResult.value = null
  try {
    exportResult.value = await client.admin.export({
      filters: request(),
      format,
    })
  } catch {
    exportError.value =
      'Експорт не створено. Перевірте розширений дозвіл або звузьте вибірку.'
  } finally {
    exportingFormat.value = null
  }
}

useHead({ title: 'Журнал звернень · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy appeals-admin-list">
    <header class="dv-page-header">
      <div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Повний реєстр</p><h1 class="dv-page-header__title">Журнал звернень</h1></div>
      <UButton to="/appeals/new" icon="i-lucide-plus">Зареєструвати</UButton>
    </header>
    <AppealsAdminNav />

    <form class="dv-filter-bar appeals-admin-list__filters" @submit.prevent="apply">
      <UFormField label="Пошук">
        <UInput v-model="query" type="search" maxlength="200" placeholder="Номер, текст або автор" icon="i-lucide-search" />
      </UFormField>
      <UFormField label="Приватність">
        <USelect v-model="privacy" :items="privacyItems" value-key="value" />
      </UFormField>
      <UFormField label="Стан" class="appeals-admin-list__behaviors">
        <UCheckboxGroup v-model="behaviors" :items="behaviorItems" value-key="value" orientation="horizontal" />
      </UFormField>
      <div class="dv-filter-bar__actions">
        <UButton type="submit" :loading="pending">Застосувати</UButton>
        <UButton type="button" color="neutral" variant="outline" @click="reset">Очистити</UButton>
      </div>
    </form>

    <section class="appeals-admin-list__export" aria-labelledby="appeals-export-title">
      <div>
        <strong id="appeals-export-title">Експорт поточної вибірки</strong>
        <span>Файл містить персональні дані та доступний за короткочасним приватним посиланням.</span>
      </div>
      <div class="dv-actions appeals-admin-list__export-actions">
        <UButton color="neutral" icon="i-lucide-download" :loading="exportingFormat === 'csv'" :disabled="exportingFormat !== null" @click="exportRows('csv')">{{ exportingFormat === 'csv' ? 'Створюємо CSV…' : 'CSV' }}</UButton>
        <UButton color="neutral" icon="i-lucide-download" :loading="exportingFormat === 'xlsx'" :disabled="exportingFormat !== null" @click="exportRows('xlsx')">{{ exportingFormat === 'xlsx' ? 'Створюємо XLSX…' : 'XLSX' }}</UButton>
      </div>
      <p v-if="exportError" role="alert">{{ exportError }}</p>
      <p v-if="exportResult" class="appeals-admin-list__export-ready" aria-live="polite">
        Готово: {{ exportResult.rowCount }}
        {{ ukrainianPlural(exportResult.rowCount, recordForms) }}.
        <a :href="exportResult.download.url" :download="exportResult.download.filename" target="_blank" rel="noopener noreferrer">Завантажити {{ exportResult.download.filename }}</a>
        <small>Посилання діє до {{ formatAppealDateTime(exportResult.download.expiresAt) }}.</small>
      </p>
    </section>

    <p v-if="pending" class="dv-state" aria-live="polite">Завантажуємо журнал…</p>
    <section v-else-if="error" class="dv-state" role="alert"><h2>Журнал не завантажено</h2><UButton color="neutral" @click="refresh()">Повторити</UButton></section>
    <template v-else-if="data">
      <div class="appeals-admin-list__count">
        <strong>
          {{ data.total }} {{ ukrainianPlural(data.total, recordForms) }}
        </strong>
        <span>Сторінка {{ data.page }} з {{ pageCount }}</span>
      </div>
      <div class="dv-table-scroll appeals-admin-list__table-wrap" tabindex="0" role="region" aria-label="Журнал звернень">
        <table>
          <thead><tr><th>Звернення</th><th>Автор</th><th>Канал</th><th>Приватність</th><th>Відповідальний</th><th>Стан</th><th>Оновлено</th><th><span class="sr-only">Дія</span></th></tr></thead>
          <tbody>
            <tr v-for="appeal in data.items" :key="appeal.id">
              <td><strong>{{ appeal.number }}</strong><small>{{ appealTypeLabels[appeal.type] }} · {{ appeal.topic.label }}</small></td>
              <td><strong>{{ appeal.author.displayName }}</strong><small>{{ appeal.author.email ?? appeal.author.phone ?? 'Контакт не вказано' }}</small></td>
              <td class="appeals-admin-list__nowrap">{{ appeal.source === 'citizen' ? 'Онлайн' : 'Працівник' }}</td>
              <td><span :class="appeal.isPublic ? 'public' : 'private'">{{ appeal.isPublic ? 'Публічне' : 'Приватне' }}</span></td>
              <td>{{ appeal.responsible?.title ?? 'Не призначено' }}</td>
              <td class="appeals-admin-list__nowrap"><AppealStatusBadge :behavior="appeal.status.behavior" :label="appeal.status.label" /></td>
              <td class="appeals-admin-list__nowrap">{{ formatAppealDateTime(appeal.updatedAt) }}</td>
              <td><NuxtLink :to="`/appeals/${appeal.id}`">Відкрити <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink></td>
            </tr>
            <tr v-if="!data.items.length"><td colspan="8">За цими фільтрами звернень немає.</td></tr>
          </tbody>
        </table>
      </div>
      <nav class="appeals-admin-list__pager" aria-label="Сторінки журналу">
        <UButton color="neutral" variant="outline" icon="i-lucide-arrow-left" :disabled="data.page <= 1" @click="movePage(data.page - 1)">Назад</UButton>
        <UButton color="neutral" variant="outline" trailing-icon="i-lucide-arrow-right" :disabled="data.page >= pageCount" @click="movePage(data.page + 1)">Далі</UButton>
      </nav>
    </template>
  </main>
</template>

<style scoped>
.appeals-admin-list {
  grid-template-columns: minmax(0, 1fr);
}

/*
 * Two tracks rather than the bar's auto-fit ones: search and privacy share the
 * first row, and the six state checkboxes need the wide track to themselves or
 * they wrap one per line. The actions sit beside them in the narrow track.
 */
.appeals-admin-list__filters {
  grid-template-columns: minmax(0, 2fr) minmax(12rem, 1fr);
  margin-bottom: 0;
}

.appeals-admin-list__behaviors :deep([data-slot='fieldset']) {
  flex-wrap: wrap;
  gap: var(--dv-space-2) var(--dv-space-5);
}

/* The bar lets a pair of buttons claim two tracks; here they share the state
   row instead of dropping onto a row of their own. The extra class outranks
   the bar's `:has()` rule. */
.appeals-admin-list .appeals-admin-list__filters > .dv-filter-bar__actions {
  grid-column: auto;
  justify-content: end;
}

.appeals-admin-list__export {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--dv-space-3) var(--dv-space-4);
  align-items: center;
  padding: var(--dv-space-4);
  border-left: 5px solid var(--dv-warning);
  background: var(--dv-warning-soft);
}

.appeals-admin-list__export > div:first-child {
  display: grid;
  gap: var(--dv-space-1);
}

.appeals-admin-list__export span,
.appeals-admin-list__export small {
  color: var(--dv-text);
  font-size: var(--dv-text-xs);
}

.appeals-admin-list__export > p {
  grid-column: 1 / -1;
  margin: 0;
}

.appeals-admin-list__export-ready a,
.appeals-admin-list__export-ready small {
  display: block;
  margin-top: var(--dv-space-1);
}

.appeals-admin-list__export-ready a {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
}

.appeals-admin-list__count,
.appeals-admin-list__pager {
  display: flex;
  justify-content: space-between;
  gap: var(--dv-space-4);
  color: var(--dv-text-muted);
}

/* The table scrolls inside this box; it is sized to fit the admin column at
   desktop widths, so the scroll only appears on narrower screens. */
.appeals-admin-list__table-wrap {
  background: var(--dv-surface);
}

.appeals-admin-list table {
  width: 100%;
  min-width: 58rem;
  border-collapse: collapse;
}

.appeals-admin-list th,
.appeals-admin-list td {
  padding: var(--dv-space-3);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  text-align: left;
  vertical-align: middle;
}

.appeals-admin-list tbody tr:last-child td {
  border-bottom: 0;
}

.appeals-admin-list th {
  color: var(--dv-text-muted);
  background: var(--dv-surface-sunken);
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
  white-space: nowrap;
}

.appeals-admin-list td {
  font-size: var(--dv-text-sm);
}

.appeals-admin-list td strong,
.appeals-admin-list td small {
  display: block;
}

.appeals-admin-list td small {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  overflow-wrap: break-word;
}

.appeals-admin-list__nowrap,
.appeals-admin-list td a {
  white-space: nowrap;
}

.appeals-admin-list td a {
  display: inline-flex;
  gap: var(--dv-space-1);
  align-items: center;
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.appeals-admin-list td .public,
.appeals-admin-list td .private {
  padding: var(--dv-space-1) var(--dv-space-2);
  color: var(--dv-text);
  background: var(--dv-success-soft);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  white-space: nowrap;
}

.appeals-admin-list td .private {
  background: var(--dv-warning-soft);
}

.appeals-admin-list__pager {
  justify-content: flex-end;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}

@media (max-width: 42rem) {
  .appeals-admin-list__filters,
  .appeals-admin-list__export {
    grid-template-columns: minmax(0, 1fr);
  }

  .appeals-admin-list .appeals-admin-list__filters > .dv-filter-bar__actions {
    justify-content: start;
  }
}
</style>
