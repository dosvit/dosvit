<script setup lang="ts">
import type {
  EconomicProfileSectionKey,
  EconomicProfileSectionSummary,
} from '@dosvit/contracts/economic-profile'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed } from 'vue'

import { economicProfileFeatureDefinition } from '../../../definition'
import {
  economicProfileNavigation,
  economicProfileSectionLabels,
} from '../../economic-profile-view'
import { useEconomicProfileClient } from '../../use-economic-profile-client'

const client = useEconomicProfileClient()
const contentSectionForms = {
  one: 'змістова секція',
  few: 'змістові секції',
  many: 'змістових секцій',
} as const
const warningForms = {
  one: 'застереження',
  few: 'застереження',
  many: 'застережень',
} as const
const { data, error, pending } = await useAsyncData(
  'economic-profile-admin-sections',
  () => client.admin.listSections({}),
)

const summaries = computed(
  () => new Map((data.value ?? []).map((section) => [section.key, section])),
)
const visibleCount = computed(
  () => data.value?.filter((section) => section.isVisible).length ?? 0,
)
const preservedCount = computed(
  () => data.value?.filter((section) => section.hasPreservedFields).length ?? 0,
)

function summaryFor(
  key: EconomicProfileSectionKey,
): EconomicProfileSectionSummary | undefined {
  return summaries.value.get(key)
}

function formatUpdatedAt(value: string | null): string {
  if (!value) {
    return 'Ще не збережено'
  }
  return new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(value))
}

function sectionCountLabel(count: number): string {
  return `${count} ${ukrainianPlural(count, contentSectionForms)}`
}

useHead({
  title: 'Економічний профіль · Керування',
})
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy profile-admin-list">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ economicProfileFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">Економічний профіль</h1>
        <span class="dv-page-header__lead">
          Дванадцять змістових секцій, одна публічна історія громади.
        </span>
      </div>
      <dl>
        <div>
          <dt>Опубліковано</dt>
          <dd>{{ visibleCount }}/12</dd>
        </div>
        <div>
          <dt>Архівні поля</dt>
          <dd>{{ preservedCount }}</dd>
        </div>
      </dl>
    </header>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      title="Список секцій не завантажено"
      description="Перевірте підключення та право economic-profile:read."
    />

    <p v-else-if="pending" class="dv-state" aria-live="polite">
      Завантажуємо структуру профілю…
    </p>

    <div v-else class="profile-admin-list__groups">
      <section
        v-for="(category, categoryIndex) in economicProfileNavigation"
        :key="category.key"
        :aria-labelledby="`profile-category-${category.key}`"
      >
        <header>
          <span>{{ String(categoryIndex + 1).padStart(2, '0') }}</span>
          <div>
            <h2 :id="`profile-category-${category.key}`">
              {{ category.label }}
            </h2>
            <p>{{ sectionCountLabel(category.sections.length) }}</p>
          </div>
        </header>

        <ul>
          <li v-for="sectionKey in category.sections" :key="sectionKey">
            <NuxtLink :to="`/economic-profile/${sectionKey}`">
              <div class="profile-admin-list__section-copy">
                <strong>{{ economicProfileSectionLabels[sectionKey] }}</strong>
              </div>

              <div class="profile-admin-list__badges">
                <UBadge
                  :color="
                    summaryFor(sectionKey)?.isVisible ? 'success' : 'neutral'
                  "
                  variant="subtle"
                >
                  {{
                    summaryFor(sectionKey)?.isVisible
                      ? 'Публічна'
                      : 'Прихована'
                  }}
                </UBadge>
                <UBadge
                  v-if="summaryFor(sectionKey)?.hasPreservedFields"
                  color="warning"
                  variant="subtle"
                >
                  Імпортні дані
                </UBadge>
                <UBadge
                  v-if="summaryFor(sectionKey)?.reviewWarnings.length"
                  color="error"
                  variant="subtle"
                >
                  {{ summaryFor(sectionKey)?.reviewWarnings.length }}
                  {{
                    ukrainianPlural(
                      summaryFor(sectionKey)?.reviewWarnings.length ?? 0,
                      warningForms,
                    )
                  }}
                </UBadge>
              </div>

              <div class="profile-admin-list__updated">
                <small>Остання зміна</small>
                <span>
                  {{ formatUpdatedAt(summaryFor(sectionKey)?.updatedAt ?? null) }}
                </span>
              </div>

              <span class="profile-admin-list__arrow" aria-hidden="true"><UIcon name="i-lucide-arrow-right" /></span>
            </NuxtLink>
          </li>
        </ul>
      </section>
    </div>
  </main>
</template>

<style scoped>





















.profile-admin-list__groups {
  display: grid;
  gap: var(--dv-space-5);
}

.profile-admin-list__groups > section {
  border: var(--dv-border-width) solid var(--dv-border);
  background: white;
}

.profile-admin-list__groups > section > header {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
  padding: var(--dv-space-4) var(--dv-space-5);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface-sunken);
}

.profile-admin-list__groups > section > header > span {
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.profile-admin-list__groups h2,
.profile-admin-list__groups p {
  margin: 0;
}

.profile-admin-list__groups h2 {
  font-size: var(--dv-text-lg);
}

.profile-admin-list__groups p {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.profile-admin-list__groups ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.profile-admin-list__groups li + li {
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.profile-admin-list__groups a {
  display: grid;
  grid-template-columns: minmax(210px, 1.4fr) minmax(190px, 1fr) 180px 28px;
  gap: var(--dv-space-4);
  align-items: center;
  padding: var(--dv-space-4) var(--dv-space-5);
  color: inherit;
  text-decoration: none;
}

.profile-admin-list__groups a:hover {
  background: var(--dv-warning-soft);
}

.profile-admin-list__groups a:focus-visible {
  position: relative;
  outline-offset: -3px;
}

.profile-admin-list__section-copy,
.profile-admin-list__updated {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}

.profile-admin-list__section-copy strong {
  font-size: var(--dv-text-sm);
}

.profile-admin-list__section-copy span,
.profile-admin-list__updated small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

.profile-admin-list__badges {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
}

.profile-admin-list__updated span {
  font-size: var(--dv-text-xs);
}

.profile-admin-list__arrow {
  color: var(--dv-accent);
  font-size: var(--dv-text-xl);
  text-align: right;
}

@media (max-width: 850px) {


  .profile-admin-list__groups a {
    grid-template-columns: minmax(180px, 1.2fr) minmax(160px, 1fr) 26px;
  }

  .profile-admin-list__updated {
    display: none;
  }
}

@media (max-width: 620px) {
  .profile-admin-list {
    width: min(100% - 24px, 1280px);
  }







  .profile-admin-list__groups a {
    grid-template-columns: minmax(0, 1fr) 24px;
  }

  .profile-admin-list__badges {
    grid-column: 1;
  }

  .profile-admin-list__arrow {
    grid-row: 1 / span 2;
    grid-column: 2;
  }
}
</style>
