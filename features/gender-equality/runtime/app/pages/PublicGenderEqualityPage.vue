<script setup lang="ts">
import type {
  GenderEqualityPublicSection,
  GenderEqualitySectionKey,
} from '@dosvit/contracts/gender-equality'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { navigateTo, useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed } from 'vue'

import {
  buildGenderEqualityNavigation,
  flattenGenderEqualityNavigation,
  genderEqualityGeneralKeys,
} from '../../gender-equality-navigation'
import { useGenderEqualityClient } from '../../use-gender-equality-client'

const client = useGenderEqualityClient()
const route = useRoute()
const { data, error, pending, refresh } = await useAsyncData(
  'gender-equality-public-content',
  () => client.public.content({}),
)

const navigation = computed(() =>
  data.value ? buildGenderEqualityNavigation(data.value) : [],
)
const flatNavigation = computed(() =>
  flattenGenderEqualityNavigation(navigation.value).filter(
    (item) => item.children.length === 0,
  ),
)
const routeKey = computed(() => {
  const secondary = route.params.secondary
  const primary = route.params.primary
  return typeof secondary === 'string'
    ? secondary
    : typeof primary === 'string'
      ? primary
      : flatNavigation.value[0]?.key
})

const sectionByKey = computed(
  () =>
    new Map<GenderEqualitySectionKey, GenderEqualityPublicSection>(
      data.value?.sections.map((section) => [section.key, section]) ?? [],
    ),
)
const generalSections = computed(() =>
  genderEqualityGeneralKeys.flatMap((key) => {
    const section = sectionByKey.value.get(key)
    return section ? [section] : []
  }),
)
const selectedSection = computed(() => {
  const key = routeKey.value
  return key && sectionByKey.value.has(key as GenderEqualitySectionKey)
    ? sectionByKey.value.get(key as GenderEqualitySectionKey)
    : undefined
})
const selectedTitle = computed(
  () =>
    flatNavigation.value.find((item) => item.key === routeKey.value)?.label ??
    selectedSection.value?.title ??
    'Гендерна рівність',
)
const hasSelection = computed(() => {
  if (routeKey.value === 'general') return generalSections.value.length > 0
  if (routeKey.value === 'gender-oriented-budgeting') {
    return (
      Boolean(sectionByKey.value.get('videos')) ||
      Boolean(data.value?.relatedDocuments.length)
    )
  }
  if (routeKey.value === 'news') return Boolean(data.value?.relatedNews.length)
  return Boolean(selectedSection.value)
})

/*
 * The narrow-viewport section picker mirrors the sidebar: choosing an entry
 * navigates, so the model is the current path rather than local state. The
 * getter falls back to the first entry because the section index itself is
 * not one of the leaf paths the picker lists, and an unmatched value would
 * leave the trigger blank.
 */
const mobileRoute = computed({
  get: () =>
    flatNavigation.value.find((item) => item.path === route.path)?.path ??
    flatNavigation.value[0]?.path ??
    '',
  set: (path: string) => {
    if (path && path !== route.path) {
      void navigateTo(path)
    }
  },
})

const formatDate = (value: string): string =>
  new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value))

useHead(() => ({
  title: `${selectedTitle.value} · Гендерна рівність · DOSVIT`,
  meta: [
    {
      name: 'description',
      content:
        'Матеріали громади про рівні права, можливості та гендерну політику.',
    },
  ],
}))
</script>

<template>
  <main class="gender-public">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Рівні права · рівні можливості</p>
        <h1 class="dv-page-header__title">Гендерна рівність</h1>
      </div>
      <span class="dv-page-header__aside gender-public__mark" aria-hidden="true"><Icon name="lucide:equal" /></span>
    </header>

    <p v-if="pending" class="dv-state" aria-live="polite">
      Завантажуємо матеріали…
    </p>
    <section v-else-if="error" class="dv-empty" role="alert">
      <h2 class="dv-empty__title">Матеріали не завантажено</h2>
      <p class="dv-empty__text">Перевірте з’єднання та спробуйте ще раз.</p>
      <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
    </section>
    <section v-else-if="data" class="dv-layout gender-public__layout">
      <aside>
        <div class="gender-public__mobile-nav">
          <span>Розділ</span>
          <Select v-model="mobileRoute">
            <SelectTrigger class="w-full" aria-label="Розділ">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="item in flatNavigation"
                :key="item.key"
                :value="item.path"
              >
                {{ item.label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <nav aria-label="Розділи гендерної рівності">
          <ol>
            <li v-for="(item, index) in navigation" :key="item.key">
              <NuxtLink
                :to="item.path"
                :aria-current="item.key === routeKey ? 'page' : undefined"
              >
                <b>{{ String(index + 1).padStart(2, '0') }}</b>
                <span>{{ item.label }}</span>
              </NuxtLink>
              <ol v-if="item.children.length">
                <li v-for="child in item.children" :key="child.key">
                  <NuxtLink
                    :to="child.path"
                    :aria-current="child.key === routeKey ? 'page' : undefined"
                  >
                    {{ child.label }}
                  </NuxtLink>
                </li>
              </ol>
            </li>
          </ol>
        </nav>
      </aside>

      <article class="gender-public__content">
        <header>
          <p>Гендерна політика громади</p>
          <h2>{{ selectedTitle }}</h2>
        </header>

        <template v-if="routeKey === 'general'">
          <section
            v-for="section in generalSections"
            :key="section.key"
            class="gender-public__article"
          >
            <h3>{{ section.title }}</h3>
            <div class="gender-rich-text" v-html="section.bodyHtml" />
          </section>
        </template>

        <template v-else-if="routeKey === 'gender-oriented-budgeting'">
          <section
            v-if="sectionByKey.get('videos')"
            class="gender-public__article"
          >
            <h3>{{ sectionByKey.get('videos')?.title }}</h3>
            <div
              class="gender-rich-text"
              v-html="sectionByKey.get('videos')?.bodyHtml"
            />
          </section>
          <section
            v-if="data.relatedDocuments.length"
            class="gender-public__related"
          >
            <h3>Документи громади</h3>
            <ul>
              <li v-for="document in data.relatedDocuments" :key="document.id">
                <NuxtLink :to="document.publicPath">
                  <span>{{ formatDate(document.publicationDate) }}</span>
                  <strong>{{ document.title }}</strong>
                  <b aria-hidden="true"><Icon name="lucide:arrow-up-right" /></b>
                </NuxtLink>
              </li>
            </ul>
          </section>
        </template>

        <section v-else-if="routeKey === 'news'" class="gender-public__news">
          <NuxtLink
            v-for="item in data.relatedNews"
            :key="item.id"
            :to="item.publicPath"
          >
            <time :datetime="item.publishedAt">
              {{ formatDate(item.publishedAt) }}
            </time>
            <h3>{{ item.title }}</h3>
            <p>{{ item.teaser }}</p>
            <span>Читати новину <Icon name="lucide:arrow-right" aria-hidden="true" /></span>
          </NuxtLink>
        </section>

        <section v-else-if="selectedSection" class="gender-public__article">
          <div class="gender-rich-text" v-html="selectedSection.bodyHtml" />
        </section>

        <section v-if="!hasSelection" class="dv-empty">
          <strong class="dv-empty__title">Цей матеріал ще готується</strong>
          <p class="dv-empty__text">Оберіть інший оприлюднений розділ у меню.</p>
        </section>
      </article>
    </section>
  </main>
</template>

<style scoped>
.gender-public {
  --gender-red: var(--dv-accent);
  --gender-ink: var(--dv-text);
  --gender-paper: var(--dv-text-inverse);
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-space-4) 0 var(--dv-space-20);
  color: var(--gender-ink);
}
.gender-public__content > header p {
  margin: 0 0 var(--dv-space-3);
  color: var(--gender-red);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}
.gender-public__mark {
  color: var(--gender-red);
  font-size: var(--dv-text-3xl);
}
.gender-public__layout {
  padding-top: var(--dv-space-8);
}
.gender-public nav > ol,
.gender-public nav ol ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
.gender-public nav > ol > li {
  border-top: var(--dv-border-width) solid var(--dv-border);
}
.gender-public nav a {
  display: flex;
  gap: var(--dv-space-3);
  padding: var(--dv-space-4) 0;
  color: inherit;
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
  line-height: var(--dv-leading-snug);
  text-decoration: none;
}
.gender-public nav a b {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-caps);
}
.gender-public nav a:hover,
.gender-public nav a[aria-current='page'] {
  color: var(--gender-red);
}
.gender-public nav ol ol {
  padding: 0 0 var(--dv-space-3) var(--dv-space-8);
  border-left: 2px solid var(--dv-border);
}
.gender-public nav ol ol a {
  padding: var(--dv-space-2) 0;
  font-size: var(--dv-text-xs);
}
.gender-public__mobile-nav {
  display: none;
}
.gender-public__content > header {
  margin-bottom: var(--dv-space-8);
}
.gender-public__content > header h2 {
  max-width: 50rem;
  margin: 0;
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
  letter-spacing: var(--dv-tracking-tight);
  overflow-wrap: anywhere;
}
.gender-public__article {
  padding: var(--dv-space-6) 0 var(--dv-space-10);
  border-top: var(--dv-border-width) solid var(--dv-border);
}
.gender-public__article h3,
.gender-public__related h3 {
  margin: 0 0 var(--dv-space-4);
  font-size: var(--dv-title-section);
  letter-spacing: var(--dv-tracking-tight);
}
.gender-rich-text {
  max-width: 48rem;
  font-size: var(--dv-text-md);
  line-height: var(--dv-leading-relaxed);
}
.gender-rich-text :deep(h2),
.gender-rich-text :deep(h3) {
  margin: 1.9em 0 0.55em;
  line-height: var(--dv-leading-tight);
}
.gender-rich-text :deep(a) {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration-thickness: 2px;
}
.gender-rich-text :deep(blockquote) {
  margin: var(--dv-space-6) 0;
  padding: var(--dv-space-4) var(--dv-space-5);
  border-left: 5px solid var(--gender-red);
  background: var(--gender-paper);
}
.gender-public__related {
  padding-top: var(--dv-space-8);
  border-top: var(--dv-border-width) solid var(--dv-border);
}
.gender-public__related ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.gender-public__related li {
  border-top: var(--dv-border-width) solid var(--dv-border);
}
.gender-public__related a {
  display: grid;
  grid-template-columns: 8rem 1fr auto;
  gap: var(--dv-space-4);
  padding: var(--dv-space-4) 0;
  color: inherit;
  text-decoration: none;
}
.gender-public__related a span,
.gender-public__news time {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}
.gender-public__related a:hover strong {
  color: var(--gender-red);
}
.gender-public__news {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1px;
  background: var(--dv-surface-muted);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
}
.gender-public__news a {
  display: grid;
  align-content: start;
  min-height: 18rem;
  padding: var(--dv-space-6);
  color: inherit;
  background: var(--dv-surface);
  text-decoration: none;
  border-radius: var(--dv-radius-md);
}
.gender-public__news h3 {
  margin: var(--dv-space-6) 0 var(--dv-space-3);
  font-size: 1.4rem;
  letter-spacing: var(--dv-tracking-tight);
}
.gender-public__news p {
  margin: 0;
  color: var(--dv-text-muted);
  line-height: var(--dv-leading-normal);
}
.gender-public__news span {
  align-self: end;
  margin-top: var(--dv-space-8);
  color: var(--gender-red);
  font-weight: var(--dv-weight-bold);
}
@media (max-width: 52rem) {

  .gender-public nav {
    display: none;
  }
  .gender-public__mobile-nav {
    display: grid;
    gap: var(--dv-space-1);
  }
  /* Direct child only: the kit select renders its value in a <span> too. */
  .gender-public__mobile-nav > span {
    color: var(--dv-text-muted);
    font-size: var(--dv-text-xs);
    font-weight: var(--dv-weight-bold);
  }
}
@media (max-width: 38rem) {
  .gender-public {
    width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  }
  .gender-public__mark {
    display: none;
  }
  .gender-public__news {
    grid-template-columns: 1fr;
  }
  .gender-public__related a {
    grid-template-columns: 1fr auto;
  }
  .gender-public__related a span {
    grid-column: 1 / -1;
  }
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}

/* Same reason as above: nothing inside the column grid may establish a
   min-content width larger than the phone viewport. */
.gender-public > *,
.gender-public__content,
.gender-public__mobile-nav {
  min-width: 0;
  max-width: 100%;
}
</style>
