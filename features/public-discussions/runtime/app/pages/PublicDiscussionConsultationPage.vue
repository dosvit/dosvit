<script setup lang="ts">
import { useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed } from 'vue'
import {
  discussionReferenceLabel,
  formatDiscussionDate,
} from '../../public-discussions-view'
import { usePublicDiscussionsClient } from '../../use-public-discussions-client'
import PublicDiscussionActCard from '../components/PublicDiscussionActCard.vue'
import PublicDiscussionRichText from '../components/PublicDiscussionRichText.vue'
import PublicDiscussionsNav from '../components/PublicDiscussionsNav.vue'

const route = useRoute()
const client = usePublicDiscussionsClient()
const id = String(route.params.id)
const {
  data: consultation,
  error,
  pending,
} = await useAsyncData(`public-discussion-consultation-${id}`, () =>
  client.consultations.get({ id }),
)

const mapUrl = computed(() => {
  const address = consultation.value?.address
  if (address?.latitude === null || address?.longitude === null || !address)
    return null
  const latitudeDelta = 0.025
  const longitudeDelta = 0.04
  const bbox = [
    address.longitude - longitudeDelta,
    address.latitude - latitudeDelta,
    address.longitude + longitudeDelta,
    address.latitude + latitudeDelta,
  ].join(',')
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&marker=${address.latitude},${address.longitude}`
})

const initiatorPath = computed(() => {
  const initiator = consultation.value?.initiator
  if (!initiator) return null
  return initiator.kind === 'community-structure-unit'
    ? initiator.publicPath
    : initiator.enterprise.publicPath
})

useHead(() => ({
  title: consultation.value
    ? `${consultation.value.title} · Відкриті зустрічі`
    : 'Відкрита зустріч · DOSVIT',
}))
</script>

<template>
  <main class="dv-page dv-stack consultation-detail">
    <PublicDiscussionsNav />
    <p v-if="pending" class="dv-state">Завантажуємо зустріч…</p>
    <section v-else-if="error || !consultation" class="dv-state" role="alert">
      <h1>Зустріч не знайдено</h1>
      <NuxtLink to="/public-discussions/consultations">До переліку зустрічей</NuxtLink>
    </section>

    <template v-else>
      <header class="dv-masthead dv-inverse consultation-detail__hero">
        <div class="dv-masthead__copy consultation-detail__date">
          <strong>{{ new Date(consultation.startsAt).toLocaleDateString('uk-UA', { day: '2-digit' }) }}</strong>
          <span>{{ new Date(consultation.startsAt).toLocaleDateString('uk-UA', { month: 'long' }) }}</span>
          <small>{{ new Date(consultation.startsAt).toLocaleDateString('uk-UA', { year: 'numeric' }) }}</small>
        </div>
        <div>
          <p class="dv-masthead__eyebrow">{{ consultation.timing === 'upcoming' ? 'Майбутня відкрита зустріч' : 'Зустріч відбулася' }}</p>
          <h1 class="dv-masthead__title">{{ consultation.title }}</h1>
          <span class="dv-masthead__lead">{{ formatDiscussionDate(consultation.startsAt) }}</span>
        </div>
      </header>

      <div class="dv-layout consultation-detail__layout">
        <article>
          <PublicDiscussionRichText :html="consultation.descriptionHtml" />

          <section class="consultation-detail__place">
            <div>
              <p>Місце проведення</p>
              <h2>{{ consultation.address.displayLabel }}</h2>
              <span v-if="consultation.addressNote">{{ consultation.addressNote }}</span>
              <dl>
                <div><dt>Населений пункт</dt><dd>{{ consultation.address.locality }}</dd></div>
                <div><dt>Адреса</dt><dd>{{ consultation.address.street }}, {{ consultation.address.building }}<template v-if="consultation.address.apartment">, {{ consultation.address.apartment }}</template></dd></div>
              </dl>
            </div>
            <iframe
              v-if="mapUrl"
              :src="mapUrl"
              title="Місце проведення зустрічі на OpenStreetMap"
              loading="lazy"
            />
          </section>
        </article>

        <aside>
          <section>
            <h2>Підготуйтеся до зустрічі</h2>
            <ol>
              <li>Перегляньте пов’язані матеріали нижче.</li>
              <li>Сформулюйте конкретне запитання або пропозицію.</li>
              <li>Приходьте за 10 хвилин до початку.</li>
            </ol>
          </section>
          <section v-if="consultation.initiator && initiatorPath">
            <span>Ініціатор</span>
            <NuxtLink class="dv-action" :to="initiatorPath">
              {{ discussionReferenceLabel(consultation.initiator) }}
              <Icon name="lucide:arrow-right" aria-hidden="true" />
            </NuxtLink>
          </section>
        </aside>
      </div>

      <section class="consultation-detail__acts">
        <header>
          <p>Порядок денний</p>
          <h2>Матеріали зустрічі</h2>
        </header>
        <div v-if="consultation.acts.length">
          <PublicDiscussionActCard
            v-for="act in consultation.acts"
            :key="act.id"
            :act="act"
          />
        </div>
        <p v-else class="dv-state">
          До цієї зустрічі ще не додано матеріалів.
        </p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.consultation-detail {
  --ink: var(--dv-text);
  color: var(--dv-text);
}

.consultation-detail__hero {
  display: grid;
  grid-template-columns: minmax(10rem, 0.3fr) minmax(0, 1fr);
  gap: clamp(2rem, 6vw, 5rem);
  align-items: center;
  padding: var(--dv-section-gap);
  border-radius: 1.5rem;
}

.consultation-detail__date {
  display: grid;
  justify-items: center;
  padding: var(--dv-space-6);
  border: var(--dv-border-width) solid color-mix(in oklab, var(--dv-text-inverse) 30%, transparent);
  border-radius: 1.2rem;
}

.consultation-detail__date strong {
  /* The inverse hero remaps --dv-link to the step that reads on it. */
  color: var(--dv-link);
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
}

.consultation-detail__date span {
  font-size: var(--dv-text-xl);
  font-weight: var(--dv-weight-bold);
}

.consultation-detail__place p,
.consultation-detail__acts header p {
  margin: 0;
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.consultation-detail__place p {
  color: var(--dv-text);
}

.consultation-detail h1 {
  margin: var(--dv-space-3) 0 var(--dv-space-5);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}



.consultation-detail__layout > article {
  display: grid;
  gap: var(--dv-space-12);
  font-size: var(--dv-text-md);
}

.consultation-detail__place {
  display: grid;
  grid-template-columns: 1fr 1fr;
  overflow: hidden;
  border-radius: 1.2rem;
  background: var(--dv-warning-soft);
}

.consultation-detail__place > div {
  padding: var(--dv-section-gap);
}

.consultation-detail__place h2,
.consultation-detail__acts h2 {
  margin: var(--dv-space-2) 0 var(--dv-space-4);
  color: var(--ink);
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
}

.consultation-detail__place iframe {
  width: 100%;
  min-height: 23rem;
  border: 0;
}

.consultation-detail__place dl {
  display: grid;
  gap: var(--dv-space-3);
  margin-top: var(--dv-space-6);
}

.consultation-detail__place dl div {
  display: grid;
  gap: var(--dv-space-1);
}

.consultation-detail__place dt {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-2xs);
  text-transform: uppercase;
}

.consultation-detail__place dd {
  margin: 0;
}

.consultation-detail__layout > aside {
  display: grid;
  gap: var(--dv-space-4);
}

.consultation-detail__layout > aside section {
  padding: var(--dv-space-6);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 1rem;
}

.consultation-detail__layout > aside h2 {
  margin-top: 0;
  color: var(--ink);
}

.consultation-detail__layout > aside li {
  margin-bottom: var(--dv-space-3);
  line-height: var(--dv-leading-normal);
}

.consultation-detail__layout > aside span {
  display: block;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  text-transform: uppercase;
}

.consultation-detail__layout > aside a {
  display: block;
  margin-top: var(--dv-space-2);
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.consultation-detail__acts {
  display: grid;
  gap: var(--dv-space-8);
  padding-top: var(--dv-space-12);
  border-top: 4px solid var(--ink);
}

.consultation-detail__acts > div {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

@media (max-width: 60rem) {
  .consultation-detail__layout,
  .consultation-detail__place {
    grid-template-columns: 1fr;
  }

  .consultation-detail__acts > div {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 40rem) {
  .consultation-detail__hero,
  .consultation-detail__acts > div {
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

/* Eyebrow on the inverse hero, which remaps --dv-link for its surface. */
.consultation-detail__hero > div:last-child > p {
  margin: 0;
  color: var(--dv-link);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}
</style>