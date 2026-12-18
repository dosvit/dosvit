<script setup lang="ts">
import { communityStructurePublicUnitPath } from '@dosvit/community-structure/definition'
import { createError, useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed } from 'vue'

import { useServicesClient } from '../../use-services-client'
import PublicCitizenServiceLink from '../components/PublicCitizenServiceLink.vue'
import ServicesRichText from '../components/ServicesRichText.vue'
import ServicesSectionIcon from '../components/ServicesSectionIcon.vue'

const route = useRoute()
const sectionSlug =
  typeof route.params.sectionSlug === 'string' ? route.params.sectionSlug : null

if (!sectionSlug) {
  throw createError({
    statusCode: 404,
    message: 'Розділ послуг не знайдено',
  })
}

const client = useServicesClient()
const { data, error, pending, refresh } = await useAsyncData(
  `services-public-section:${sectionSlug}`,
  () => client.section({ slug: sectionSlug }),
)

const isRoot = computed(() => data.value?.section.id === data.value?.root.id)
const visibleDirectServices = computed(() =>
  isRoot.value
    ? (data.value?.services ?? []).slice(0, 4)
    : data.value?.services,
)
const hiddenDirectServices = computed(() =>
  isRoot.value ? (data.value?.services ?? []).slice(4) : [],
)

useHead({
  title: () =>
    data.value
      ? `${data.value.section.title} · Послуги громадянам`
      : 'Послуги громадянам',
  meta: [
    {
      name: 'description',
      content: () =>
        data.value
          ? `Послуги розділу «${data.value.section.title}» для мешканців громади.`
          : 'Муніципальні послуги для мешканців громади.',
    },
  ],
  link: [{ rel: 'canonical', href: `/services/${sectionSlug}` }],
})
</script>

<template>
  <main class="dv-page dv-stack">
    <nav class="dv-breadcrumbs" aria-label="Навігаційний шлях">
      <NuxtLink to="/services">Послуги громадянам</NuxtLink>
      <span aria-hidden="true">/</span>
      <NuxtLink v-if="data && !isRoot" :to="data.root.publicPath">
        {{ data.root.title }}
      </NuxtLink>
      <span v-if="data && !isRoot" aria-hidden="true">/</span>
      <span aria-current="page">{{ data?.section.title ?? 'Розділ' }}</span>
    </nav>

    <p v-if="pending && !data" class="dv-state">Завантажуємо розділ…</p>
    <section v-else-if="error || !data" class="dv-empty" role="alert">
      <span class="dv-empty__icon" aria-hidden="true">
        <Icon name="lucide:triangle-alert" />
      </span>
      <h1 class="dv-empty__title">Розділ не знайдено</h1>
      <p class="dv-empty__text">
        Він міг бути знятий з публікації або переміщений.
      </p>
      <button class="dv-btn" type="button" @click="refresh()">
        Перевірити ще раз
      </button>
    </section>

    <template v-else>
      <header class="dv-page-header services-hero">
        <div class="services-hero__identity">
          <ServicesSectionIcon :icon-key="data.root.iconKey" size="large" />
          <div class="dv-page-header__text">
            <p class="dv-page-header__eyebrow">
              {{ isRoot ? 'Напрям послуг' : data.root.title }}
            </p>
            <h1 class="dv-page-header__title">{{ data.section.title }}</h1>
            <ServicesRichText
              v-if="data.section.welcomeHtml"
              :html="data.section.welcomeHtml"
            />
          </div>
        </div>
      </header>

      <div class="services-layout">
        <section aria-labelledby="service-list-title">
          <header class="dv-section-header">
            <div>
              <p class="dv-eyebrow">Оберіть потрібну дію</p>
              <h2 id="service-list-title" class="dv-section-header__title">
                Доступні послуги
              </h2>
            </div>
          </header>

          <div class="dv-stack is-cozy">
            <section v-for="child in data.children" :key="child.section.id">
              <h3 class="services-group__title">
                <NuxtLink :to="child.section.publicPath">
                  {{ child.section.title }}
                  <Icon name="lucide:arrow-right" aria-hidden="true" />
                </NuxtLink>
              </h3>
              <div class="dv-list">
                <PublicCitizenServiceLink
                  v-for="item in child.services"
                  :key="item.id"
                  :item="item"
                />
              </div>
            </section>

            <section v-if="visibleDirectServices?.length">
              <h3 v-if="data.children.length" class="services-group__title">
                Інші
              </h3>
              <div class="dv-list">
                <PublicCitizenServiceLink
                  v-for="item in visibleDirectServices"
                  :key="item.id"
                  :item="item"
                />
              </div>
              <details
                v-if="hiddenDirectServices.length"
                class="services-more"
              >
                <summary>
                  Ще {{ hiddenDirectServices.length }}
                  {{ hiddenDirectServices.length === 1 ? 'послуга' : 'послуги' }}
                </summary>
                <div class="dv-list">
                  <PublicCitizenServiceLink
                    v-for="item in hiddenDirectServices"
                    :key="item.id"
                    :item="item"
                  />
                </div>
              </details>
            </section>

            <section
              v-if="!data.children.length && !data.services.length"
              class="dv-empty"
            >
              <h3 class="dv-empty__title">
                Послуги ще готуються до публікації
              </h3>
              <p class="dv-empty__text">
                Поверніться до каталогу, щоб обрати інший напрям.
              </p>
            </section>
          </div>
        </section>

        <aside class="services-aside">
          <section
            v-if="data.responsible"
            class="dv-rail"
            aria-labelledby="responsible-title"
          >
            <div class="dv-rail__group">
              <p class="dv-rail__legend">Відповідальна сторона</p>
              <strong id="responsible-title" class="dv-card__title">
                {{
                  data.responsible.kind === 'community-structure-unit'
                    ? data.responsible.unit.label
                    : data.responsible.enterprise.title
                }}
              </strong>
              <span
                v-if="
                  data.responsible.kind === 'community-structure-unit' &&
                  data.responsible.unit.position
                "
                class="dv-card__text"
              >
                {{ data.responsible.unit.position }}
              </span>
              <NuxtLink
                v-if="data.responsible.kind === 'community-structure-unit'"
                class="dv-action"
                :to="communityStructurePublicUnitPath(data.responsible.unit.slug)"
              >
                Контакти й години роботи
                <Icon name="lucide:arrow-right" aria-hidden="true" />
              </NuxtLink>
              <NuxtLink
                v-else
                class="dv-action"
                :to="data.responsible.enterprise.publicPath"
              >
                Профіль установи
                <Icon name="lucide:arrow-right" aria-hidden="true" />
              </NuxtLink>
            </div>
          </section>

          <section
            v-if="data.relatedDocuments.length"
            class="dv-rail"
            aria-labelledby="related-documents-title"
          >
            <div class="dv-rail__group">
              <p class="dv-rail__legend">Матеріали</p>
              <strong id="related-documents-title" class="dv-card__title">
                Пов’язані документи
              </strong>
              <NuxtLink
                v-for="document in data.relatedDocuments"
                :key="document.id"
                class="services-document"
                :to="document.publicPath"
              >
                <small class="dv-card__meta">{{ document.type.title }}</small>
                <strong>{{ document.title }}</strong>
                <small class="dv-card__meta">
                  {{ document.publicationDate }}
                </small>
              </NuxtLink>
            </div>
          </section>
        </aside>
      </div>

      <section
        v-if="data.relatedNews.length"
        class="services-news"
        aria-labelledby="services-news-title"
      >
        <header class="dv-section-header">
          <div>
            <p class="dv-eyebrow">Оновлення громади</p>
            <h2 id="services-news-title" class="dv-section-header__title">
              Новини за темою
            </h2>
          </div>
        </header>
        <div class="dv-grid">
          <NuxtLink
            v-for="article in data.relatedNews"
            :key="article.id"
            class="dv-card dv-card-link"
            :to="`/news/${article.slug}`"
          >
            <span class="dv-card__body">
              <small class="dv-card__meta">{{ article.category.label }}</small>
              <strong class="dv-card__title">{{ article.title }}</strong>
              <span class="dv-card__text">{{ article.teaser }}</span>
            </span>
          </NuxtLink>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.services-hero__identity {
  display: flex;
  gap: var(--dv-space-5);
  align-items: flex-start;
  min-width: 0;
}

/* Service list beside the responsible-party rail. */
.services-layout {
  display: grid;
  gap: var(--dv-space-8);
  align-items: start;
  grid-template-columns: minmax(0, 1fr) minmax(240px, 300px);
}

.services-aside {
  display: grid;
  gap: var(--dv-space-4);
}

.services-group__title {
  margin-bottom: var(--dv-space-3);
  font-size: var(--dv-title-card);
}

.services-group__title a {
  display: inline-flex;
  gap: var(--dv-space-2);
  align-items: center;
  color: inherit;
  text-decoration: none;
}

.services-group__title a:hover {
  color: var(--dv-accent);
}

.services-more {
  margin-top: var(--dv-space-3);
}

.services-more summary {
  padding-block: var(--dv-space-2);
  color: var(--dv-accent);
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-semibold);
  cursor: pointer;
}

.services-more .dv-list {
  margin-top: var(--dv-space-3);
}

.services-document {
  display: grid;
  gap: 2px;
  color: var(--dv-text);
  font-size: var(--dv-text-sm);
  text-decoration: none;
}

.services-document:hover strong {
  color: var(--dv-accent);
}

.services-news {
  padding-top: var(--dv-space-8);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

@media (max-width: 900px) {
  .services-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
