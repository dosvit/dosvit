<script setup lang="ts">
import type {
  SurveyLifecycle,
  SurveyVisibility,
} from '@dosvit/contracts/survey'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useRoute, useRouter } from 'nuxt/app'
import { computed, ref } from 'vue'
import {
  formatSurveyDateTime,
  surveyLifecycleLabels,
  surveyVisibilityLabels,
} from '../../survey-view'
import { useSurveyClient } from '../../use-survey-client'
import SurveyAdminNav from '../components/SurveyAdminNav.vue'

const client = useSurveyClient()
const participantForms = {
  one: 'учасник',
  few: 'учасники',
  many: 'учасників',
} as const
const commentForms = {
  one: 'коментар',
  few: 'коментарі',
  many: 'коментарів',
} as const
const route = useRoute()
const router = useRouter()
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const lifecycle = ref<SurveyLifecycle[]>([])
const visibility = ref<SurveyVisibility[]>([])
const categoryIds = ref<string[]>([])
const order = ref<'recent' | 'oldest' | 'start-time'>('recent')
const page = ref(Math.max(1, Number(route.query.page) || 1))

const request = () => ({
  query: query.value.trim(),
  lifecycle: lifecycle.value,
  visibility: visibility.value,
  categoryIds: categoryIds.value,
  startsFrom: null,
  startsTo: null,
  page: page.value,
  pageSize: 50,
  order: order.value,
})

const { data, error, pending, refresh } = await useAsyncData(
  'survey-admin-list',
  async () => {
    const [list, references] = await Promise.all([
      client.admin.surveys.list(request()),
      client.admin.references({}),
    ])
    return { list, references }
  },
)

const pageCount = computed(() =>
  data.value
    ? Math.max(1, Math.ceil(data.value.list.total / data.value.list.pageSize))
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
  lifecycle.value = []
  visibility.value = []
  categoryIds.value = []
  order.value = 'recent'
  await apply()
}

const changePage = async (next: number): Promise<void> => {
  page.value = next
  await router.replace({ query: { ...route.query, page: String(next) } })
  await refresh()
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy survey-admin-list">
    <SurveyAdminNav />
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Зворотний зв’язок громади</p>
        <h1 class="dv-page-header__title">Опитування</h1>
        <span class="dv-page-header__lead">Чернетки, публікація, результати та модерація в одному місці.</span>
      </div>
      <UButton to="/survey/new" icon="i-lucide-plus">Нове опитування</UButton>
    </header>

    <UAlert
      v-if="error"
      color="error"
      title="Список не завантажено"
      description="Перевірте доступ або повторіть спробу."
    />

    <UCard>
      <form class="dv-filter-bar survey-admin-list__filters" @submit.prevent="apply">
        <UFormField label="Пошук">
          <UInput v-model="query" type="search" maxlength="200" placeholder="Назва опитування" />
        </UFormField>
        <UFormField label="Стан">
          <USelect
            v-model="lifecycle"
            multiple
            value-key="value"
            :items="[
              { label: 'Чернетка', value: 'draft' },
              { label: 'Заплановано', value: 'scheduled' },
              { label: 'Триває', value: 'active' },
              { label: 'Завершено', value: 'finished' },
              { label: 'В архіві', value: 'archived' },
            ]"
          />
        </UFormField>
        <UFormField label="Видимість">
          <USelect
            v-model="visibility"
            multiple
            value-key="value"
            :items="[
              { label: 'Видиме', value: 'public' },
              { label: 'Приховане', value: 'hidden' },
            ]"
          />
        </UFormField>
        <UFormField label="Категорії">
          <USelect
            v-model="categoryIds"
            multiple
            value-key="value"
            :items="(data?.references.categories ?? []).map((item) => ({ label: item.name, value: item.id }))"
          />
        </UFormField>
        <UFormField label="Порядок">
          <USelect
            v-model="order"
            value-key="value"
            :items="[
              { label: 'Найновіші', value: 'recent' },
              { label: 'Найстаріші', value: 'oldest' },
              { label: 'За початком', value: 'start-time' },
            ]"
          />
        </UFormField>
        <div>
          <UButton type="submit" :loading="pending">Застосувати</UButton>
          <UButton type="button" color="neutral" variant="ghost" @click="reset">Скинути</UButton>
        </div>
      </form>
    </UCard>

    <section class="survey-admin-list__summary" aria-live="polite">
      <span>{{ pending ? 'Оновлюємо…' : `Знайдено ${data?.list.total ?? 0}` }}</span>
      <NuxtLink to="/survey/categories">
        Керувати категоріями
        <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
      </NuxtLink>
    </section>

    <div v-if="data?.list.items.length" class="dv-table-scroll survey-admin-list__table-wrap">
      <table>
        <thead>
          <tr>
            <th>Опитування</th>
            <th>Стан</th>
            <th>Період</th>
            <th>Участь</th>
            <th><span class="sr-only">Дії</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="survey in data.list.items" :key="survey.id">
            <td>
              <div class="survey-admin-list__title">
                <i :style="{ background: survey.category.color ?? 'var(--dv-accent)' }" />
                <div>
                  <NuxtLink :to="`/survey/${survey.id}`">{{ survey.title }}</NuxtLink>
                  <small>{{ survey.category.name }}</small>
                </div>
              </div>
            </td>
            <td>
              <span class="survey-admin-list__badge" :data-lifecycle="survey.lifecycle">
                {{ surveyLifecycleLabels[survey.lifecycle] }}
              </span>
              <small>{{ surveyVisibilityLabels[survey.visibility] }}</small>
            </td>
            <td>
              <small>
                {{ formatSurveyDateTime(survey.startsAt) }}<br />
                {{ formatSurveyDateTime(survey.endsAt) }}
              </small>
            </td>
            <td>
              <b>{{ survey.participantCount }}</b>
              {{ ukrainianPlural(survey.participantCount, participantForms) }}<br />
              <small>
                {{ survey.commentsCount }}
                {{ ukrainianPlural(survey.commentsCount, commentForms) }}
              </small>
            </td>
            <td>
              <div class="dv-actions survey-admin-list__actions">
                <UButton :to="`/survey/${survey.id}`" size="sm" color="neutral" variant="soft">
                  Відкрити
                </UButton>
                <UButton
                  v-if="survey.lifecycle !== 'draft'"
                  :to="`/survey/${survey.id}/results`"
                  size="sm"
                  color="neutral"
                  variant="ghost"
                >
                  Результати
                </UButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <UEmpty
      v-else-if="!pending && !error"
      icon="i-lucide-clipboard-list"
      title="Опитувань за цими умовами немає"
      description="Змініть фільтри або створіть першу чернетку."
    />

    <footer v-if="pageCount > 1">
      <UButton color="neutral" variant="outline" :disabled="page <= 1" @click="changePage(page - 1)">
        Назад
      </UButton>
      <span>Сторінка {{ page }} з {{ pageCount }}</span>
      <UButton color="neutral" variant="outline" :disabled="page >= pageCount" @click="changePage(page + 1)">
        Далі
      </UButton>
    </footer>
  </main>
</template>

<style scoped>

.survey-admin-list > header {
  display: flex;
  gap: var(--dv-space-6);
  align-items: end;
  justify-content: space-between;
}

.survey-admin-list > header p,
.survey-admin-list > header h1,
.survey-admin-list > header span {
  margin: 0;
}

.survey-admin-list > header p {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-admin-list > header h1 {
  margin: var(--dv-space-1) 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-admin-list > header span {
  color: var(--dv-text-muted);
}

.survey-admin-list__filters {
  display: grid;
  grid-template-columns: 1.2fr repeat(4, 0.8fr) auto;
  gap: var(--dv-space-3);
  align-items: end;
}

.survey-admin-list__filters > div:last-child {
  display: flex;
  gap: var(--dv-space-1);
}

.survey-admin-list__summary {
  display: flex;
  justify-content: space-between;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.survey-admin-list__summary a {
  color: var(--ui-primary);
  font-weight: var(--dv-weight-bold);
}

.survey-admin-list__table-wrap {
  overflow-x: auto;
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.55rem;
}

.survey-admin-list table {
  width: 100%;
  border-collapse: collapse;
  background: var(--ui-bg);
}

.survey-admin-list th,
.survey-admin-list td {
  padding: var(--dv-space-4);
  text-align: left;
  vertical-align: middle;
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

.survey-admin-list th {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

.survey-admin-list td {
  font-size: var(--dv-text-sm);
}

.survey-admin-list__title {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--dv-space-3);
  min-width: 230px;
}

.survey-admin-list__title i {
  width: 0.55rem;
  height: 100%;
  min-height: 2.6rem;
  border-radius: 999px;
}

.survey-admin-list__title div {
  display: grid;
  gap: var(--dv-space-1);
}

.survey-admin-list__title a {
  color: var(--ui-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.survey-admin-list small {
  color: var(--ui-text-muted);
}

.survey-admin-list__badge {
  display: inline-block;
  margin: 0 var(--dv-space-1) var(--dv-space-1) 0;
  padding: var(--dv-space-1) var(--dv-space-2);
  color: var(--ui-text);
  background: var(--ui-bg-elevated);
  border-radius: 999px;
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.survey-admin-list__badge[data-lifecycle='active'] {
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
}

.survey-admin-list__badge[data-lifecycle='finished'],
.survey-admin-list__badge[data-lifecycle='archived'] {
  color: var(--dv-text-inverse);
  background: var(--dv-text-subtle);
}

.survey-admin-list__actions {
  display: flex;
  gap: var(--dv-space-1);
}

.survey-admin-list > footer {
  display: flex;
  gap: var(--dv-space-3);
  align-items: center;
  justify-content: center;
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}

@media (max-width: 980px) {
  .survey-admin-list__filters {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 640px) {
  .survey-admin-list > header {
    align-items: flex-start;
    flex-direction: column;
  }

  .survey-admin-list__filters {
    grid-template-columns: 1fr;
  }
}
</style>
