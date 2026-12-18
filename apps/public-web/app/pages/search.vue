<script setup lang="ts">
import type { PublicSearchOutput } from '@dosvit/contracts/search'
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@dosvit/ui/components/alert'
import { Button } from '@dosvit/ui/components/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@dosvit/ui/components/card'
import { Skeleton } from '@dosvit/ui/components/skeleton'
import { useAsyncData } from 'nuxt/app'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { usePublicSearchClient } from '@/platform/search-client'
import {
  createPublicSearchLocation,
  readPublicSearchPage,
  readPublicSearchQuery,
} from '@/platform/search-route'
import { usePlatformBootstrap } from '@/platform/use-platform-bootstrap'

type SearchPageState =
  | PublicSearchOutput
  | {
      readonly status: 'idle'
    }

const route = useRoute()
const router = useRouter()
const client = usePublicSearchClient()
const { data: platformState } = await usePlatformBootstrap()
const query = computed(() => readPublicSearchQuery(route.query.q))
const page = computed(() => readPublicSearchPage(route.query.page))
const draftQuery = ref(query.value)
const pageSize = 10

watch(query, (value) => {
  draftQuery.value = value
})

const {
  data: result,
  pending,
  refresh,
} = await useAsyncData<SearchPageState>(
  'dosvit-public-search',
  async () => {
    if (query.value.length < 2) {
      return { status: 'idle' }
    }
    return client.public({
      query: query.value,
      page: page.value,
      pageSize,
    })
  },
  {
    watch: [query, page],
  },
)

const municipalityName = computed(() =>
  platformState.value?.status === 'ready'
    ? platformState.value.bootstrap.municipality.shortName
    : 'громаді',
)

const pageCount = computed(() =>
  result.value?.status === 'ok'
    ? Math.max(1, Math.ceil(result.value.total / result.value.pageSize))
    : 1,
)

useHead(() => ({
  title:
    query.value.length >= 2
      ? `Пошук: ${query.value} · ${municipalityName.value}`
      : `Пошук · ${municipalityName.value}`,
  meta: [{ name: 'robots', content: 'noindex,follow' }],
}))

function submitSearch(): void {
  const normalized = draftQuery.value.trim()
  if (normalized.length < 2) {
    return
  }
  void router.push(createPublicSearchLocation(normalized))
}

function goToPage(nextPage: number): void {
  if (nextPage < 1 || nextPage > pageCount.value) {
    return
  }
  void router.push(createPublicSearchLocation(query.value, nextPage))
}
</script>

<template>
  <main class="search-page">
    <header class="search-page__intro">
      <p class="search-page__eyebrow">Пошук по сайту</p>
      <h1>Знайти інформацію громади «{{ municipalityName }}»</h1>
      <p>
        Введіть щонайменше два символи. Пошук показує лише опубліковані
        матеріали цієї громади.
      </p>
    </header>

    <form class="dv-form search-page__form" role="search" @submit.prevent="submitSearch">
      <label for="site-search">Запит</label>
      <div class="search-page__controls">
        <input
          id="site-search"
          v-model="draftQuery"
          name="q"
          type="search"
          minlength="2"
          maxlength="200"
          autocomplete="off"
          placeholder="Наприклад, адміністративні послуги"
          required
        >
        <Button type="submit">Знайти</Button>
      </div>
    </form>

    <div
      v-if="pending"
      class="search-page__results"
      aria-busy="true"
      aria-live="polite"
    >
      <Skeleton v-for="index in 3" :key="index" class="search-page__skeleton" />
    </div>

    <Card v-else-if="!result || result.status === 'idle'">
      <CardHeader>
        <CardTitle>Почніть із пошукового запиту</CardTitle>
        <CardDescription>
          Результати з’являться тут після введення щонайменше двох символів.
        </CardDescription>
      </CardHeader>
    </Card>

    <Alert v-else-if="result.status === 'unavailable'">
      <AlertTitle>Пошук тимчасово недоступний</AlertTitle>
      <AlertDescription>
        Спробуйте ще раз. Інші сторінки сайту продовжують працювати.
      </AlertDescription>
      <Button type="button" variant="outline" @click="refresh()">
        Повторити
      </Button>
    </Alert>

    <section v-else class="search-page__results" aria-live="polite">
      <p class="search-page__count">
        Знайдено: <strong>{{ result.total }}</strong>
      </p>

      <Card v-if="result.items.length === 0">
        <CardHeader>
          <CardTitle>Нічого не знайдено</CardTitle>
          <CardDescription>
            Спробуйте коротший запит або інші ключові слова.
          </CardDescription>
        </CardHeader>
      </Card>

      <article
        v-for="item in result.items"
        :key="`${item.featureKey}:${item.id}`"
        class="search-result"
      >
        <NuxtLink :to="item.path">
          <h2>{{ item.title }}</h2>
        </NuxtLink>
        <p v-if="item.summary">{{ item.summary }}</p>
        <span>{{ item.path }}</span>
      </article>

      <nav
        v-if="pageCount > 1"
        class="dv-pagination"
        aria-label="Сторінки результатів пошуку"
      >
        <Button
          type="button"
          variant="outline"
          :disabled="page <= 1"
          @click="goToPage(page - 1)"
        >
          Назад
        </Button>
        <span>Сторінка {{ page }} з {{ pageCount }}</span>
        <Button
          type="button"
          variant="outline"
          :disabled="page >= pageCount"
          @click="goToPage(page + 1)"
        >
          Далі
        </Button>
      </nav>
    </section>
  </main>
</template>
