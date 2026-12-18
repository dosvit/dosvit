<script setup lang="ts">
import { useAsyncData } from 'nuxt/app'
import { createServicesCatalogPreview } from '../../services-view'
import { useServicesClient } from '../../use-services-client'
import ServicesSectionIcon from './ServicesSectionIcon.vue'

defineProps<{ sectionKey?: string }>()

const client = useServicesClient()
const { data, error, pending } = await useAsyncData(
  'landing-services-catalog',
  () => client.catalog({}),
)
</script>

<template>
  <div class="dv-section">
    <header class="dv-section-header">
      <div>
        <p class="dv-eyebrow">Швидкий маршрут до відповіді</p>
        <h2 class="dv-section-header__title">Послуги громадянам</h2>
      </div>
      <NuxtLink class="dv-section-header__action" to="/services">
        Усі послуги
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </NuxtLink>
    </header>

    <p v-if="pending" class="dv-state">Завантажуємо каталог…</p>
    <p v-else-if="error" class="dv-state is-error" role="alert">
      Каталог послуг тимчасово недоступний.
    </p>
    <p v-else-if="data?.sections.length === 0" class="dv-state">
      Каталог ще наповнюється.
    </p>
    <div v-else class="dv-grid is-wide">
      <article
        v-for="root in data?.sections ?? []"
        :key="root.section.id"
        class="dv-card services-catalog__card"
      >
        <ServicesSectionIcon :icon-key="root.section.iconKey" size="medium" />
        <div class="services-catalog__body">
          <h3 class="dv-card__title">
            <NuxtLink :to="root.section.publicPath">
              {{ root.section.title }}
            </NuxtLink>
          </h3>
          <ul
            v-if="createServicesCatalogPreview(root).children.length"
            class="services-catalog__children"
          >
            <li
              v-for="child in createServicesCatalogPreview(root).children"
              :key="child.section.id"
            >
              <NuxtLink :to="child.section.publicPath">
                {{ child.section.title }}
              </NuxtLink>
            </li>
          </ul>
          <NuxtLink
            v-if="createServicesCatalogPreview(root).remainingChildren"
            class="dv-action"
            :to="root.section.publicPath"
          >
            Ще {{ createServicesCatalogPreview(root).remainingChildren }}
            <Icon name="lucide:arrow-right" aria-hidden="true" />
          </NuxtLink>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
/* Icon beside the section rather than above it: the child list is the point
   of this card, so the glyph must not push it down a line. */
.services-catalog__card {
  display: grid;
  gap: var(--dv-space-5);
  align-content: start;
  grid-template-columns: auto minmax(0, 1fr);
  padding: var(--dv-space-5);
}

.services-catalog__body {
  display: grid;
  gap: var(--dv-space-3);
  align-content: start;
  min-width: 0;
}

.services-catalog__card :where(h3 a) {
  color: inherit;
  text-decoration: none;
}

.services-catalog__card :where(h3 a):hover {
  color: var(--dv-accent);
}

.services-catalog__children {
  display: grid;
  gap: var(--dv-space-2);
  padding: 0;
  margin: 0;
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-sm);
  list-style: none;
}

.services-catalog__children a {
  color: inherit;
  text-decoration: none;
}

.services-catalog__children a:hover {
  color: var(--dv-accent);
  text-decoration: underline;
}
</style>
