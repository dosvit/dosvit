<script setup lang="ts">
import {
  type PetitionLifecycle,
  petitionLifecycleSchema,
} from '@dosvit/contracts/petitions'
import FacetTagSelect from '@dosvit/ui/filters/FacetTagSelect'
import { useAsyncData, useHead, useRoute, useRouter } from 'nuxt/app'
import { computed, ref } from 'vue'
import {
  formatPetitionDate,
  petitionLifecycleLabels,
} from '../../petitions-view'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionCard from '../components/PetitionCard.vue'
import PetitionRichText from '../components/PetitionRichText.vue'
import PetitionsPublicNav from '../components/PetitionsPublicNav.vue'

const client = usePetitionsClient()
const route = useRoute()
const router = useRouter()
const tab = ref<'mine' | 'signed'>(
  route.query.tab === 'signed' ? 'signed' : 'mine',
)
const requestedLifecycles =
  typeof route.query.status === 'string'
    ? [...new Set(route.query.status.split(','))].flatMap((value) => {
        const parsed = petitionLifecycleSchema.safeParse(value)
        return parsed.success ? [parsed.data] : []
      })
    : []
const lifecycles = ref<PetitionLifecycle[]>(requestedLifecycles)

/* The tag picker speaks plain strings; the filter is a closed lifecycle
   union, so the values are narrowed back on the way in. */
const lifecycleOptions = (
  Object.entries(petitionLifecycleLabels) as [PetitionLifecycle, string][]
).map(([value, label]) => ({ value, label }))
const lifecycleChoice = computed({
  get: (): string[] => lifecycles.value,
  set: (next: string[]) => {
    lifecycles.value = next.flatMap((value) => {
      const parsed = petitionLifecycleSchema.safeParse(value)
      return parsed.success ? [parsed.data] : []
    })
  },
})
const page = ref(Math.max(1, Number(route.query.page) || 1))
const directId = typeof route.query.id === 'string' ? route.query.id : null

const request = () => ({
  lifecycles: lifecycles.value,
  page: page.value,
  pageSize: 20,
})

const { data, error, pending, refresh } = await useAsyncData(
  `petitions-member:${tab.value}:${directId ?? 'list'}`,
  async () => ({
    list:
      tab.value === 'mine'
        ? await client.member.listMine(request())
        : await client.member.listSigned(request()),
    detail: directId ? await client.member.getMine({ id: directId }) : null,
  }),
)

const pages = computed(() =>
  data.value
    ? Math.max(1, Math.ceil(data.value.list.total / data.value.list.pageSize))
    : 1,
)

const apply = async (): Promise<void> => {
  page.value = 1
  await router.replace({
    query: {
      ...(tab.value === 'signed' ? { tab: 'signed' } : {}),
      ...(lifecycles.value.length
        ? { status: lifecycles.value.join(',') }
        : {}),
    },
  })
  await refresh()
}

const selectTab = async (value: 'mine' | 'signed'): Promise<void> => {
  tab.value = value
  lifecycles.value = []
  await apply()
}

useHead({ title: 'Мої петиції · DOSVIT' })
</script>

<template>
  <main class="member-petitions">
    <PetitionsPublicNav />
    <header><div><p>Кабінет мешканця</p><h1>Мої петиції</h1><span>Подані вами ініціативи та петиції, які ви підтримали.</span></div><NuxtLink to="/petitions/submit">Створити петицію</NuxtLink></header>

    <section v-if="error" class="dv-notice" role="alert"><h2>Кабінет не завантажено</h2><p>Увійдіть до організації своєї громади або повторіть спробу.</p><button type="button" @click="refresh()">Повторити</button></section>
    <template v-else>
      <section v-if="data?.detail" class="member-petitions__detail"><header><div><p>Петиція № {{ data.detail.number }}</p><h2>{{ data.detail.title }}</h2></div><span>{{ petitionLifecycleLabels[data.detail.lifecycle] }}</span></header><dl><div><dt>Створено</dt><dd>{{ formatPetitionDate(data.detail.createdAt) }}</dd></div><div><dt>Стан</dt><dd>{{ petitionLifecycleLabels[data.detail.lifecycle] }}</dd></div><div><dt>Підписи</dt><dd>{{ data.detail.signatureCount }} / {{ data.detail.requiredSignatureCount }}</dd></div></dl><PetitionRichText :html="data.detail.bodyHtml" /><p v-if="data.detail.lifecycle === 'pending-moderation' || data.detail.lifecycle === 'rejected'">Цей запис бачите лише ви та уповноважені працівники.</p></section>

      <div class="member-petitions__tabs" role="tablist" aria-label="Види петицій"><button type="button" role="tab" :aria-selected="tab === 'mine'" @click="selectTab('mine')">Подані мною</button><button type="button" role="tab" :aria-selected="tab === 'signed'" @click="selectTab('signed')">Підписані мною</button></div>
      <form @submit.prevent="apply"><div class="dv-field"><span class="dv-label">Стан</span><FacetTagSelect v-model="lifecycleChoice" :options="lifecycleOptions" aria-label="Стан" placeholder="Усі стани" /></div><button type="submit">Застосувати</button></form>
      <p v-if="pending" aria-live="polite">Оновлюємо…</p>
      <section v-if="data?.list.items.length" class="member-petitions__items"><PetitionCard v-for="petition in data.list.items" :key="petition.id" :petition="petition" :to="tab === 'mine' ? `/user/petitions?id=${petition.id}` : petition.publicPath" /></section>
      <section v-else-if="!pending" class="dv-empty"><h2 class="dv-empty__title">{{ tab === 'mine' ? 'Ви ще не подавали петицій' : 'Ви ще не підписували петицій' }}</h2><NuxtLink :to="tab === 'mine' ? '/petitions/submit' : '/petitions/list'">{{ tab === 'mine' ? 'Створити першу' : 'Переглянути каталог' }}</NuxtLink></section>
      <nav v-if="pages > 1" aria-label="Сторінки"><button type="button" :disabled="page <= 1" @click="page--; refresh()">Назад</button><span>{{ page }} / {{ pages }}</span><button type="button" :disabled="page >= pages" @click="page++; refresh()">Далі</button></nav>
    </template>
  </main>
</template>

<style scoped>
.member-petitions { width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width)); margin: 0 auto; padding: var(--dv-section-gap) 0 6rem; color: var(--dv-text); }
.member-petitions > header { display: flex; gap: var(--dv-space-8); align-items: end; justify-content: space-between; padding: var(--dv-section-gap) 0 2.5rem; }
.member-petitions > header p,.member-petitions > header h1,.member-petitions > header span { margin: 0; }
.member-petitions > header p { color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.member-petitions > header h1 { margin: var(--dv-space-2) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.member-petitions > header span { color: var(--dv-text-muted); }
.member-petitions > header > a { padding: .8rem var(--dv-space-4); color: var(--dv-text-inverse); background: var(--dv-accent); font-weight: var(--dv-weight-bold); text-decoration: none; }

.member-petitions__tabs { display: flex; margin-bottom: var(--dv-space-4); border-bottom: var(--dv-border-width) solid var(--dv-border); }
.member-petitions__tabs button { padding: .8rem var(--dv-space-4); background: transparent; border: 0; border-bottom: .25rem solid transparent; font: inherit; font-weight: var(--dv-weight-bold); }
.member-petitions__tabs button[aria-selected='true'] { color: var(--dv-accent); border-color: currentColor; }
.member-petitions form { display: flex; gap: var(--dv-space-3); align-items: end; padding: var(--dv-space-4); background: var(--dv-surface-sunken); border-radius: var(--dv-radius-md); }
.member-petitions form label { display: grid; gap: var(--dv-space-1); }
.member-petitions form label span { font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
/* Scoped to the submit button by class, not by element: the tag picker's
   trigger is also a <button> inside this form and carries this component's
   scope id, so a bare `form button` rule repaints the kit control. */
.member-petitions form > button { padding: var(--dv-space-2); color: var(--dv-text-inverse); background: var(--dv-accent); border: 0; font-weight: var(--dv-weight-bold); }
.member-petitions__items { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--dv-space-3); margin-top: var(--dv-space-4); }
.member-petitions > nav { display: flex; gap: var(--dv-space-4); justify-content: center; margin-top: var(--dv-space-8); }
.member-petitions__detail { display: grid; gap: var(--dv-space-5); margin-bottom: var(--dv-space-8); padding: clamp(1.2rem, 4vw, 2rem); border: var(--dv-border-width) solid var(--dv-border); border-top: .4rem solid var(--dv-accent); }
.member-petitions__detail > header { display: flex; justify-content: space-between; }
.member-petitions__detail header p,.member-petitions__detail header h2 { margin: 0; }
.member-petitions__detail header p { color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.member-petitions__detail header h2 { margin-top: var(--dv-space-2); font-size: 2rem; }
.member-petitions__detail header > span { align-self: start; padding: var(--dv-space-2); color: var(--dv-text-inverse); background: var(--dv-text); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); }
.member-petitions__detail dl { display: flex; gap: var(--dv-space-4); margin: 0; }
.member-petitions__detail dl div { padding: var(--dv-space-2); background: var(--dv-surface-sunken); border-radius: var(--dv-radius-md); }
.member-petitions__detail dt { color: var(--dv-text-muted); font-size: var(--dv-text-2xs); }
.member-petitions__detail dd { margin: var(--dv-space-1) 0 0; font-weight: var(--dv-weight-bold); }
@media (max-width: 760px) { .member-petitions__items { grid-template-columns: 1fr; } .member-petitions > header { align-items: start; flex-direction: column; } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
