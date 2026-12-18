<script setup lang="ts">
import { useAsyncData } from 'nuxt/app'

import { useLandingContributionClient } from '../../platform/use-landing-contribution-client'

defineProps<{ readonly sectionKey?: string }>()

const client = useLandingContributionClient()
const { data, error, pending } = await useAsyncData(
  'landing-participation-budget',
  () => client.participationBudgetPage({}),
)

const formatMoney = (value: string): string => {
  const [whole = '0', fraction = ''] = value.split('.')
  const grouped = BigInt(whole).toLocaleString('uk-UA')
  const exactFraction = fraction.replace(/0+$/u, '')
  return `${grouped}${exactFraction ? `,${exactFraction}` : ''} ₴`
}
</script>

<template>
  <div class="dv-section">
    <header class="dv-section-header">
      <div>
        <p class="dv-eyebrow">Ідеї мешканців</p>
        <h2 class="dv-section-header__title">Бюджет участі</h2>
      </div>
      <NuxtLink class="dv-section-header__action" to="/participation-budget">
        Докладніше
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </NuxtLink>
    </header>

    <p v-if="pending" class="dv-state" aria-live="polite">
      Завантажуємо огляд сесії…
    </p>
    <p v-else-if="error" class="dv-state is-error" role="alert">
      Бюджет участі тимчасово недоступний.
    </p>
    <section
      v-else-if="data?.presentation.status === 'cached-summary'"
      class="dv-inverse participation-summary"
    >
      <div class="participation-summary__figure">
        <span>Подано проєктів</span>
        <strong>{{ data.presentation.snapshot.projectsCount }}</strong>
      </div>
      <div class="participation-summary__figure">
        <span>Бюджет сесії</span>
        <strong>{{ formatMoney(data.presentation.snapshot.budget) }}</strong>
      </div>
      <a
        class="dv-btn is-primary is-large participation-summary__action"
        :href="data.presentation.links.projects"
        target="_blank"
        rel="noopener noreferrer"
      >
        Переглянути проєкти
        <Icon name="lucide:arrow-up-right" aria-hidden="true" />
      </a>
    </section>
    <section
      v-else-if="data?.presentation.status === 'external-link-only'"
      class="dv-card participation-provider"
    >
      <p>Проєкти та голосування працюють на платформі громади.</p>
      <a
        class="dv-action"
        :href="data.presentation.links.home"
        target="_blank"
        rel="noopener noreferrer"
      >
        Відкрити платформу
        <Icon name="lucide:arrow-up-right" aria-hidden="true" />
      </a>
    </section>
    <p v-else class="dv-state">Громада ще не підключила бюджет участі.</p>
  </div>
</template>

<style scoped>
/*
 * Session figures on an inverse panel. This is a provider projection rather
 * than municipality content, so it reads as one instrument block instead of
 * a row of cards that would imply locally editable records.
 */
.participation-summary {
  display: grid;
  align-items: stretch;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) auto;
  overflow: hidden;
}

.participation-summary__figure {
  display: grid;
  gap: var(--dv-space-2);
  align-content: center;
  padding: var(--dv-space-8) var(--dv-space-6);
}

.participation-summary__figure + .participation-summary__figure {
  border-left: var(--dv-border-width) solid color-mix(in oklab, var(--dv-text-inverse) 20%, transparent);
}

.participation-summary__figure span {
  color: var(--dv-text-inverse-muted);
  font-size: var(--dv-text-xs);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

.participation-summary__figure strong {
  font-size: var(--dv-title-page);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.participation-summary__action {
  border-radius: 0;
}

.participation-provider {
  display: flex;
  gap: var(--dv-space-6);
  align-items: center;
  justify-content: space-between;
  flex-direction: row;
  padding: var(--dv-space-6);
}

@media (max-width: 720px) {
  .participation-summary {
    grid-template-columns: minmax(0, 1fr);
  }

  .participation-summary__figure + .participation-summary__figure {
    border-top: var(--dv-border-width) solid color-mix(in oklab, var(--dv-text-inverse) 20%, transparent);
    border-left: 0;
  }

  .participation-provider {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
