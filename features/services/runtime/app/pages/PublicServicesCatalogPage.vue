<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useHead } from 'nuxt/app'
import { createServicesCatalogPreview } from '../../services-view'
import { useServicesClient } from '../../use-services-client'
import ServicesRichText from '../components/ServicesRichText.vue'
import ServicesSectionIcon from '../components/ServicesSectionIcon.vue'

const client = useServicesClient()
const helpDirectionForms = {
  one: 'напрям допомоги',
  few: 'напрями допомоги',
  many: 'напрямів допомоги',
} as const
const { data, error, pending, refresh } = await useAsyncData(
  'services-public-catalog',
  () => client.catalog({}),
)

useHead({
  title: 'Послуги громадянам · DOSVIT',
  meta: [
    {
      name: 'description',
      content:
        'Каталог муніципальних послуг, заяв, довідок і корисних сервісів громади.',
    },
  ],
  link: [{ rel: 'canonical', href: '/services' }],
})
</script>

<template>
  <main class="dv-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Громада поруч у важливих справах</p>
        <h1 class="dv-page-header__title">Послуги громадянам</h1>
      </div>
      <aside
        class="dv-page-header__aside dv-figure"
        aria-label="Кількість розділів"
      >
        <strong>
          {{ String(data?.sections.length ?? 0).padStart(2, '0') }}
        </strong>
        <span>
          {{ ukrainianPlural(data?.sections.length ?? 0, helpDirectionForms) }}
        </span>
      </aside>
    </header>

    <section
      v-if="data?.aboutHtml"
      class="services-about"
      aria-labelledby="services-about-title"
    >
      <div>
        <p class="dv-eyebrow">Про каталог</p>
        <h2 id="services-about-title" class="dv-section-header__title">
          Від запиту до результату
        </h2>
      </div>
      <ServicesRichText :html="data.aboutHtml" />
    </section>

    <p v-if="pending && !data" class="dv-state">
      Завантажуємо послуги громади…
    </p>
    <section v-else-if="error" class="dv-empty" role="alert">
      <span class="dv-empty__icon" aria-hidden="true">
        <Icon name="lucide:triangle-alert" />
      </span>
      <h2 class="dv-empty__title">Каталог тимчасово недоступний</h2>
      <p class="dv-empty__text">Спробуйте оновити сторінку за кілька хвилин.</p>
      <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
    </section>
    <section v-else-if="data?.sections.length === 0" class="dv-empty">
      <span class="dv-empty__icon" aria-hidden="true">
        <Icon name="lucide:folder-open" />
      </span>
      <h2 class="dv-empty__title">Каталог ще наповнюється</h2>
      <p class="dv-empty__text">
        Опубліковані послуги з’являться тут після перевірки громадою.
      </p>
    </section>
    <section v-else aria-labelledby="services-sections-title">
      <header class="dv-section-header">
        <div>
          <p class="dv-eyebrow">Оберіть напрям</p>
          <h2 id="services-sections-title" class="dv-section-header__title">
            Каталог послуг
          </h2>
        </div>
      </header>
      <div class="dv-grid is-wide">
        <article
          v-for="root in data?.sections ?? []"
          :key="root.section.id"
          class="dv-card services-card"
        >
          <ServicesSectionIcon :icon-key="root.section.iconKey" size="medium" />
          <div class="services-card__body">
            <h3 class="dv-card__title">
              <NuxtLink :to="root.section.publicPath">
                {{ root.section.title }}
              </NuxtLink>
            </h3>
            <ul
              v-if="createServicesCatalogPreview(root).children.length"
              class="services-card__children"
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
    </section>
  </main>
</template>

<style scoped>



.services-about {
  display: grid;
  gap: var(--dv-space-6) var(--dv-space-8);
  align-items: start;
  grid-template-columns: minmax(0, 0.6fr) minmax(0, 1.4fr);
  padding-bottom: var(--dv-section-gap);
  margin-bottom: var(--dv-section-gap);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.services-card {
  display: grid;
  gap: var(--dv-space-5);
  align-content: start;
  grid-template-columns: auto minmax(0, 1fr);
  padding: var(--dv-space-5);
}

.services-card__body {
  display: grid;
  gap: var(--dv-space-3);
  align-content: start;
  min-width: 0;
}

.services-card :where(h3 a) {
  color: inherit;
  text-decoration: none;
}

.services-card :where(h3 a):hover {
  color: var(--dv-accent);
}

.services-card__children {
  display: grid;
  gap: var(--dv-space-2);
  padding: 0;
  margin: 0;
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-sm);
  list-style: none;
}

.services-card__children a {
  color: inherit;
  text-decoration: none;
}

.services-card__children a:hover {
  color: var(--dv-accent);
  text-decoration: underline;
}

@media (max-width: 780px) {
  .services-about {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
