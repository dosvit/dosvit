<script setup lang="ts">
/*
 * Component workbench — the focused workbench the rewrite plan left open in
 * section 3.5, rather than a second component gallery in a second build.
 *
 * It renders inside the real public shell, on the real Tailwind and design
 * token pipeline, so what it shows is what ships. A separate Storybook build
 * would prove a component correct under a configuration no page ever uses,
 * which is precisely the failure mode this page exists to close.
 *
 * Development only: the route is absent from production builds.
 */
import { computed, ref } from 'vue'
import WorkbenchStory from '../workbench/WorkbenchStory.vue'
import ActionsStory from '../workbench/stories/ActionsStory.vue'
import CompositionStory from '../workbench/stories/CompositionStory.vue'
import FiltersStory from '../workbench/stories/FiltersStory.vue'
import FormsStory from '../workbench/stories/FormsStory.vue'
import OverlaysStory from '../workbench/stories/OverlaysStory.vue'
import PrimitivesStory from '../workbench/stories/PrimitivesStory.vue'
import SurfacesStory from '../workbench/stories/SurfacesStory.vue'

if (!import.meta.dev) {
  throw createError({ statusCode: 404, statusMessage: 'Not Found' })
}

const themes = [
  'sirius',
  'vega',
  'rigel',
  'altair',
  'aldebaran',
  'arcturus',
  'capella',
  'antares',
] as const
type Theme = (typeof themes)[number]

const surfaces = [
  { value: '', label: 'Полотно' },
  { value: 'is-sunken', label: 'Заглиблена' },
  { value: 'is-inverse', label: 'Інверсна' },
] as const

const fontScales = [0, 1, 2, 3, 4] as const

const schemes = [
  { value: '', label: 'Як у системі' },
  { value: 'light', label: 'Світла' },
  { value: 'dark', label: 'Темна' },
] as const

const theme = ref<Theme>('sirius')
const scheme = ref<(typeof schemes)[number]['value']>('')
const surface = ref<(typeof surfaces)[number]['value']>('')
const contrast = ref<'default' | 'high-contrast'>('default')
const fontScale = ref<(typeof fontScales)[number]>(0)

/*
 * The shell sets these on <html> from the municipality bootstrap; a page-level
 * useHead registers later and therefore wins, and the override is dropped
 * again as soon as the route is left.
 */
/*
 * The font scale is a root font-size, and the high-contrast rules are written
 * against <html>, so both have to go there. The theme cannot: the shell
 * repeats `data-dosvit-theme` on its own wrapper, and a custom property is
 * resolved from the nearest ancestor that declares it, so an <html> override
 * never reached anything. The theme is set on this page's own root instead,
 * which sits inside that wrapper.
 *
 * The colour scheme has to be on <html> too, and for a different reason:
 * `color` is inherited, so `light-dark()` in the body ink is resolved once on
 * <body> and handed down already decided. Scoping the scheme to a subtree
 * flipped the backgrounds and left the text at its light value.
 */
useHead(() => ({
  title: 'Майстерня компонентів',
  htmlAttrs: {
    'data-dosvit-accessibility': contrast.value,
    'data-dosvit-color-scheme': scheme.value || 'auto',
    'data-dosvit-font-scale': String(fontScale.value),
  },
}))

const sections = [
  {
    title: 'Кит',
    stories: [
      { id: 'button', label: 'Button' },
      { id: 'badge', label: 'Badge' },
      { id: 'input', label: 'Input' },
      { id: 'checkbox', label: 'Checkbox' },
      { id: 'select', label: 'Select' },
      { id: 'popover', label: 'Popover' },
      { id: 'command', label: 'Command' },
      { id: 'dialog', label: 'Dialog' },
      { id: 'alert', label: 'Alert' },
      { id: 'card', label: 'Card' },
      { id: 'separator', label: 'Separator' },
      { id: 'skeleton', label: 'Skeleton' },
      { id: 'range-calendar', label: 'RangeCalendar' },
    ],
  },
  {
    title: 'Фільтри',
    stories: [
      { id: 'facet-tag-select', label: 'FacetTagSelect' },
      { id: 'date-range-field', label: 'DateRangeField' },
      { id: 'number-range-field', label: 'NumberRangeField' },
      { id: 'filter-bar', label: 'Смуга фільтрів' },
    ],
  },
  {
    title: 'Примітиви',
    stories: [
      { id: 'dv-buttons', label: 'dv-btn' },
      { id: 'dv-chips', label: 'dv-chip / dv-tag' },
      { id: 'dv-fields', label: 'dv-input' },
      { id: 'dv-feedback', label: 'dv-notice' },
      { id: 'dv-navigation', label: 'Навігація' },
      { id: 'dv-data', label: 'Дані' },
      { id: 'dv-tiles', label: 'dv-tiles' },
    ],
  },
  {
    title: 'Композиція',
    stories: [
      { id: 'dv-masthead', label: 'dv-masthead' },
      { id: 'dv-layout', label: 'dv-layout' },
      { id: 'dv-form', label: 'dv-form / dv-actions' },
      { id: 'dv-dropzone', label: 'dv-dropzone / dv-file' },
      { id: 'dv-meta', label: 'dv-meta' },
      { id: 'dv-gallery', label: 'dv-gallery' },
      { id: 'dv-page-parts', label: 'Частини сторінки' },
      { id: 'dv-skeleton-stack', label: 'dv-skeleton-stack' },
    ],
  },
] as const

const storyCount = computed(() =>
  sections.reduce((total, section) => total + section.stories.length, 0),
)
</script>

<template>
  <div class="wb" :data-dosvit-theme="theme">
    <div class="dv-band is-tight">
      <div class="dv-band__inner">
        <header class="dv-page-header">
          <div class="dv-page-header__text">
            <p class="dv-page-header__eyebrow">Лише для розробки</p>
            <h1 class="dv-page-header__title">Майстерня компонентів</h1>
            <p class="dv-page-header__lead">
              {{ storyCount }} компонентів спільного набору в усіх станах.
              Перемикачі нижче міняють тему, контраст, масштаб шрифту та тип
              поверхні для всієї сторінки — це саме ті осі, на яких ламався
              попередній перенос дизайну.
            </p>
          </div>
        </header>

        <div class="wb-controls">
          <label class="wb-control">
            <span class="dv-label">Тема</span>
            <select v-model="theme" class="wb-native">
              <option v-for="value in themes" :key="value" :value="value">
                {{ value }}
              </option>
            </select>
          </label>

          <label class="wb-control">
            <span class="dv-label">Поверхня</span>
            <select v-model="surface" class="wb-native">
              <option
                v-for="option in surfaces"
                :key="option.label"
                :value="option.value"
              >
                {{ option.label }}
              </option>
            </select>
          </label>

          <label class="wb-control">
            <span class="dv-label">Схема</span>
            <select v-model="scheme" class="wb-native">
              <option
                v-for="option in schemes"
                :key="option.label"
                :value="option.value"
              >
                {{ option.label }}
              </option>
            </select>
          </label>

          <label class="wb-control">
            <span class="dv-label">Контраст</span>
            <select v-model="contrast" class="wb-native">
              <option value="default">Звичайний</option>
              <option value="high-contrast">Високий</option>
            </select>
          </label>

          <label class="wb-control">
            <span class="dv-label">Масштаб шрифту</span>
            <select v-model="fontScale" class="wb-native">
              <option v-for="value in fontScales" :key="value" :value="value">
                {{ value }}
              </option>
            </select>
          </label>
        </div>
      </div>
    </div>

    <!--
      The index is a bar, not a rail. A sidebar took 12rem plus a gap out of
      the content column, so every specimen was laid out at 976px while the
      pages it stands in for get the full 1200px: the filter bar broke to four
      columns instead of six, and anything built on `auto-fit` differed from
      what ships. The stories now occupy exactly the column a page occupies.
    -->
    <nav class="wb-index" aria-label="Компоненти">
      <div class="dv-band__inner wb-index__inner">
        <template v-for="section in sections" :key="section.title">
          <span class="wb-index__legend">{{ section.title }}</span>
          <a
            v-for="story in section.stories"
            :key="story.id"
            class="wb-index__link"
            :href="`#${story.id}`"
          >
            {{ story.label }}
          </a>
        </template>
      </div>
    </nav>

    <div class="dv-band" :class="surface">
      <div class="dv-band__inner">
        <div class="wb-stories">
          <ActionsStory />
          <FormsStory />
          <OverlaysStory />
          <SurfacesStory />
          <FiltersStory />
          <PrimitivesStory />
          <CompositionStory />

          <WorkbenchStory
            id="wb-end"
            title="Кінець"
            note="Якщо все вище читається на кожній темі, кожній поверхні та кожному масштабі шрифту — набір готовий до використання на сторінках."
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.wb-controls {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-4);
  align-items: end;
  padding: var(--dv-space-4);
  background: var(--dv-surface-sunken);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-sm);
}

.wb-control {
  display: flex;
  flex-direction: column;
  gap: var(--dv-space-1);
}

/*
 * The workbench chrome deliberately uses bare native selects: they are the
 * control the site no longer ships, kept here as the visual reference for why
 * — an operating-system popup inside a themed page.
 */
.wb-native {
  min-width: 9rem;
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border-strong);
  border-radius: var(--dv-radius-sm);
  font-size: var(--dv-text-sm);
}

.wb {
  background: var(--dv-canvas);
}

.wb-index {
  position: sticky;
  top: 0;
  z-index: 5;
  padding-block: var(--dv-space-2);
  background: var(--dv-surface);
  border-block: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
}

.wb-index__inner {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1) var(--dv-space-3);
  align-items: baseline;
}

.wb-index__legend {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-semibold);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

.wb-index__link {
  color: inherit;
  font-size: var(--dv-text-xs);
  text-decoration: none;
}

.wb-index__link:hover {
  text-decoration: underline;
}

.wb-stories {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: var(--dv-space-8);
}
</style>
