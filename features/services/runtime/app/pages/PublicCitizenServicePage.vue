<script setup lang="ts">
import { openDownloadInNewTab } from '@dosvit/ui/lib/open-download'
import { createError, useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed, ref } from 'vue'
import { formatServicesDate, formatServicesFileSize } from '../../services-view'
import { useServicesClient } from '../../use-services-client'
import ServicesRichText from '../components/ServicesRichText.vue'
import ServicesSectionIcon from '../components/ServicesSectionIcon.vue'

const route = useRoute()
const sectionSlug =
  typeof route.params.sectionSlug === 'string' ? route.params.sectionSlug : null
const serviceSlug =
  typeof route.params.serviceSlug === 'string' ? route.params.serviceSlug : null

if (!sectionSlug || !serviceSlug) {
  throw createError({
    statusCode: 404,
    message: 'Послугу не знайдено',
  })
}

const client = useServicesClient()
const {
  data: service,
  error,
  pending,
  refresh,
} = await useAsyncData(
  `services-public-detail:${sectionSlug}:${serviceSlug}`,
  () => client.get({ sectionSlug, serviceSlug }),
)
const shareStatus = ref('')
const downloadingId = ref<string | null>(null)
const downloadError = ref('')

const hasProcessDetails = computed(
  () =>
    Boolean(service.value?.instructionsHtml) ||
    service.value?.serviceTerm !== null ||
    Boolean(service.value?.refusalHtml) ||
    service.value?.resultText !== null,
)

async function shareService(): Promise<void> {
  shareStatus.value = ''
  if (!import.meta.client || !service.value) {
    return
  }
  try {
    if (navigator.share) {
      await navigator.share({
        title: service.value.title,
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

async function downloadTemplate(relationId: string): Promise<void> {
  downloadingId.value = relationId
  downloadError.value = ''
  try {
    await openDownloadInNewTab(async () => {
      const download = await client.media.download({ relationId })
      return download.url
    })
  } catch {
    downloadError.value =
      'Файл тимчасово недоступний. Спробуйте завантажити його пізніше.'
  } finally {
    downloadingId.value = null
  }
}

useHead({
  title: () =>
    service.value
      ? `${service.value.title} · Послуги громадянам`
      : 'Послуги громадянам',
  meta: [
    {
      name: 'description',
      content: () =>
        service.value?.resultText ??
        service.value?.serviceTerm ??
        'Умови та порядок отримання муніципальної послуги.',
    },
  ],
  link: [
    {
      rel: 'canonical',
      href: `/services/${sectionSlug}/${serviceSlug}`,
    },
  ],
})
</script>

<template>
  <main class="dv-page dv-stack">
    <nav class="dv-breadcrumbs" aria-label="Навігаційний шлях">
      <NuxtLink to="/services">Послуги громадянам</NuxtLink>
      <span aria-hidden="true">/</span>
      <NuxtLink :to="service?.section.publicPath ?? `/services/${sectionSlug}`">
        {{ service?.section.title ?? 'Розділ' }}
      </NuxtLink>
      <span aria-hidden="true">/</span>
      <span aria-current="page">{{ service?.title ?? 'Послуга' }}</span>
    </nav>

    <p v-if="pending && !service" class="dv-state">
      Завантажуємо умови послуги…
    </p>
    <section v-else-if="error || !service" class="dv-empty" role="alert">
      <span class="dv-empty__icon" aria-hidden="true">
        <Icon name="lucide:triangle-alert" />
      </span>
      <h1 class="dv-empty__title">Послугу не знайдено</h1>
      <p class="dv-empty__text">
        Перевірте адресу або поверніться до каталогу.
      </p>
      <button class="dv-btn" type="button" @click="refresh()">
        Перевірити ще раз
      </button>
    </section>

    <template v-else>
      <header class="dv-page-header service-hero">
        <div class="service-hero__identity">
          <ServicesSectionIcon :icon-key="service.root.iconKey" size="large" />
          <div class="dv-page-header__text">
            <p class="dv-page-header__eyebrow">{{ service.section.title }}</p>
            <h1 class="dv-page-header__title">{{ service.title }}</h1>
            <ServicesRichText v-if="service.bodyHtml" :html="service.bodyHtml" />
            <div class="dv-meta service-hero__meta">
              <span>Оновлено {{ formatServicesDate(service.updatedAt) }}</span>
              <button class="dv-btn is-small" type="button" @click="shareService">
                <Icon name="lucide:share-2" aria-hidden="true" />
                Поширити
              </button>
              <span aria-live="polite">{{ shareStatus }}</span>
            </div>
          </div>
        </div>
      </header>

      <section
        v-if="service.onlineLinks.length"
        class="service-online"
        aria-labelledby="online-services-title"
      >
        <header class="dv-section-header">
          <div>
            <p class="dv-eyebrow">Без візиту до установи</p>
            <h2 id="online-services-title" class="dv-section-header__title">
              Послуги онлайн
            </h2>
          </div>
        </header>
        <div class="dv-link-grid">
          <a
            v-for="link in service.onlineLinks"
            :key="link.id"
            class="dv-link-grid__item"
            :href="link.url"
            target="_blank"
            rel="external noopener noreferrer"
          >
            <strong>{{ link.title }}</strong>
            <span aria-hidden="true">
              <Icon name="lucide:external-link" />
            </span>
            <span class="dv-visually-hidden">
              (відкриється в новій вкладці)
            </span>
          </a>
        </div>
      </section>

      <div class="service-layout">
        <article class="dv-stack is-cozy">
          <section v-if="hasProcessDetails" aria-labelledby="service-process-title">
            <header class="dv-section-header">
              <div>
                <p class="dv-eyebrow">Порядок дій</p>
                <h2 id="service-process-title" class="dv-section-header__title">
                  Як отримати послугу
                </h2>
              </div>
            </header>
            <ServicesRichText
              v-if="service.instructionsHtml"
              :html="service.instructionsHtml"
            />

            <dl
              v-if="service.serviceTerm || service.resultText"
              class="dv-definition service-process__facts"
            >
              <template v-if="service.serviceTerm">
                <dt>Строк надання</dt>
                <dd>{{ service.serviceTerm }}</dd>
              </template>
              <template v-if="service.resultText">
                <dt>Результат</dt>
                <dd>{{ service.resultText }}</dd>
              </template>
            </dl>

            <details v-if="service.refusalHtml" class="service-refusal">
              <summary>Підстави для відмови</summary>
              <ServicesRichText :html="service.refusalHtml" />
            </details>
          </section>

          <section
            v-if="service.templates.length"
            aria-labelledby="service-templates-title"
          >
            <header class="dv-section-header">
              <div>
                <p class="dv-eyebrow">Підготуйте звернення</p>
                <h2
                  id="service-templates-title"
                  class="dv-section-header__title"
                >
                  Форми та шаблони
                </h2>
              </div>
            </header>
            <ul class="dv-list">
              <li v-for="template in service.templates" :key="template.id">
                <button
                  class="dv-list__row service-template"
                  type="button"
                  :disabled="downloadingId === template.id"
                  @click="downloadTemplate(template.id)"
                >
                  <span class="service-template__text">
                    <strong>
                      {{ template.title ?? template.object.originalName }}
                    </strong>
                    <small class="dv-card__meta">
                      {{ template.object.originalName }} ·
                      {{ formatServicesFileSize(template.object.sizeBytes) }}
                    </small>
                  </span>
                  <span class="dv-action">
                    <Icon name="lucide:download" aria-hidden="true" />
                    {{
                      downloadingId === template.id
                        ? 'Готуємо…'
                        : 'Завантажити'
                    }}
                  </span>
                </button>
              </li>
            </ul>
            <p v-if="downloadError" class="dv-error" role="alert">
              {{ downloadError }}
            </p>
          </section>

          <section
            v-if="service.rates.length"
            aria-labelledby="service-rates-title"
          >
            <header class="dv-section-header">
              <div>
                <p class="dv-eyebrow">Вартість</p>
                <h2 id="service-rates-title" class="dv-section-header__title">
                  Тарифи
                </h2>
              </div>
              <span v-if="service.ratesUpdatedAt" class="dv-card__meta">
                Оновлено {{ formatServicesDate(service.ratesUpdatedAt) }}
              </span>
            </header>
            <div class="dv-table-scroll" tabindex="0" role="region" aria-label="Тарифи">
              <table class="dv-table">
                <caption class="dv-visually-hidden">
                  Тарифи на послугу «{{ service.title }}»
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Назва</th>
                    <th scope="col">Одиниця</th>
                    <th scope="col">Тариф</th>
                    <th scope="col">Примітка</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="rate in service.rates" :key="rate.id">
                    <th scope="row">{{ rate.title }}</th>
                    <td>{{ rate.unit }}</td>
                    <td><strong>{{ rate.rateText }}</strong></td>
                    <td>{{ rate.note ?? '—' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section
            v-if="service.providers.length"
            aria-labelledby="service-providers-title"
          >
            <header class="dv-section-header">
              <div>
                <p class="dv-eyebrow">Де отримати</p>
                <h2
                  id="service-providers-title"
                  class="dv-section-header__title"
                >
                  Надавачі послуги
                </h2>
              </div>
            </header>
            <div class="dv-grid">
              <NuxtLink
                v-for="provider in service.providers"
                :key="provider.enterprise.id"
                class="dv-card dv-card-link"
                :to="provider.enterprise.publicPath"
              >
                <span class="dv-card__body is-compact">
                  <small class="dv-card__meta">
                    {{ provider.enterprise.sector.title }}
                  </small>
                  <strong class="dv-card__title">
                    {{ provider.enterprise.title }}
                  </strong>
                  <span class="dv-card__text">
                    {{ provider.enterprise.locality }}
                  </span>
                </span>
              </NuxtLink>
            </div>
            <a
              v-if="service.mapUrl"
              class="dv-action service-map-link"
              :href="service.mapUrl"
              target="_blank"
              rel="external noopener noreferrer"
            >
              Відкрити інтерактивну мапу
              <Icon name="lucide:external-link" aria-hidden="true" />
              <span class="dv-visually-hidden">
                (відкриється в новій вкладці)
              </span>
            </a>
          </section>

          <section
            v-if="
              service.relatedDocuments.length ||
              service.rateRegulationDocuments.length
            "
            aria-labelledby="service-documents-title"
          >
            <header class="dv-section-header">
              <div>
                <p class="dv-eyebrow">Правова основа</p>
                <h2
                  id="service-documents-title"
                  class="dv-section-header__title"
                >
                  Документи
                </h2>
              </div>
            </header>
            <div class="dv-stack is-cozy">
              <div v-if="service.rateRegulationDocuments.length">
                <h3 class="dv-rail__legend service-documents__legend">
                  Документи, що регулюють тариф
                </h3>
                <ul class="dv-list">
                  <li
                    v-for="document in service.rateRegulationDocuments"
                    :key="document.id"
                  >
                    <NuxtLink class="dv-list__row" :to="document.publicPath">
                      <span class="service-document">
                        <small class="dv-card__meta">
                          {{ document.type.title }}
                        </small>
                        <strong>{{ document.title }}</strong>
                        <small class="dv-card__meta">
                          {{ document.publicationDate }}
                        </small>
                      </span>
                      <Icon name="lucide:arrow-up-right" aria-hidden="true" />
                    </NuxtLink>
                  </li>
                </ul>
              </div>
              <div v-if="service.relatedDocuments.length">
                <h3 class="dv-rail__legend service-documents__legend">
                  Пов’язані документи
                </h3>
                <ul class="dv-list">
                  <li
                    v-for="document in service.relatedDocuments"
                    :key="document.id"
                  >
                    <NuxtLink class="dv-list__row" :to="document.publicPath">
                      <span class="service-document">
                        <small class="dv-card__meta">
                          {{ document.type.title }}
                        </small>
                        <strong>{{ document.title }}</strong>
                        <small class="dv-card__meta">
                          {{ document.publicationDate }}
                        </small>
                      </span>
                      <Icon name="lucide:arrow-up-right" aria-hidden="true" />
                    </NuxtLink>
                  </li>
                </ul>
              </div>
            </div>
          </section>
        </article>

        <aside class="service-aside">
          <section
            v-if="service.serviceTerm || service.resultText"
            class="dv-rail"
          >
            <div class="dv-rail__group">
              <p class="dv-rail__legend">Коротко</p>
              <dl class="dv-definition">
                <template v-if="service.serviceTerm">
                  <dt>Строк</dt>
                  <dd>{{ service.serviceTerm }}</dd>
                </template>
                <template v-if="service.resultText">
                  <dt>Результат</dt>
                  <dd>{{ service.resultText }}</dd>
                </template>
              </dl>
            </div>
          </section>
          <section v-if="service.regulatoryLinks.length" class="dv-rail">
            <div class="dv-rail__group">
              <p class="dv-rail__legend">Нормативна база</p>
              <a
                v-for="link in service.regulatoryLinks"
                :key="link.id"
                class="dv-action"
                :href="link.url"
                target="_blank"
                rel="external noopener noreferrer"
              >
                {{ link.title }}
                <Icon name="lucide:external-link" aria-hidden="true" />
                <span class="dv-visually-hidden">
                  (відкриється в новій вкладці)
                </span>
              </a>
            </div>
          </section>
        </aside>
      </div>
    </template>
  </main>
</template>

<style scoped>
.service-hero__identity {
  display: flex;
  gap: var(--dv-space-5);
  align-items: flex-start;
  min-width: 0;
}

.service-hero__meta {
  display: flex;
  gap: var(--dv-space-3);
  align-items: center;
  flex-wrap: wrap;
  margin-top: var(--dv-space-4);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.service-online {
  padding-bottom: var(--dv-section-gap);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

/* Procedure beside a short reference rail: the term and result are the two
   facts a reader checks before deciding to read the whole procedure. */
.service-layout {
  display: grid;
  gap: var(--dv-space-8);
  align-items: start;
  grid-template-columns: minmax(0, 1fr) minmax(240px, 300px);
}

.service-aside {
  display: grid;
  gap: var(--dv-space-4);
}

.service-process__facts {
  margin-top: var(--dv-space-5);
}

.service-refusal {
  margin-top: var(--dv-space-5);
}

.service-refusal summary {
  padding-block: var(--dv-space-2);
  color: var(--dv-accent);
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-semibold);
  cursor: pointer;
}

/* The whole row is the download control, so it carries no button chrome. */
.service-template {
  width: 100%;
  color: inherit;
  background: transparent;
  border: 0;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.service-template:disabled {
  cursor: wait;
  opacity: 0.6;
}

.service-template__text {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}

.service-map-link {
  margin-top: var(--dv-space-4);
}

.service-documents__legend {
  margin-bottom: var(--dv-space-3);
}

.service-document {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}

@media (max-width: 900px) {
  .service-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}

.service-layout > *,
.service-layout section {
  min-width: 0;
}
</style>
