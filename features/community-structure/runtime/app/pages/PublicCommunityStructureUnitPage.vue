<script setup lang="ts">
import { createError, useAsyncData, useHead, useRoute } from 'nuxt/app'

import { useCommunityStructureClient } from '../../use-community-structure-client'

const route = useRoute()
const slug =
  typeof route.params.unitSlug === 'string' ? route.params.unitSlug : ''
const client = useCommunityStructureClient()
const { data: unit, error } = await useAsyncData(
  `community-structure-public-unit:${slug}`,
  () => client.get({ slug }),
)

if (!unit.value) {
  throw createError({
    statusCode: 404,
    message: 'Запис структури не знайдено',
    cause: error.value,
  })
}

const structureUnit = unit.value

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('uk-UA', { dateStyle: 'long' }).format(
    new Date(`${value}T00:00:00Z`),
  )
}

function formatTermPeriod(
  startsOn: string | null,
  endsOn: string | null,
): string {
  if (!startsOn && !endsOn) {
    return 'Дати не вказано'
  }
  return `${startsOn ? formatDate(startsOn) : 'початок не вказано'} — ${
    endsOn ? formatDate(endsOn) : 'дотепер'
  }`
}

useHead({
  title: `${structureUnit.label} · Структура громади`,
  meta: [
    {
      name: 'description',
      content:
        structureUnit.position ??
        (structureUnit.kind === 'department'
          ? structureUnit.description
          : null) ??
        'Відомості про структурну одиницю громади.',
    },
  ],
})
</script>

<template>
  <main class="dv-page dv-stack">
    <nav class="dv-breadcrumbs" aria-label="Навігація">
      <NuxtLink to="/cc-structure">
        <Icon name="lucide:arrow-left" aria-hidden="true" />
        Повернутися до структури
      </NuxtLink>
    </nav>

    <header class="dv-page-header unit-page__heading">
      <div class="unit-page__identity">
        <img
          v-if="structureUnit.photo?.imageUrl"
          class="unit-page__photo"
          :src="structureUnit.photo.imageUrl"
          :alt="structureUnit.label"
        />
        <span v-else class="unit-page__mark" aria-hidden="true">
          <Icon
            :name="
              structureUnit.kind === 'person'
                ? 'lucide:user-round'
                : 'lucide:building-2'
            "
          />
        </span>
        <div class="dv-page-header__text">
          <p class="dv-page-header__eyebrow">
            {{
              structureUnit.kind === 'person'
                ? 'Посадова особа'
                : 'Структурний підрозділ'
            }}
          </p>
          <h1 class="dv-page-header__title">{{ structureUnit.label }}</h1>
          <p v-if="structureUnit.position" class="dv-page-header__lead">
            {{ structureUnit.position }}
          </p>
        </div>
      </div>
    </header>

    <p
      v-if="
        structureUnit.kind === 'person' &&
        structureUnit.officeStatus === 'former'
      "
      class="dv-notice is-warning unit-page__departure"
    >
      Повноваження завершено
      <template v-if="structureUnit.departedOn">
        · {{ formatDate(structureUnit.departedOn) }}
      </template>
    </p>

    <div class="dv-layout unit-page__layout">
      <aside class="dv-rail">
        <dl class="dv-definition">
          <template v-if="structureUnit.parent">
            <dt>Підпорядкування</dt>
            <dd>
              <NuxtLink :to="`/cc-structure/unit/${structureUnit.parent.slug}`">
                {{ structureUnit.parent.label }}
              </NuxtLink>
            </dd>
          </template>
          <template v-if="structureUnit.address">
            <dt>Адреса</dt>
            <dd>{{ structureUnit.address }}</dd>
          </template>
          <template v-if="structureUnit.phones.length">
            <dt>Телефони</dt>
            <dd v-for="phone in structureUnit.phones" :key="phone">
              <a :href="`tel:${phone}`">{{ phone }}</a>
            </dd>
          </template>
          <template v-if="structureUnit.emails.length">
            <dt>Електронна пошта</dt>
            <dd v-for="email in structureUnit.emails" :key="email">
              <a :href="`mailto:${email}`">{{ email }}</a>
            </dd>
          </template>
          <template v-if="structureUnit.websites.length">
            <dt>Вебсайти</dt>
            <dd v-for="website in structureUnit.websites" :key="website">
              <a :href="website" rel="noopener noreferrer">{{ website }}</a>
            </dd>
          </template>
          <template v-if="structureUnit.schedule.length">
            <dt>Графік</dt>
            <dd v-for="entry in structureUnit.schedule" :key="entry.label">
              <b>{{ entry.label }}</b> · {{ entry.hours }}
            </dd>
          </template>
        </dl>
      </aside>

      <article class="dv-stack is-cozy">
        <template v-if="structureUnit.kind === 'department'">
          <p v-if="structureUnit.description" class="dv-prose">
            {{ structureUnit.description }}
          </p>
          <section v-if="structureUnit.manager">
            <h2 class="dv-section-header__title unit-page__legend">Керівник</h2>
            <NuxtLink
              class="dv-card dv-card-link unit-page__reference"
              :to="`/cc-structure/unit/${structureUnit.manager.slug}`"
            >
              <span class="dv-card__body is-compact">
                <strong class="dv-card__title">
                  {{ structureUnit.manager.label }}
                </strong>
                <span
                  v-if="structureUnit.manager.position"
                  class="dv-card__text"
                >
                  {{ structureUnit.manager.position }}
                </span>
              </span>
            </NuxtLink>
          </section>
          <section v-if="structureUnit.children.length">
            <h2 class="dv-section-header__title unit-page__legend">
              {{ structureUnit.staffLabel ?? 'Підпорядковані' }}
            </h2>
            <div class="dv-grid">
              <NuxtLink
                v-for="child in structureUnit.children"
                :key="child.id"
                class="dv-card dv-card-link"
                :to="`/cc-structure/unit/${child.slug}`"
              >
                <span class="dv-card__body is-compact">
                  <strong class="dv-card__title">{{ child.label }}</strong>
                  <span v-if="child.position" class="dv-card__text">
                    {{ child.position }}
                  </span>
                </span>
              </NuxtLink>
            </div>
          </section>
          <section v-if="structureUnit.edrpou">
            <h2 class="dv-section-header__title unit-page__legend">
              Реквізити
            </h2>
            <p class="dv-prose">ЄДРПОУ: {{ structureUnit.edrpou }}</p>
          </section>
        </template>

        <template v-else>
          <section v-if="structureUnit.birthDate">
            <h2 class="dv-section-header__title unit-page__legend">
              Дата народження
            </h2>
            <p class="dv-prose">{{ formatDate(structureUnit.birthDate) }}</p>
          </section>
          <section v-if="structureUnit.education">
            <h2 class="dv-section-header__title unit-page__legend">Освіта</h2>
            <p class="dv-prose">{{ structureUnit.education }}</p>
          </section>
          <section v-if="structureUnit.activities.length">
            <h2 class="dv-section-header__title unit-page__legend">
              Діяльність
            </h2>
            <div class="dv-stack is-tight">
              <div
                v-for="activity in structureUnit.activities"
                :key="activity.title"
              >
                <h3 class="dv-card__title">{{ activity.title }}</h3>
                <p class="dv-card__text">{{ activity.description }}</p>
              </div>
            </div>
          </section>
          <section v-if="structureUnit.authorities.length">
            <h2 class="dv-section-header__title unit-page__legend">
              Повноваження
            </h2>
            <ul class="dv-prose">
              <li
                v-for="authority in structureUnit.authorities"
                :key="authority"
              >
                {{ authority }}
              </li>
            </ul>
          </section>
          <section v-if="structureUnit.electedTerms.length">
            <h2 class="dv-section-header__title unit-page__legend">
              Виборні каденції
            </h2>
            <div class="dv-grid">
              <article
                v-for="term in structureUnit.electedTerms"
                :key="term.id"
                class="dv-card"
              >
                <div class="dv-card__body is-compact">
                  <span
                    class="dv-chip"
                    :class="term.isCurrent ? 'is-success' : ''"
                  >
                    {{ term.isCurrent ? 'Чинна' : 'Завершена' }}
                  </span>
                  <h3 class="dv-card__title">{{ term.title }}</h3>
                  <p class="dv-card__text">
                    {{ formatTermPeriod(term.startsOn, term.endsOn) }}
                  </p>
                  <p v-if="term.convocation" class="dv-card__text">
                    {{ term.convocation }}
                  </p>
                  <p v-if="term.districtNumber !== null" class="dv-card__text">
                    Округ № {{ term.districtNumber }}
                  </p>
                  <p v-if="term.party" class="dv-card__text">
                    Партія: {{ term.party.title }}
                  </p>
                  <p v-if="term.commission" class="dv-card__text">
                    Комісія: {{ term.commission.title }}
                  </p>
                  <ul
                    v-if="term.districtAddresses.length"
                    class="unit-page__addresses"
                  >
                    <li
                      v-for="address in term.districtAddresses"
                      :key="address"
                    >
                      {{ address }}
                    </li>
                  </ul>
                </div>
              </article>
            </div>
          </section>
        </template>
      </article>
    </div>

    <section
      v-if="
        structureUnit.files.length ||
        structureUnit.reports.length ||
        structureUnit.relatedDocuments.length
      "
      class="unit-page__materials"
    >
      <header class="dv-section-header">
        <div>
          <p class="dv-eyebrow">Матеріали</p>
          <h2 class="dv-section-header__title">Файли, звіти та документи</h2>
        </div>
      </header>
      <div class="unit-page__material-groups">
        <section v-if="structureUnit.files.length">
          <h3 class="dv-rail__legend unit-page__legend">Файли</h3>
          <ul class="dv-list">
            <li v-for="file in structureUnit.files" :key="file.id">
              <a
                class="dv-list__row"
                :href="file.object.downloadUrl ?? undefined"
                :aria-disabled="file.object.downloadUrl ? undefined : true"
              >
                <span class="unit-page__file">
                  <strong>{{ file.title ?? file.object.originalName }}</strong>
                  <small class="dv-card__meta">
                    {{ file.object.originalName }}
                  </small>
                </span>
                <Icon name="lucide:download" aria-hidden="true" />
              </a>
            </li>
          </ul>
        </section>
        <section v-if="structureUnit.reports.length">
          <h3 class="dv-rail__legend unit-page__legend">Звіти</h3>
          <ul class="dv-list">
            <li v-for="report in structureUnit.reports" :key="report.id">
              <a
                class="dv-list__row"
                :href="report.object.downloadUrl ?? undefined"
                :aria-disabled="report.object.downloadUrl ? undefined : true"
              >
                <span class="unit-page__file">
                  <strong>
                    {{ report.title ?? report.object.originalName }}
                  </strong>
                  <small class="dv-card__meta">
                    {{ report.object.originalName }}
                  </small>
                </span>
                <Icon name="lucide:download" aria-hidden="true" />
              </a>
            </li>
          </ul>
        </section>
        <section v-if="structureUnit.relatedDocuments.length">
          <h3 class="dv-rail__legend unit-page__legend">Пов’язані документи</h3>
          <ul class="dv-list">
            <li
              v-for="document in structureUnit.relatedDocuments"
              :key="document.id"
            >
              <NuxtLink class="dv-list__row" :to="document.publicPath">
                <span class="unit-page__file">
                  <small class="dv-card__meta">
                    {{ document.number ?? 'Без номера' }}
                  </small>
                  <strong>{{ document.title }}</strong>
                </span>
                <Icon name="lucide:arrow-up-right" aria-hidden="true" />
              </NuxtLink>
            </li>
          </ul>
        </section>
      </div>
    </section>
  </main>
</template>

<style scoped>
.unit-page__heading {
  align-items: center;
}

.unit-page__identity {
  display: flex;
  gap: var(--dv-space-5);
  align-items: center;
  min-width: 0;
}

.unit-page__photo,
.unit-page__mark {
  display: grid;
  width: 5rem;
  height: 5rem;
  flex: 0 0 auto;
  place-items: center;
  object-fit: cover;
  color: var(--dv-accent);
  background: var(--dv-accent-soft);
  border-radius: var(--dv-radius-pill);
  font-size: var(--dv-text-2xl);
}

.unit-page__departure {
  margin-bottom: var(--dv-space-6);
}

/* Contact rail beside the biography: a reader looking for a phone number
   must not have to scroll past a career history to find it. */
.unit-page__layout {
  display: grid;
  gap: var(--dv-space-8);
  align-items: start;
  grid-template-columns: minmax(240px, 300px) minmax(0, 1fr);
}

.unit-page__legend {
  margin-bottom: var(--dv-space-4);
}

.unit-page__reference {
  max-width: 28rem;
}

.unit-page__addresses {
  padding-left: var(--dv-space-5);
  margin: 0;
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-sm);
}

.unit-page__materials {
  padding-top: var(--dv-space-8);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.unit-page__material-groups {
  display: grid;
  gap: var(--dv-space-6);
}

.unit-page__file {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}

@media (max-width: 860px) {

}
</style>
