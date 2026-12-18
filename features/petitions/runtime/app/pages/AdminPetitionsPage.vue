<script setup lang="ts">
import type {
  PetitionLifecycle,
  PetitionSource,
} from '@dosvit/contracts/petitions'
import { useAsyncData, useRoute, useRouter } from 'nuxt/app'
import { computed, ref } from 'vue'
import {
  formatPetitionDate,
  petitionLifecycleLabels,
  petitionResponsibleLabel,
} from '../../petitions-view'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionProgress from '../components/PetitionProgress.vue'
import PetitionsAdminNav from '../components/PetitionsAdminNav.vue'

const client = usePetitionsClient()
const route = useRoute()
const router = useRouter()
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const lifecycles = ref<PetitionLifecycle[]>([])
const sources = ref<PetitionSource[]>([])
const categoryIds = ref<string[]>([])
const responsibleIds = ref<string[]>([])
const sort = ref<
  | 'created-desc'
  | 'created-asc'
  | 'published-desc'
  | 'signatures-desc'
  | 'deadline-asc'
  | 'number-asc'
  | 'number-desc'
>('created-desc')
const page = ref(Math.max(1, Number(route.query.page) || 1))

const request = () => ({
  query: query.value.trim(),
  categoryIds: categoryIds.value,
  responsibleIds: responsibleIds.value,
  lifecycles: lifecycles.value,
  sources: sources.value,
  signatureCountMin: null,
  signatureCountMax: null,
  createdFrom: null,
  createdTo: null,
  page: page.value,
  pageSize: 50,
  sort: sort.value,
})

const { data, error, pending, refresh } = await useAsyncData(
  'petitions-admin-list',
  async () => {
    const [list, references] = await Promise.all([
      client.admin.list(request()),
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
const responsibleOptions = computed(() => [
  ...(data.value?.references.communityStructureUnits ?? []).map((item) => ({
    label: item.label,
    value: item.id,
  })),
  ...(data.value?.references.enterprises ?? []).map((item) => ({
    label: item.title,
    value: item.id,
  })),
])

const apply = async (): Promise<void> => {
  page.value = 1
  await router.replace({
    query: query.value.trim() ? { q: query.value.trim() } : {},
  })
  await refresh()
}

const reset = async (): Promise<void> => {
  query.value = ''
  lifecycles.value = []
  sources.value = []
  categoryIds.value = []
  responsibleIds.value = []
  sort.value = 'created-desc'
  await apply()
}

const changePage = async (next: number): Promise<void> => {
  page.value = next
  await router.replace({ query: { ...route.query, page: String(next) } })
  await refresh()
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy petitions-admin-list">
    <PetitionsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Громадські ініціативи</p><h1 class="dv-page-header__title">Електронні петиції</h1><span class="dv-page-header__lead">Модерація, збір підписів і офіційні відповіді.</span></div><div class="dv-page-header__aside"><UButton to="/petitions/new" icon="i-lucide-plus">Створити для мешканця</UButton></div></header>
    <UAlert v-if="error" color="error" title="Чергу не завантажено" description="Перевірте дозвіл або повторіть спробу." />
    <form class="dv-filter-bar petitions-admin-list__filters" @submit.prevent="apply">
      <UFormField label="Пошук"><UInput v-model="query" type="search" maxlength="200" placeholder="Номер, назва або автор" /></UFormField>
      <UFormField label="Стан"><USelect v-model="lifecycles" multiple value-key="value" placeholder="Усі стани" :items="Object.entries(petitionLifecycleLabels).map(([value, label]) => ({ value, label }))" /></UFormField>
      <UFormField label="Джерело"><USelect v-model="sources" multiple value-key="value" placeholder="Усі джерела" :items="[{ label: 'Мешканець', value: 'citizen' }, { label: 'Адміністратор', value: 'admin' }]" /></UFormField>
      <UFormField label="Категорія"><USelect v-model="categoryIds" multiple value-key="value" placeholder="Усі категорії" :items="(data?.references.categories ?? []).map((item) => ({ label: item.label, value: item.id }))" /></UFormField>
      <UFormField label="Відповідальний"><USelect v-model="responsibleIds" multiple value-key="value" placeholder="Усі відповідальні" :items="responsibleOptions" /></UFormField>
      <UFormField label="Порядок"><USelect v-model="sort" value-key="value" :items="[{ label: 'Нові спочатку', value: 'created-desc' }, { label: 'Старі спочатку', value: 'created-asc' }, { label: 'За публікацією', value: 'published-desc' }, { label: 'За підписами', value: 'signatures-desc' }, { label: 'За дедлайном', value: 'deadline-asc' }, { label: 'Номер: за зростанням', value: 'number-asc' }, { label: 'Номер: за спаданням', value: 'number-desc' }]" /></UFormField>
      <div><UButton type="submit" :loading="pending">Застосувати</UButton><UButton type="button" color="neutral" variant="ghost" @click="reset">Скинути</UButton></div>
    </form>

    <section class="petitions-admin-list__summary" aria-live="polite"><span>{{ pending ? 'Оновлюємо…' : `Знайдено ${data?.list.total ?? 0}` }}</span><NuxtLink to="/petitions/statistics">Переглянути статистику <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink></section>
    <div v-if="data?.list.items.length" class="petitions-admin-list__table"><table><thead><tr><th>Петиція</th><th>Стан</th><th>Автор</th><th>Підтримка</th><th>Відповідальний</th><th><span class="sr-only">Дії</span></th></tr></thead><tbody><tr v-for="petition in data.list.items" :key="petition.id"><td><div class="petitions-admin-list__title"><i :style="{ background: petition.category.color }" /><div><NuxtLink :to="`/petitions/${petition.id}`">№ {{ petition.number }} · {{ petition.title }}</NuxtLink><small>{{ petition.category.label }} · {{ formatPetitionDate(petition.createdAt) }}</small></div></div></td><td><span class="petitions-admin-list__badge" :data-lifecycle="petition.lifecycle">{{ petitionLifecycleLabels[petition.lifecycle] }}</span><small>{{ petition.source === 'citizen' ? 'Подано мешканцем' : 'Створено працівником' }}</small></td><td><b>{{ petition.author.displayName }}</b><small>{{ petition.author.email ?? petition.author.phone ?? 'Контакт не вказано' }}</small></td><td><PetitionProgress :signed="petition.signatureCount" :required="petition.requiredSignatureCount" compact /></td><td><small>{{ petitionResponsibleLabel(petition.responsible) }}</small></td><td><div class="dv-actions petitions-admin-list__actions"><UButton :to="`/petitions/${petition.id}`" size="sm" color="neutral" variant="soft">Відкрити</UButton><UButton :to="`/petitions/${petition.id}/signers`" size="sm" color="neutral" variant="ghost">Підписанти</UButton></div></td></tr></tbody></table></div>
    <UEmpty v-else-if="!pending && !error" icon="i-lucide-file-signature" title="Петицій за цими умовами немає" description="Змініть фільтри або створіть запис для мешканця." />
    <footer v-if="pageCount > 1"><UButton color="neutral" variant="outline" :disabled="page <= 1" @click="changePage(page - 1)">Назад</UButton><span>Сторінка {{ page }} з {{ pageCount }}</span><UButton color="neutral" variant="outline" :disabled="page >= pageCount" @click="changePage(page + 1)">Далі</UButton></footer>
  </main>
</template>

<style scoped>
.petitions-admin-list > header { display: flex; gap: var(--dv-space-6); align-items: end; justify-content: space-between; }
.petitions-admin-list > header p,.petitions-admin-list > header h1,.petitions-admin-list > header span { margin: 0; }
.petitions-admin-list > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.petitions-admin-list > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.petitions-admin-list > header span,.petitions-admin-list__summary { color: var(--dv-text-muted); }
.petitions-admin-list__filters > div:last-child { display: flex; gap: var(--dv-space-1); align-self: end; }
.petitions-admin-list__summary { display: flex; justify-content: space-between; font-size: var(--dv-text-xs); }
.petitions-admin-list__summary a { color: var(--ui-primary); font-weight: var(--dv-weight-bold); }
.petitions-admin-list__table { position: relative; overflow-x: auto; border: var(--dv-border-width) solid var(--ui-border); border-radius: .55rem; }
.petitions-admin-list table { width: 100%; min-width: 56rem; border-collapse: collapse; background: var(--ui-bg); }
.petitions-admin-list th,.petitions-admin-list td { padding: var(--dv-space-3); text-align: left; vertical-align: top; border-bottom: var(--dv-border-width) solid var(--ui-border); }
.petitions-admin-list th { color: var(--ui-text-muted); background: var(--ui-bg-elevated); font-size: var(--dv-text-2xs); text-transform: uppercase; }
.petitions-admin-list td { font-size: var(--dv-text-xs); }
.petitions-admin-list__title { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--dv-space-3); min-width: 15rem; }
.petitions-admin-list__title i { width: .65rem; height: .65rem; margin-top: var(--dv-space-1); border-radius: 50%; }
.petitions-admin-list__title a { color: var(--ui-text); font-weight: var(--dv-weight-bold); text-decoration: none; }
.petitions-admin-list small { display: block; margin-top: var(--dv-space-1); color: var(--ui-text-muted); }
.petitions-admin-list__badge { display: inline-flex; padding: var(--dv-space-1) var(--dv-space-2); color: var(--ui-text); background: var(--ui-bg-elevated); border-radius: 999px; font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); }
.petitions-admin-list__badge[data-lifecycle='pending-moderation'] { color: var(--dv-text); background: var(--dv-warning-soft); }
.petitions-admin-list__badge[data-lifecycle='collecting'] { color: var(--dv-text); background: var(--dv-success-soft); }
.petitions-admin-list__badge[data-lifecycle='rejected'] { color: var(--dv-text); background: var(--dv-accent-soft); }
.petitions-admin-list__actions { display: grid; gap: var(--dv-space-1); white-space: nowrap; }
.petitions-admin-list > footer { display: flex; gap: var(--dv-space-4); align-items: center; justify-content: center; }
@media (max-width: 700px) { .petitions-admin-list > header { align-items: start; flex-direction: column; } }
</style>
