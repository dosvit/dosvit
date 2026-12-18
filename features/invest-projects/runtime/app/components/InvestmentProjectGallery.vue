<script setup lang="ts">
import type { InvestmentProjectGalleryItem } from '@dosvit/contracts/invest-projects'
import { computed, nextTick, ref } from 'vue'

const props = defineProps<{
  items: readonly InvestmentProjectGalleryItem[]
  projectTitle: string
}>()

const dialog = ref<HTMLDialogElement | null>(null)
const selectedIndex = ref<number | null>(null)
const orderedItems = computed(() =>
  [...props.items].sort(
    (left, right) =>
      left.position - right.position || left.id.localeCompare(right.id),
  ),
)
const displayableIndexes = computed(() =>
  orderedItems.value.flatMap((item, index) =>
    item.object.imageUrl ? [index] : [],
  ),
)
const activeItem = computed(() => {
  if (selectedIndex.value === null) return null
  return orderedItems.value[selectedIndex.value] ?? null
})

const imageAlt = (item: InvestmentProjectGalleryItem, index: number): string =>
  item.caption ?? `${props.projectTitle}, зображення ${index + 1}`

const openImage = async (index: number): Promise<void> => {
  if (!orderedItems.value[index]?.object.imageUrl) return
  selectedIndex.value = index
  await nextTick()
  dialog.value?.showModal()
}

const closeImage = (): void => {
  dialog.value?.close()
}

const moveSelection = (direction: -1 | 1): void => {
  if (selectedIndex.value === null || displayableIndexes.value.length < 2) {
    return
  }
  const current = displayableIndexes.value.indexOf(selectedIndex.value)
  const next =
    (current + direction + displayableIndexes.value.length) %
    displayableIndexes.value.length
  selectedIndex.value = displayableIndexes.value[next] ?? selectedIndex.value
}

const handleDialogKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape') {
    event.preventDefault()
    closeImage()
    return
  }
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    moveSelection(-1)
  }
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    moveSelection(1)
  }
}
</script>

<template>
  <section class="project-gallery" aria-labelledby="project-gallery-title">
    <header>
      <div>
        <p>Матеріали проєкту</p>
        <h2 id="project-gallery-title">Галерея</h2>
      </div>
      <span>{{ orderedItems.length }} фото</span>
    </header>

    <div class="dv-grid project-gallery__grid">
      <template v-for="(item, index) in orderedItems" :key="item.id">
        <button
          v-if="item.object.imageUrl"
          type="button"
          :class="{ 'project-gallery__image--lead': index === 0 }"
          :aria-label="`Збільшити: ${imageAlt(item, index)}`"
          @click="openImage(index)"
        >
          <img
            :src="item.object.imageUrl"
            :alt="imageAlt(item, index)"
            loading="lazy"
          />
          <span>
            <b>{{ String(index + 1).padStart(2, '0') }}</b>
            {{ item.caption ?? 'Переглянути зображення' }}
          </span>
        </button>
        <figure v-else class="project-gallery__unavailable">
          <div aria-hidden="true"><Icon name="lucide:image-off" /></div>
          <figcaption>
            {{ item.caption ?? item.object.originalName }} · попередній перегляд недоступний
          </figcaption>
        </figure>
      </template>
    </div>

    <dialog
      ref="dialog"
      class="dv-inverse project-gallery__dialog"
      aria-label="Перегляд галереї"
      @close="selectedIndex = null"
      @click.self="closeImage"
      @keydown="handleDialogKeydown"
    >
      <button
        type="button"
        class="project-gallery__close"
        aria-label="Закрити галерею"
        @click="closeImage"
      >
        <Icon name="lucide:x" aria-hidden="true" />
      </button>
      <template v-if="activeItem?.object.imageUrl && selectedIndex !== null">
        <figure>
          <img
            :src="activeItem.object.imageUrl"
            :alt="imageAlt(activeItem, selectedIndex)"
          />
          <figcaption>
            <span>{{ selectedIndex + 1 }} / {{ orderedItems.length }}</span>
            {{ activeItem.caption ?? projectTitle }}
          </figcaption>
        </figure>
        <div v-if="displayableIndexes.length > 1" class="project-gallery__navigation">
          <button type="button" aria-label="Попереднє зображення" @click="moveSelection(-1)">
            <Icon name="lucide:arrow-left" aria-hidden="true" />
          </button>
          <button type="button" aria-label="Наступне зображення" @click="moveSelection(1)">
            <Icon name="lucide:arrow-right" aria-hidden="true" />
          </button>
        </div>
      </template>
    </dialog>
  </section>
</template>

<style scoped>
.project-gallery {
  display: grid;
  gap: var(--dv-space-5);
}

.project-gallery > header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--dv-space-5);
}

.project-gallery header p,
.project-gallery header h2 {
  margin: 0;
}

.project-gallery header p {
  margin-bottom: var(--dv-space-1);
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.project-gallery header > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  text-transform: uppercase;
}

.project-gallery__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-3);
}

.project-gallery__grid > button,
.project-gallery__unavailable {
  position: relative;
  min-width: 0;
  min-height: 190px;
  margin: 0;
  padding: 0;
  overflow: hidden;
  background: var(--dv-surface-sunken);
  border: 0;
  border-radius: var(--dv-radius-md);
}

.project-gallery__grid > button {
  color: var(--dv-text-inverse);
  cursor: zoom-in;
  text-align: left;
}

.project-gallery__grid > button:first-child:last-child,
.project-gallery__image--lead {
  grid-column: 1 / -1;
  min-height: 330px;
}

.project-gallery__grid img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform var(--dv-duration-base) var(--dv-ease);
}

.project-gallery__grid button:hover img,
.project-gallery__grid button:focus-visible img {
  transform: scale(1.025);
}


.project-gallery__grid button > span {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  gap: var(--dv-space-3);
  align-items: baseline;
  padding: var(--dv-space-8) var(--dv-space-3) var(--dv-space-3);
  background: linear-gradient(transparent, color-mix(in oklab, var(--dv-neutral-950) 84%, transparent));
  font-size: var(--dv-text-sm);
}

.project-gallery__grid button b {
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-caps);
}

.project-gallery__unavailable {
  display: grid;
  place-items: center;
  padding: var(--dv-space-4);
  color: var(--dv-text-muted);
}

.project-gallery__unavailable div {
  font-size: 2rem;
  font-weight: var(--dv-weight-bold);
}

.project-gallery__unavailable figcaption {
  align-self: end;
  font-size: var(--dv-text-xs);
}

.project-gallery__dialog {
  width: min(1100px, calc(100% - 32px));
  max-width: none;
  height: min(86dvh, 820px);
  max-height: none;
  margin: auto;
  padding: 0;
  overflow: hidden;
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  border: 0;
}

.project-gallery__dialog::backdrop {
  background: color-mix(in oklab, var(--dv-neutral-950) 88%, transparent);
  backdrop-filter: blur(5px);
}

.project-gallery__dialog figure {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  width: 100%;
  height: 100%;
  margin: 0;
}

.project-gallery__dialog figure img {
  width: 100%;
  height: 100%;
  min-height: 0;
  object-fit: contain;
}

.project-gallery__dialog figcaption {
  display: flex;
  gap: var(--dv-space-4);
  padding: var(--dv-space-3) var(--dv-space-16) var(--dv-space-3) var(--dv-space-5);
  background: var(--dv-surface-inverse);
}

.project-gallery__dialog figcaption span {
  flex: none;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.project-gallery__close,
.project-gallery__navigation button {
  display: grid;
  place-items: center;
  color: var(--dv-text-inverse);
  background: color-mix(in oklab, var(--dv-neutral-950) 90%, transparent);
  border: var(--dv-border-width) solid color-mix(in oklab, var(--dv-text-inverse) 32%, transparent);
  cursor: pointer;
}

.project-gallery__close {
  position: absolute;
  z-index: 2;
  top: var(--dv-space-3);
  right: var(--dv-space-3);
  width: 46px;
  height: 46px;
  font-size: 2rem;
  line-height: var(--dv-leading-tight);
}

.project-gallery__navigation {
  position: absolute;
  z-index: 2;
  top: 50%;
  right: var(--dv-space-3);
  left: var(--dv-space-3);
  display: flex;
  justify-content: space-between;
  pointer-events: none;
  transform: translateY(-50%);
}

.project-gallery__navigation button {
  width: 50px;
  height: 50px;
  font-size: 1.4rem;
  pointer-events: auto;
}

@media (prefers-reduced-motion: reduce) {
  .project-gallery__grid img {
    transition: none;
  }
}

@media (max-width: 560px) {
  .project-gallery__grid {
    grid-template-columns: 1fr;
  }

  .project-gallery__grid > button,
  .project-gallery__grid > button:first-child:last-child,
  .project-gallery__image--lead {
    grid-column: auto;
    min-height: 230px;
  }

  .project-gallery__dialog {
    width: 100%;
    height: 100dvh;
  }

  .project-gallery__dialog figcaption {
    display: grid;
    gap: var(--dv-space-1);
  }
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
