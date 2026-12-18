<script setup lang="ts">
import type { JobApplicationStatus } from '@dosvit/contracts/jobs'
import { ukrainianPlural } from '@dosvit/localization'
import FacetTagSelect from '@dosvit/ui/filters/FacetTagSelect'
import { useAsyncData, useHead, useRoute, useRouter } from 'nuxt/app'
import { computed, ref } from 'vue'
import {
  formatJobDate,
  formatJobFileSize,
  formatJobSalary,
  jobApplicationStatusLabels,
} from '../../jobs-view'
import { useJobsClient } from '../../use-jobs-client'
import JobRichText from '../components/JobRichText.vue'
import JobStatusBadge from '../components/JobStatusBadge.vue'
import JobsPublicNav from '../components/JobsPublicNav.vue'

const client = useJobsClient()
const applicationForms = {
  one: 'заявка',
  few: 'заявки',
  many: 'заявок',
} as const
const route = useRoute()
const router = useRouter()
const statuses = ref<JobApplicationStatus[]>([])

/* The tag picker speaks plain strings; the filter is a closed status union,
   so the values are narrowed back against the label registry on the way in. */
const statusOptions = (
  Object.entries(jobApplicationStatusLabels) as [JobApplicationStatus, string][]
).map(([value, label]) => ({ value, label }))
const statusChoice = computed({
  get: (): string[] => statuses.value,
  set: (next: string[]) => {
    statuses.value = next.filter(
      (value): value is JobApplicationStatus =>
        value in jobApplicationStatusLabels,
    )
  },
})
const page = ref(Math.max(1, Number(route.query.page) || 1))
const selectedId = ref(typeof route.query.id === 'string' ? route.query.id : '')
const downloadError = ref('')

const { data, error, pending, refresh } = await useAsyncData(
  'jobs-member-applications',
  async () => {
    const list = await client.applications.mine({
      statuses: statuses.value,
      page: page.value,
      pageSize: 20,
    })
    const detail = selectedId.value
      ? await client.applications.getMine({ id: selectedId.value })
      : null
    return { list, detail }
  },
)

const pageCount = computed(() =>
  data.value
    ? Math.max(1, Math.ceil(data.value.list.total / data.value.list.pageSize))
    : 1,
)

const apply = async (): Promise<void> => {
  page.value = 1
  selectedId.value = ''
  await router.replace({ query: {} })
  await refresh()
}

const select = async (id: string): Promise<void> => {
  selectedId.value = id
  await router.replace({ query: { ...route.query, id } })
  await refresh()
}

const close = async (): Promise<void> => {
  selectedId.value = ''
  const { id: _id, ...query } = route.query
  await router.replace({ query })
  await refresh()
}

const changePage = async (next: number): Promise<void> => {
  page.value = next
  selectedId.value = ''
  await router.replace({ query: { page: String(next) } })
  await refresh()
}

const downloadResume = async (): Promise<void> => {
  const file = data.value?.detail?.resumeFile
  if (!file) return
  downloadError.value = ''
  try {
    const result = await client.media.downloadOwnResume({
      relationId: file.relationId,
    })
    globalThis.open?.(result.url, '_blank', 'noopener,noreferrer')
  } catch {
    downloadError.value = 'Резюме тимчасово недоступне.'
  }
}

useHead({ title: 'Мої заявки на вакансії · DOSVIT' })
</script>

<template>
  <main class="member-jobs">
    <JobsPublicNav />
    <header><div><p>Особистий кабінет</p><h1>Мої заявки</h1><span>Статус участі та подані матеріали.</span></div><NuxtLink to="/jobs">Знайти вакансію <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink></header>
    <section v-if="error" class="dv-notice" role="alert"><b>Заявки не завантажено</b><span>Увійдіть до організації громади або повторіть пізніше.</span><button type="button" @click="refresh()">Повторити</button></section>

    <form class="dv-filter-bar member-jobs__filters" @submit.prevent="apply"><div class="dv-field"><span class="dv-label">Стан заявки</span><FacetTagSelect v-model="statusChoice" :options="statusOptions" aria-label="Стан заявки" placeholder="Усі стани" /></div><button type="submit">Застосувати</button></form>
    <p class="member-jobs__summary" aria-live="polite">
      {{
        pending
          ? 'Оновлюємо…'
          : `${data?.list.total ?? 0} ${ukrainianPlural(data?.list.total ?? 0, applicationForms)}`
      }}
    </p>

    <div class="dv-layout member-jobs__layout">
      <section>
        <article v-for="application in data?.list.items ?? []" :key="application.id" :data-selected="application.id === selectedId"><div><JobStatusBadge kind="application" :value="application.status" /><small>Подано {{ formatJobDate(application.submittedAt) }}</small></div><h2><button type="button" @click="select(application.id)">{{ application.vacancy.title }}</button></h2><dl><div><dt>Оплата</dt><dd>{{ formatJobSalary(application.vacancy.salaryAmount) }}</dd></div><div><dt>Дедлайн</dt><dd>{{ formatJobDate(application.vacancy.applicationsCloseAt) }}</dd></div></dl></article>
        <div v-if="!pending && !data?.list.items.length" class="dv-empty"><h2 class="dv-empty__title">Заявок ще немає</h2><p class="dv-empty__text">Оберіть актуальну вакансію та подайте резюме.</p><NuxtLink to="/jobs">Перейти до вакансій</NuxtLink></div>
        <nav v-if="pageCount > 1" aria-label="Сторінки заявок"><button type="button" :disabled="page <= 1" @click="changePage(page - 1)">Назад</button><span>{{ page }} / {{ pageCount }}</span><button type="button" :disabled="page >= pageCount" @click="changePage(page + 1)">Далі</button></nav>
      </section>

      <aside v-if="data?.detail"><header><div><p>Заявка</p><h2>{{ data.detail.vacancy.title }}</h2></div><button type="button" aria-label="Закрити деталі" @click="close"><Icon name="lucide:x" aria-hidden="true" /></button></header><JobStatusBadge kind="application" :value="data.detail.status" /><dl><div><dt>Подано</dt><dd>{{ formatJobDate(data.detail.submittedAt) }}</dd></div><div><dt>Оновлено</dt><dd>{{ formatJobDate(data.detail.updatedAt) }}</dd></div></dl><section v-if="data.detail.accompanyingText"><h3>Супровідний текст</h3><p>{{ data.detail.accompanyingText }}</p></section><section><h3>Резюме</h3><JobRichText v-if="data.detail.resumeHtml" :html="data.detail.resumeHtml" /><button v-else-if="data.detail.resumeFile" type="button" class="member-jobs__download" @click="downloadResume"><Icon name="lucide:download" aria-hidden="true" /> {{ data.detail.resumeFile.originalName }} · {{ formatJobFileSize(data.detail.resumeFile.byteSize) }}</button><p v-if="downloadError" role="alert">{{ downloadError }}</p></section><NuxtLink :to="data.detail.vacancy.publicPath">Переглянути вакансію <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink></aside>
      <aside v-else class="dv-hint member-jobs__hint"><b>Оберіть заявку</b><span>Тут з’явиться статус і копія поданих матеріалів.</span></aside>
    </div>
  </main>
</template>

<style scoped>
.member-jobs { width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width)); margin: 0 auto; padding: var(--dv-section-gap) 0 6rem; color: var(--dv-text); }
.member-jobs > header { display: flex; gap: var(--dv-space-8); align-items: end; justify-content: space-between; padding: var(--dv-section-gap) 0 2rem; }
.member-jobs > header p,.member-jobs > header h1,.member-jobs > header span { margin: 0; }
.member-jobs > header p { color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.member-jobs > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.member-jobs > header span { color: var(--dv-text-muted); }
.member-jobs > header a { padding: .75rem var(--dv-space-4); color: var(--dv-text-inverse); background: var(--dv-accent); font-weight: var(--dv-weight-bold); text-decoration: none; }

.member-jobs__filters { display: flex; gap: var(--dv-space-3); align-items: end; padding: var(--dv-space-4); background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}
.member-jobs__filters label { display: grid; gap: var(--dv-space-1); }
.member-jobs__filters span { font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
/* Scoped to the submit button by child combinator: the tag picker's trigger
   is also a <button> inside this form and carries this component's scope id. */
.member-jobs__filters > button { padding: var(--dv-space-2); color: var(--dv-text-inverse); background: var(--dv-accent); border: 0; font-weight: var(--dv-weight-bold); }
.member-jobs__summary { color: var(--dv-text-muted); font-size: var(--dv-text-xs); }

.member-jobs__layout > section { display: grid; gap: var(--dv-space-2); }
.member-jobs article { padding: var(--dv-space-4); border: var(--dv-border-width) solid var(--dv-border); border-left: .3rem solid transparent; }
.member-jobs article[data-selected='true'] { border-left-color: var(--dv-warning); }
.member-jobs article > div { display: flex; gap: var(--dv-space-4); align-items: center; justify-content: space-between; }
.member-jobs article small { color: var(--dv-text-muted); }
.member-jobs article h2 { margin: var(--dv-space-3) 0; font-size: var(--dv-text-xl); }
.member-jobs article h2 button { padding: 0; color: inherit; text-align: left; background: transparent; border: 0; font: inherit; font-weight: var(--dv-weight-bold); cursor: pointer; }
.member-jobs article dl { display: flex; gap: var(--dv-space-6); margin: 0; }
.member-jobs article dl div { display: flex; gap: var(--dv-space-2); }
.member-jobs dt,.member-jobs dd { margin: 0; font-size: var(--dv-text-xs); }
.member-jobs dt { color: var(--dv-text-muted); }
.member-jobs dd { font-weight: var(--dv-weight-bold); }
.member-jobs__layout > section > nav { display: flex; gap: var(--dv-space-4); align-items: center; justify-content: center; }
.member-jobs__layout > section > nav button { padding: var(--dv-space-2); background: var(--dv-surface); border: var(--dv-border-width) solid var(--dv-border); border-radius: var(--dv-radius-md); }
.member-jobs__layout > aside { position: sticky; top: 1rem; display: grid; gap: var(--dv-space-4); padding: var(--dv-space-5); background: var(--dv-surface-sunken); border-top: .35rem solid var(--dv-accent); border-radius: var(--dv-radius-md); }
.member-jobs__layout > aside > header { display: flex; gap: var(--dv-space-4); justify-content: space-between; }
.member-jobs__layout > aside > header p,.member-jobs__layout > aside > header h2 { margin: 0; }
.member-jobs__layout > aside > header p { color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.member-jobs__layout > aside > header button { align-self: start; background: transparent; border: 0; font-size: 1.4rem; }
.member-jobs__layout > aside > dl { display: grid; gap: var(--dv-space-2); margin: 0; }
.member-jobs__layout > aside > dl div { display: flex; justify-content: space-between; }
.member-jobs__layout > aside section { padding-top: var(--dv-space-3); border-top: var(--dv-border-width) solid var(--dv-border); }
.member-jobs__layout > aside h3 { margin: 0 0 var(--dv-space-2); }
.member-jobs__layout > aside a { color: var(--dv-accent); font-weight: var(--dv-weight-bold); }
.member-jobs__download { width: 100%; padding: var(--dv-space-3); text-align: left; background: var(--dv-surface); border: var(--dv-border-width) solid var(--dv-border); border-radius: var(--dv-radius-md); }
.member-jobs__hint { padding: var(--dv-space-8); text-align: center; border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
}
@media (max-width: 780px) { .member-jobs > header { align-items: start; flex-direction: column; } .member-jobs__layout { grid-template-columns: 1fr; } .member-jobs__layout > aside { position: static; } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
