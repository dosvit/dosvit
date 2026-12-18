<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useHead } from 'nuxt/app'
import { ref } from 'vue'
import {
  formatDiscussionDate,
  lifecycleLabels,
} from '../../public-discussions-view'
import { usePublicDiscussionsClient } from '../../use-public-discussions-client'
import PublicDiscussionsAdminNav from '../components/PublicDiscussionsAdminNav.vue'

const client = usePublicDiscussionsClient()
const materialForms = {
  one: 'матеріал',
  few: 'матеріали',
  many: 'матеріалів',
} as const
const openMaterialForms = {
  one: 'відкритий',
  few: 'відкриті',
  many: 'відкритих',
} as const
const draftForms = {
  one: 'чернетка',
  few: 'чернетки',
  many: 'чернеток',
} as const
const meetingForms = {
  one: 'зустріч',
  few: 'зустрічі',
  many: 'зустрічей',
} as const
const query = ref('')
const { data, error, pending, refresh } = await useAsyncData(
  'public-discussions-admin-dashboard',
  async () => {
    const [acts, consultations] = await Promise.all([
      client.admin.acts.list({
        query: query.value.trim(),
        typeIds: [],
        tagIds: [],
        lifecycle: [],
        visibility: [],
        openedFrom: null,
        openedTo: null,
        page: 1,
        pageSize: 50,
        view: 'list',
      }),
      client.admin.consultations.list({
        query: query.value.trim(),
        timing: 'all',
        startsFrom: null,
        startsTo: null,
        page: 1,
        pageSize: 50,
      }),
    ])
    return { acts, consultations }
  },
)

useHead({ title: 'Керування обговореннями · DOSVIT' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy discussions-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Редакційний простір</p>
        <h1 class="dv-page-header__title">Громадські обговорення</h1>
      </div>
      <div class="dv-page-header__aside discussions-admin__actions">
        <NuxtLink to="/public-discussions/consultations/new">
          <UIcon name="i-lucide-plus" aria-hidden="true" />
          Нова зустріч
        </NuxtLink>
        <NuxtLink class="primary" to="/public-discussions/acts/new">
          <UIcon name="i-lucide-plus" aria-hidden="true" />
          Нове обговорення
        </NuxtLink>
      </div>
    </header>

    <PublicDiscussionsAdminNav />

    <form class="discussions-admin__search" role="search" @submit.prevent="refresh()">
      <label>
        <span>Пошук у матеріалах і зустрічах</span>
        <input v-model="query" type="search" maxlength="200" placeholder="Введіть назву" />
      </label>
      <button type="submit">Знайти</button>
    </form>

    <p v-if="pending" class="dv-state">Завантажуємо редакційні дані…</p>
    <p v-else-if="error" class="dv-state discussions-admin__state--error" role="alert">
      Дані не завантажено. Перевірте доступ і спробуйте ще раз.
    </p>

    <template v-else-if="data">
      <section class="discussions-admin__metrics" aria-label="Стан матеріалів">
        <article><strong>{{ data.acts.total }}</strong><span>{{ ukrainianPlural(data.acts.total, materialForms) }}</span></article>
        <article><strong>{{ data.acts.items.filter((item) => item.lifecycle === 'open').length }}</strong><span>{{ ukrainianPlural(data.acts.items.filter((item) => item.lifecycle === 'open').length, openMaterialForms) }}</span></article>
        <article><strong>{{ data.acts.items.filter((item) => item.lifecycle === 'draft').length }}</strong><span>{{ ukrainianPlural(data.acts.items.filter((item) => item.lifecycle === 'draft').length, draftForms) }}</span></article>
        <article><strong>{{ data.consultations.total }}</strong><span>{{ ukrainianPlural(data.consultations.total, meetingForms) }}</span></article>
      </section>

      <section class="discussions-admin__section">
        <header>
          <div><span>01</span><h2>Матеріали обговорень</h2></div>
          <NuxtLink to="/public-discussions/acts/new">
            Створити матеріал
            <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </NuxtLink>
        </header>
        <div class="admin-table-wrap">
          <table>
            <thead><tr><th>Назва</th><th>Стан</th><th>Видимість</th><th>Період</th><th>Участь</th><th><span class="sr-only">Дії</span></th></tr></thead>
            <tbody>
              <tr v-for="act in data.acts.items" :key="act.id">
                <td><strong>{{ act.title }}</strong><small>{{ act.type.name }} · {{ act.category.name }}</small></td>
                <td><span class="state-pill" :class="`state-pill--${act.lifecycle}`">{{ lifecycleLabels[act.lifecycle] }}</span></td>
                <td>{{ act.visibility === 'public' ? 'Публічний' : 'Прихований' }}</td>
                <td><small>{{ formatDiscussionDate(act.opensAt) }}<br />{{ formatDiscussionDate(act.closesAt) }}</small></td>
                <td>
                  <UIcon name="i-lucide-message-circle" aria-hidden="true" />
                  {{ act.commentsCount }} ·
                  <UIcon name="i-lucide-thumbs-up" aria-hidden="true" />
                  {{ act.likesCount }} ·
                  <UIcon name="i-lucide-thumbs-down" aria-hidden="true" />
                  {{ act.dislikesCount }}
                </td>
                <td><NuxtLink :to="`/public-discussions/acts/${act.id}`">Відкрити <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink></td>
              </tr>
              <tr v-if="!data.acts.items.length"><td colspan="6">Матеріалів за цим запитом немає.</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="discussions-admin__section">
        <header>
          <div><span>02</span><h2>Відкриті зустрічі</h2></div>
          <NuxtLink to="/public-discussions/consultations/new">
            Запланувати зустріч
            <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </NuxtLink>
        </header>
        <div class="admin-table-wrap">
          <table>
            <thead><tr><th>Назва</th><th>Коли</th><th>Де</th><th>Стан</th><th><span class="sr-only">Дії</span></th></tr></thead>
            <tbody>
              <tr v-for="meeting in data.consultations.items" :key="meeting.id">
                <td><strong>{{ meeting.title }}</strong></td>
                <td>{{ formatDiscussionDate(meeting.startsAt) }}</td>
                <td>{{ meeting.addressLabel }}</td>
                <td>{{ meeting.timing === 'upcoming' ? 'Майбутня' : 'Минула' }} · {{ meeting.visibility === 'public' ? 'публічна' : 'прихована' }}</td>
                <td><NuxtLink :to="`/public-discussions/consultations/${meeting.id}`">Відкрити <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink></td>
              </tr>
              <tr v-if="!data.consultations.items.length"><td colspan="5">Зустрічей за цим запитом немає.</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.discussions-admin h1 {
  margin: var(--dv-space-1) 0 0;
  color: var(--dv-text);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.discussions-admin__actions {
  display: flex;
  gap: var(--dv-space-3);
}

.discussions-admin__actions a,
.discussions-admin__search button {
  padding: var(--dv-space-3) var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.65rem;
  color: var(--dv-text);
  background: var(--dv-surface);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.discussions-admin__actions a.primary,
.discussions-admin__search button {
  border-color: var(--dv-text);
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
}

.discussions-admin__search {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: var(--dv-space-3);
  align-items: end;
  padding: var(--dv-space-4);
  border-radius: 0.8rem;
  background: var(--dv-surface-sunken);
}

.discussions-admin__search label {
  display: grid;
  gap: var(--dv-space-1);
}

.discussions-admin__search label span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.discussions-admin__search input {
  min-height: 2.7rem;
  padding: var(--dv-space-3) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.55rem;
  background: var(--dv-surface);
  font: inherit;
}

.discussions-admin__metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1px;
  overflow: hidden;
  border-radius: 0.9rem;
  background: var(--dv-surface-muted);
}

.discussions-admin__metrics article {
  display: grid;
  padding: var(--dv-space-5);
  background: var(--dv-surface);
}

.discussions-admin__metrics strong {
  color: var(--dv-text);
  font-size: var(--dv-text-4xl);
}

.discussions-admin__metrics span {
  color: var(--dv-text-muted);
}

.discussions-admin__section {
  display: grid;
  gap: var(--dv-space-4);
}

.discussions-admin__section > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.discussions-admin__section > header > div {
  display: flex;
  align-items: center;
  gap: var(--dv-space-3);
}

.discussions-admin__section h2 {
  margin: 0;
  color: var(--dv-text);
}

.discussions-admin__section > header span,
.discussions-admin__section > header a,
.discussions-admin table a {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.admin-table-wrap {
  overflow-x: auto;
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.9rem;
}

.discussions-admin table {
  width: 100%;
  border-collapse: collapse;
  background: var(--dv-surface);
}

.discussions-admin th,
.discussions-admin td {
  padding: var(--dv-space-4) var(--dv-space-4);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  text-align: left;
  vertical-align: middle;
}

.discussions-admin th {
  color: var(--dv-text-muted);
  background: var(--dv-surface-sunken);
  font-size: var(--dv-text-xs);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

.discussions-admin td > strong,
.discussions-admin td > small {
  display: block;
}

.discussions-admin td small {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
}

.state-pill {
  padding: var(--dv-space-1) var(--dv-space-2);
  border-radius: 999px;
  color: var(--dv-text);
  background: var(--dv-warning-soft);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}







.discussions-admin__state--error {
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

@media (max-width: 48rem) {


  .discussions-admin__actions {
    flex-wrap: wrap;
  }

  .discussions-admin__metrics {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
