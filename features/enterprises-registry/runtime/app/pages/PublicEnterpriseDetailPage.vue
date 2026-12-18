<script setup lang="ts">
import type { EnterprisePropertyType } from '@dosvit/contracts/enterprises-registry'
import { isMappableCoordinate } from '@dosvit/map-ui/model'
import DosvitMap from '@dosvit/map-ui/vue'
import {
  createError,
  useAsyncData,
  useHead,
  useRoute,
  useRuntimeConfig,
} from 'nuxt/app'
import { computed } from 'vue'

import { useEnterprisesRegistryClient } from '../../use-enterprises-registry-client'

const route = useRoute()
const slug =
  typeof route.params.enterpriseSlug === 'string'
    ? route.params.enterpriseSlug
    : ''
const client = useEnterprisesRegistryClient()
const mapTiles = useRuntimeConfig().public.dosvitMapTiles
const { data, error } = await useAsyncData(
  `enterprises-registry-public-detail:${slug}`,
  () => client.get({ slug }),
)

if (!data.value) {
  throw createError({
    statusCode: 404,
    message: 'Підприємство не знайдено',
    cause: error.value,
  })
}

const enterprise = data.value
const products = computed(() =>
  enterprise.offerings.filter((offering) => offering.kind === 'product'),
)
const services = computed(() =>
  enterprise.offerings.filter((offering) => offering.kind === 'service'),
)
const mapMarkers = computed(() =>
  isMappableCoordinate(
    enterprise.address.latitude,
    enterprise.address.longitude,
  )
    ? [
        {
          key: enterprise.id,
          title: enterprise.title,
          detail: `${enterprise.address.locality}, ${enterprise.address.street}, ${enterprise.address.building}`,
          latitude: enterprise.address.latitude,
          longitude: enterprise.address.longitude,
          href: null,
        },
      ]
    : [],
)
const mapHref = computed(() =>
  mapMarkers.value.length
    ? `https://www.openstreetmap.org/?mlat=${enterprise.address.latitude}&mlon=${enterprise.address.longitude}#map=16/${enterprise.address.latitude}/${enterprise.address.longitude}`
    : null,
)

const propertyTypeLabels: Record<EnterprisePropertyType, string> = {
  communal: 'Комунальне підприємство',
  municipal: 'Муніципальне підприємство',
  private: 'Приватне підприємство',
  cooperative: 'Кооперативне підприємство',
}

useHead({
  title: `${enterprise.title} · Підприємства громади`,
  meta: [
    {
      name: 'description',
      content:
        enterprise.description ??
        `${enterprise.sector.title}, ${enterprise.address.locality}.`,
    },
  ],
})
</script>

<template>
  <main class="enterprise-detail">
    <NuxtLink class="enterprise-detail__back" to="/enterprises-registry">
      <Icon name="lucide:arrow-left" aria-hidden="true" />
      До каталогу підприємств
    </NuxtLink>

    <header class="dv-masthead enterprise-detail__hero">
      <img
        v-if="enterprise.mainImage?.object.imageUrl"
        class="enterprise-detail__hero-image"
        :src="enterprise.mainImage.object.imageUrl"
        :alt="enterprise.mainImage.caption ?? enterprise.title"
      />
      <span
        v-else
        class="enterprise-detail__mark"
        :style="{ '--sector-color': enterprise.sector.color ?? 'var(--dv-accent)' }"
        aria-hidden="true"
      >
        <Icon name="lucide:building-2" />
      </span>
      <div class="dv-masthead__copy">
        <p class="dv-masthead__eyebrow">{{ enterprise.sector.title }}</p>
        <h1 class="dv-masthead__title">{{ enterprise.title }}</h1>
        <div class="dv-tag-list enterprise-detail__tags">
          <span class="dv-masthead__lead">{{ enterprise.ownershipType.title }}</span>
          <span>{{ propertyTypeLabels[enterprise.propertyType] }}</span>
          <span v-if="enterprise.edrpou">
            ЄДРПОУ {{ enterprise.edrpou }}
          </span>
        </div>
      </div>
    </header>

    <div class="dv-layout enterprise-detail__layout">
      <aside>
        <section>
          <h2>Контакти</h2>
          <dl>
            <template v-if="enterprise.managerName">
              <dt>Керівництво</dt>
              <dd>{{ enterprise.managerName }}</dd>
            </template>
            <template v-if="enterprise.employeeCount !== null">
              <dt>Працівників</dt>
              <dd>{{ enterprise.employeeCount }}</dd>
            </template>
            <template v-if="enterprise.phones.length">
              <dt>Телефон</dt>
              <dd v-for="phone in enterprise.phones" :key="phone">
                <a :href="`tel:${phone}`">{{ phone }}</a>
              </dd>
            </template>
            <template v-if="enterprise.emails.length">
              <dt>Електронна пошта</dt>
              <dd v-for="email in enterprise.emails" :key="email">
                <a :href="`mailto:${email}`">{{ email }}</a>
              </dd>
            </template>
            <template v-if="enterprise.website">
              <dt>Вебсайт</dt>
              <dd>
                <a
                  :href="enterprise.website"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  Відкрити сайт
                  <Icon name="lucide:arrow-up-right" aria-hidden="true" />
                </a>
              </dd>
            </template>
          </dl>
        </section>

        <section>
          <h2>Адреса</h2>
          <address>
            {{ enterprise.address.locality }},<br />
            {{ enterprise.address.street }},
            {{ enterprise.address.building }}
            <template v-if="enterprise.address.postcode">
              <br />{{ enterprise.address.postcode }}
            </template>
          </address>
        </section>

        <section v-if="enterprise.schedule.length">
          <h2>Графік роботи</h2>
          <div
            v-for="entry in enterprise.schedule"
            :key="entry.id"
            class="enterprise-detail__schedule"
          >
            <strong>{{ entry.label }}</strong>
            <span>{{ entry.workingHours }}</span>
            <small v-if="entry.breakHours">
              Перерва {{ entry.breakHours }}
            </small>
          </div>
        </section>
      </aside>

      <article>
        <p v-if="enterprise.description" class="enterprise-detail__lead">
          {{ enterprise.description }}
        </p>

        <section v-if="services.length">
          <div class="enterprise-detail__section-heading">
            <span>01</span>
            <h2>Послуги</h2>
          </div>
          <div class="enterprise-detail__offerings">
            <article v-for="service in services" :key="service.id">
              <h3>{{ service.title }}</h3>
              <p v-if="service.description">{{ service.description }}</p>
            </article>
          </div>
        </section>

        <section v-if="products.length">
          <div class="enterprise-detail__section-heading">
            <span>02</span>
            <h2>Продукція</h2>
          </div>
          <div class="enterprise-detail__offerings">
            <article v-for="product in products" :key="product.id">
              <h3>{{ product.title }}</h3>
              <p v-if="product.description">{{ product.description }}</p>
            </article>
          </div>
        </section>

        <section v-if="enterprise.gallery.length">
          <div class="enterprise-detail__section-heading">
            <span>03</span>
            <h2>Галерея</h2>
          </div>
          <div class="dv-gallery enterprise-detail__gallery">
            <figure v-for="asset in enterprise.gallery" :key="asset.id">
              <img
                v-if="asset.object.imageUrl"
                :src="asset.object.imageUrl"
                :alt="asset.caption ?? enterprise.title"
                loading="lazy"
              />
              <figcaption v-if="asset.caption">{{ asset.caption }}</figcaption>
            </figure>
          </div>
        </section>

        <section v-if="enterprise.attachments.length">
          <div class="enterprise-detail__section-heading">
            <span>04</span>
            <h2>Файли</h2>
          </div>
          <div class="dv-file-list enterprise-detail__files">
            <a
              v-for="asset in enterprise.attachments"
              :key="asset.id"
              :href="asset.object.downloadUrl ?? undefined"
              rel="noopener noreferrer"
            >
              <span>{{ asset.caption ?? asset.object.originalName }}</span>
              <small>{{ asset.object.mediaType }}</small>
              <b aria-hidden="true"><Icon name="lucide:download" /></b>
            </a>
          </div>
        </section>

        <section v-if="enterprise.relatedDocuments.length">
          <div class="enterprise-detail__section-heading">
            <span>05</span>
            <h2>Пов’язані документи</h2>
          </div>
          <div class="dv-file-list enterprise-detail__documents">
            <NuxtLink
              v-for="document in enterprise.relatedDocuments"
              :key="document.id"
              :to="document.publicPath"
            >
              <span>{{ document.type.title }}</span>
              <h3>{{ document.title }}</h3>
              <p>
                {{ document.number ?? 'Без номера' }} ·
                {{ document.publicationDate }}
              </p>
            </NuxtLink>
          </div>
        </section>

        <section v-if="mapMarkers.length" class="enterprise-detail__location">
          <div class="enterprise-detail__section-heading">
            <span>06</span>
            <h2>Розташування</h2>
          </div>
          <ClientOnly>
            <DosvitMap
              :markers="mapMarkers"
              :active-key="enterprise.id"
              :label="`Розташування: ${enterprise.title}`"
              :min-height="380"
              :tile-url="mapTiles.urlTemplate"
              :provider-attribution="mapTiles.providerAttribution"
            />
            <template #fallback>
              <p>Готуємо мапу…</p>
            </template>
          </ClientOnly>
          <a
            v-if="mapHref"
            class="enterprise-detail__map-link"
            :href="mapHref"
            target="_blank"
            rel="noopener noreferrer"
          >
            Відкрити в OpenStreetMap
          </a>
        </section>
      </article>
    </div>
  </main>
</template>

<style scoped>
.enterprise-detail {
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-space-10) 0 var(--dv-space-20);
  color: var(--dv-text);
}

.enterprise-detail__back {
  color: var(--dv-link);
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.enterprise-detail__hero {
  display: grid;
  grid-template-columns: 140px minmax(0, 1fr);
  gap: var(--dv-space-8);
  align-items: center;
  margin: var(--dv-space-10) 0 var(--dv-space-12);
  padding-bottom: var(--dv-space-12);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.enterprise-detail__mark {
  display: grid;
  width: 136px;
  height: 136px;
  color: var(--sector-color);
  font-size: 2.4rem;
  font-weight: var(--dv-weight-bold);
  place-items: center;
  border: var(--dv-border-width) solid currentColor;
  border-radius: 50%;
}

.enterprise-detail__hero-image {
  width: 136px;
  height: 136px;
  object-fit: cover;
  border-radius: 50%;
}

.enterprise-detail__hero p {
  margin: 0 0 var(--dv-space-3);
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.enterprise-detail__hero h1 {
  max-width: 800px;
  margin: 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.enterprise-detail__tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
  margin-top: var(--dv-space-5);
}

.enterprise-detail__tags span {
  padding: var(--dv-space-2) var(--dv-space-2);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}



.enterprise-detail__layout aside {
  /* The 260px rail holds e-mail addresses, which have no break opportunity of
     their own and spilled 18px past the column. */
  min-width: 0;
  border-top: 4px solid var(--dv-accent);
}

.enterprise-detail__layout aside dd {
  min-width: 0;
  overflow-wrap: anywhere;
}

.enterprise-detail__layout aside section {
  padding: var(--dv-space-6) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.enterprise-detail__layout h2 {
  margin: 0 0 var(--dv-space-4);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.enterprise-detail__layout dl {
  margin: 0;
}

.enterprise-detail__layout dt {
  margin-top: var(--dv-space-4);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  text-transform: uppercase;
}

.enterprise-detail__layout dt:first-child {
  margin-top: 0;
}

.enterprise-detail__layout dd {
  margin: var(--dv-space-1) 0 0;
}

.enterprise-detail__layout a {
  color: var(--dv-link);
  text-decoration: none;
}

.enterprise-detail__layout address {
  font-style: normal;
  line-height: var(--dv-leading-normal);
}

.enterprise-detail__schedule {
  margin-top: var(--dv-space-4);
}

.enterprise-detail__schedule strong,
.enterprise-detail__schedule span,
.enterprise-detail__schedule small {
  display: block;
}

.enterprise-detail__schedule span {
  margin-top: var(--dv-space-1);
}

.enterprise-detail__schedule small {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
}

.enterprise-detail__lead {
  max-width: 760px;
  margin: 0 0 var(--dv-space-16);
  font-size: var(--dv-title-section);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-snug);
}

.enterprise-detail__layout > article > section {
  margin-top: var(--dv-space-16);
}

.enterprise-detail__section-heading {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  gap: var(--dv-space-4);
  align-items: center;
  margin-bottom: var(--dv-space-5);
}

.enterprise-detail__section-heading span {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.enterprise-detail__section-heading h2 {
  margin: 0;
  font-size: 1.65rem;
  letter-spacing: var(--dv-tracking-tight);
  text-transform: none;
}

.enterprise-detail__offerings {
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.enterprise-detail__gallery {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-3);
}

.enterprise-detail__gallery figure {
  margin: 0;
  background: var(--dv-surface-sunken);
}

.enterprise-detail__gallery img {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
}

.enterprise-detail__gallery figcaption {
  padding: var(--dv-space-3) var(--dv-space-3);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

/*
 * Real gaps rather than a 1px grid over a coloured background: with an odd
 * number of records the background showed through as an empty grey cell.
 */
.enterprise-detail__files,
.enterprise-detail__documents {
  display: grid;
  gap: var(--dv-space-3);
}

.enterprise-detail__files a {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 24px;
  gap: var(--dv-space-4);
  align-items: center;
  padding: var(--dv-space-4);
  color: inherit;
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
}

.enterprise-detail__files small {
  color: var(--dv-text-muted);
}

.enterprise-detail__files b {
  color: var(--dv-accent);
  font-size: var(--dv-text-xl);
}

.enterprise-detail__documents {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
}

.enterprise-detail__documents a {
  padding: var(--dv-space-5);
  color: inherit;
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
}

.enterprise-detail__documents span {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.enterprise-detail__documents h3 {
  margin: var(--dv-space-2) 0 var(--dv-space-4);
  font-size: var(--dv-text-md);
}

.enterprise-detail__documents p {
  margin: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.enterprise-detail__offerings article {
  display: grid;
  grid-template-columns: minmax(180px, 0.8fr) minmax(0, 1.4fr);
  gap: var(--dv-space-6);
  padding: var(--dv-space-5) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.enterprise-detail__offerings h3,
.enterprise-detail__offerings p,
.enterprise-detail__location p,
.enterprise-detail__location small {
  margin: 0;
}

.enterprise-detail__offerings h3 {
  font-size: var(--dv-text-md);
}

.enterprise-detail__offerings p,
.enterprise-detail__location small {
  color: var(--dv-text-muted);
  line-height: var(--dv-leading-normal);
}

.enterprise-detail__location {
  padding: var(--dv-space-6);
  background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}

.enterprise-detail__map-link {
  display: block;
  width: fit-content;
  margin-top: var(--dv-space-3);
  color: var(--dv-link);
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

@media (max-width: 740px) {
  .enterprise-detail__hero {
    grid-template-columns: 80px minmax(0, 1fr);
    gap: var(--dv-space-5);
  }

  .enterprise-detail__mark {
    width: 78px;
    height: 78px;
    font-size: 1.4rem;
  }

  .enterprise-detail__hero-image {
    width: 78px;
    height: 78px;
  }



  .enterprise-detail__layout aside {
    margin-bottom: var(--dv-space-12);
  }

  .enterprise-detail__offerings article {
    display: block;
  }

  .enterprise-detail__offerings p {
    margin-top: var(--dv-space-2);
  }

  .enterprise-detail__gallery,
  .enterprise-detail__documents {
    grid-template-columns: 1fr;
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
