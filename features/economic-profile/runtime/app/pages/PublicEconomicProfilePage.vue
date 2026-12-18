<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import {
  createError,
  useAsyncData,
  useHead,
  useRoute,
  useRouter,
} from 'nuxt/app'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import {
  economicProfileCategoryPath,
  economicProfileNavigation,
  economicProfileSectionLabels,
  initialOpenSection,
  parseEconomicProfileCategory,
} from '../../economic-profile-view'
import { useEconomicProfileClient } from '../../use-economic-profile-client'
import PublicEconomicProfileSection from '../components/PublicEconomicProfileSection.vue'

const route = useRoute()
const contentSectionForms = {
  one: 'змістова секція',
  few: 'змістові секції',
  many: 'змістових секцій',
} as const
const router = useRouter()
const routeCategory = route.params.category
const category =
  routeCategory === undefined
    ? 'general'
    : parseEconomicProfileCategory(routeCategory)

if (!category) {
  throw createError({
    statusCode: 404,
    message: 'Розділ економічного профілю не знайдено',
  })
}

const client = useEconomicProfileClient()
const { data, error, pending } = await useAsyncData(
  `economic-profile-public:${category}`,
  () => client.getCategory({ category }),
)

const categoryDefinition = computed(
  () =>
    economicProfileNavigation.find((item) => item.key === category) ??
    economicProfileNavigation[0],
)
const availableSections = computed(() =>
  (data.value?.sections ?? []).filter((section) => section.hasData),
)
const availableSectionKeys = computed(() =>
  availableSections.value.map((section) => section.key),
)
const openSection = computed(() =>
  initialOpenSection(category, availableSectionKeys.value, route.hash),
)
const shareStatus = ref('')

/* The narrow-viewport section picker mirrors the sidebar: choosing an entry
   navigates, so the model is the current category rather than local state. */
const categoryChoice = computed({
  get: () => category,
  set: (next: string) => {
    const selected = parseEconomicProfileCategory(next)
    if (selected) {
      void router.push(economicProfileCategoryPath(selected))
    }
  },
})

async function focusFragment(): Promise<void> {
  if (!import.meta.client || !route.hash) {
    return
  }
  await nextTick()
  let fragment = route.hash.slice(1)
  try {
    fragment = decodeURIComponent(fragment)
  } catch {
    return
  }
  const target = document.getElementById(fragment)
  if (!target) {
    return
  }
  for (
    let parent = target.closest('details');
    parent;
    parent = parent.parentElement?.closest('details') ?? null
  ) {
    parent.open = true
  }
  target.setAttribute('tabindex', '-1')
  target.focus({ preventScroll: true })
  target.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

async function sharePage(): Promise<void> {
  shareStatus.value = ''
  const title = `${categoryDefinition.value.label} · Економічний профіль`
  try {
    if (navigator.share) {
      await navigator.share({
        title,
        url: window.location.href,
      })
      shareStatus.value = 'Посилання поширено.'
      return
    }
    await navigator.clipboard.writeText(window.location.href)
    shareStatus.value = 'Посилання скопійовано.'
  } catch {
    shareStatus.value = 'Не вдалося скопіювати посилання.'
  }
}

watch(
  () => route.hash,
  () => void focusFragment(),
)
onMounted(() => void focusFragment())

const canonicalPath =
  routeCategory === undefined
    ? economicProfileCategoryPath('general')
    : economicProfileCategoryPath(category)

useHead({
  title: () => `${categoryDefinition.value.label} · Економічний профіль`,
  meta: [
    {
      name: 'description',
      content: () =>
        `${categoryDefinition.value.label}: дані та показники розвитку громади.`,
    },
    {
      property: 'og:title',
      content: () =>
        `${categoryDefinition.value.label} · Економічний профіль громади`,
    },
  ],
  link: [{ rel: 'canonical', href: canonicalPath }],
})
</script>

<template>
  <main class="economic-profile">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Портрет громади у фактах</p>
        <h1 class="dv-page-header__title">Економічний профіль</h1>
      </div>
      <aside class="dv-page-header__aside dv-figure" aria-label="Поточний розділ">
        <span class="economic-profile__scope">{{ categoryDefinition.shortLabel }}</span>
        <strong>{{ String(availableSectionKeys.length).padStart(2, '0') }}</strong>
        <small>
          {{
            ukrainianPlural(
              availableSectionKeys.length,
              contentSectionForms,
            )
          }}
        </small>
      </aside>
    </header>

    <div class="economic-profile__mobile-nav">
      <span>Розділ профілю</span>
      <Select v-model="categoryChoice">
        <SelectTrigger class="w-full" aria-label="Розділ профілю">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem
            v-for="item in economicProfileNavigation"
            :key="item.key"
            :value="item.key"
          >
            {{ item.label }}
          </SelectItem>
        </SelectContent>
      </Select>
    </div>

    <div class="dv-layout is-rail-start economic-profile__layout">
      <aside class="economic-profile__sidebar">
        <nav aria-label="Розділи економічного профілю">
          <NuxtLink
            v-for="item in economicProfileNavigation"
            :key="item.key"
            :to="economicProfileCategoryPath(item.key)"
            :class="{ active: item.key === category }"
            :aria-current="item.key === category ? 'page' : undefined"
          >
            <span>{{ item.label }}</span>
            <i aria-hidden="true"><Icon name="lucide:arrow-right" /></i>
          </NuxtLink>
        </nav>

        <nav
          v-if="availableSectionKeys.length"
          class="economic-profile__section-nav"
          aria-label="Зміст поточного розділу"
        >
          <a
            v-for="section in availableSections"
            :key="section.key"
            :href="`#${section.anchor}`"
          >
            {{ economicProfileSectionLabels[section.key] }}
          </a>
        </nav>

        <button type="button" class="economic-profile__share" @click="sharePage">
          <span aria-hidden="true"><Icon name="lucide:share-2" /></span>
          Поширити сторінку
        </button>
        <p class="economic-profile__share-status" aria-live="polite">
          {{ shareStatus }}
        </p>
      </aside>

      <article class="economic-profile__content">
        <header>
          <p>{{ data?.title ?? categoryDefinition.label }}</p>
          <h2>{{ categoryDefinition.label }}</h2>
        </header>

        <p v-if="pending" class="dv-notice" aria-live="polite">
          Завантажуємо показники громади…
        </p>
        <section v-else-if="error" class="dv-empty" role="alert">
          <b aria-hidden="true"><Icon name="lucide:circle-alert" /></b>
          <div>
            <h3 class="dv-empty__title">Дані тимчасово недоступні</h3>
            <p class="dv-empty__text">Оновіть сторінку або спробуйте пізніше.</p>
          </div>
        </section>
        <section
          v-else-if="!data?.sections.some((section) => section.hasData)"
          class="dv-empty"
        >
          <b aria-hidden="true">—</b>
          <div>
            <h3 class="dv-empty__title">Розділ ще не заповнений</h3>
            <p class="dv-empty__text">Громада опублікує інформацію після її перевірки.</p>
          </div>
        </section>
        <div v-else class="economic-profile__sections">
          <PublicEconomicProfileSection
            v-for="section in data?.sections"
            v-show="section.hasData"
            :key="section.key"
            :section="section"
            :core="data.core"
            :open="openSection === section.key"
          />
        </div>
      </article>
    </div>
  </main>
</template>

<style scoped>
.economic-profile {
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: clamp(44px, 7vw, 82px) 0 96px;
  color: var(--dv-text);
}


.economic-profile__mobile-nav {
  display: none;
}

.economic-profile__layout {
  padding-top: var(--dv-space-10);
}

.economic-profile__sidebar {
  position: sticky;
  top: var(--dv-space-6);
  align-self: start;
}

.economic-profile__sidebar nav {
  display: grid;
}

.economic-profile__sidebar nav a {
  display: flex;
  gap: var(--dv-space-3);
  align-items: center;
  justify-content: space-between;
  padding: var(--dv-space-3) 0;
  color: var(--dv-text-muted);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-semibold);
  text-decoration: none;
}

.economic-profile__sidebar nav a:hover,
.economic-profile__sidebar nav a.active {
  color: var(--dv-accent);
}


.economic-profile__sidebar nav a i {
  font-style: normal;
}

.economic-profile__section-nav {
  margin-top: var(--dv-space-5);
  padding-left: var(--dv-space-4);
  border-left: 2px solid var(--dv-accent);
}

.economic-profile__section-nav a {
  padding: var(--dv-space-2) 0 !important;
  border: 0 !important;
  font-size: var(--dv-text-xs) !important;
  font-weight: var(--dv-weight-medium) !important;
  line-height: var(--dv-leading-snug);
}

.economic-profile__share {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  margin-top: var(--dv-space-6);
  padding: 0;
  color: var(--dv-link);
  background: transparent;
  border: 0;
  font: inherit;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.economic-profile__share-status {
  min-height: 1.2em;
  margin: var(--dv-space-2) 0 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

.economic-profile__content > header {
  padding-bottom: var(--dv-space-6);
  border-bottom: 4px solid var(--dv-text);
}

.economic-profile__content > header p,
.economic-profile__content > header h2 {
  margin: 0;
}

.economic-profile__content > header p {
  margin-bottom: var(--dv-space-2);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.economic-profile__content > header h2 {
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.economic-profile__sections {
  border-top: var(--dv-border-width) solid var(--dv-border);
}



@media (max-width: 820px) {
  .economic-profile__layout {
    padding-top: var(--dv-space-5);
  }

  .economic-profile__sidebar {
    display: none;
  }

  .economic-profile__mobile-nav {
    display: grid;
    gap: var(--dv-space-2);
    margin-top: var(--dv-space-6);
  }

  /* Direct child only: the kit select renders its value in a <span> too, and
     a descendant rule uppercased the trigger while the options stayed in
     sentence case. */
  .economic-profile__mobile-nav > span {
    color: var(--dv-text-muted);
    font-size: var(--dv-text-2xs);
    font-weight: var(--dv-weight-bold);
    letter-spacing: var(--dv-tracking-caps);
    text-transform: uppercase;
  }

}

@media (max-width: 560px) {
  .economic-profile {
    width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  }

}

@media (prefers-reduced-motion: reduce) {
  :global(html) {
    scroll-behavior: auto;
  }
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
.economic-profile__scope {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}
</style>
