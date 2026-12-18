<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'

import { useBudgetSimulatorClient } from '../../use-budget-simulator-client'

const client = useBudgetSimulatorClient()
const { data, error, pending, refresh } = await useAsyncData(
  'budget-simulator-public-page',
  () => client.public.page({}),
)

useHead({
  title: 'Симулятор бюджету · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Зовнішній симулятор бюджету громади, створений CASE Україна.',
    },
  ],
})
</script>

<template>
  <main class="simulator-public">
    <header class="dv-masthead simulator-public__hero">
      <div class="dv-masthead__copy">
        <p class="dv-masthead__eyebrow">Бюджет громади · інтерактивний інструмент</p>
        <h1 class="dv-masthead__title">Симулятор<br />бюджету</h1>
      </div>
      <span class="dv-masthead__lead" aria-hidden="true">₴</span>
    </header>

    <p v-if="pending" class="dv-state" aria-live="polite">
      Перевіряємо налаштування…
    </p>
    <section v-else-if="error" class="dv-empty" role="alert">
      <h2 class="dv-empty__title">Розділ не завантажено</h2>
      <p class="dv-empty__text">Перевірте з’єднання та спробуйте ще раз.</p>
      <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
    </section>
    <section
      v-else-if="data?.presentation.status === 'external-link-only'"
      class="simulator-public__content"
    >
      <div>
        <p class="simulator-public__eyebrow">Зовнішній сервіс CASE Україна</p>
        <h2>Досліджуйте бюджет у сервісі постачальника</h2>
        <p>
          Постачальник керує розрахунками й даними симулятора. DOSVIT не
          вбудовує його сторінку, доки безпечність і сумісність вбудовування не
          буде підтверджено повторно.
        </p>
        <a
          :href="data.presentation.externalUrl"
          target="_blank"
          rel="noopener noreferrer"
        >
          Відкрити симулятор у новій вкладці
          <span aria-hidden="true"><Icon name="lucide:arrow-up-right" /></span>
        </a>
      </div>
      <aside>
        <strong>Безпечний перехід</strong>
        <p>
          Посилання завжди веде лише на
          <code>{{ data.presentation.providerHost }}</code>. Інші домени не
          приймаються налаштуваннями громади.
        </p>
      </aside>
    </section>
    <section v-else-if="data" class="dv-empty">
      <h2 class="dv-empty__title">Симулятор ще не підключено</h2>
      <p class="dv-empty__text">Громада ще не вказала свій ідентифікатор у сервісі CASE Україна.</p>
    </section>
  </main>
</template>

<style scoped>
.simulator-public {
  --simulator-red: var(--dv-accent);
  --simulator-ink: var(--dv-text);
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-space-4) 0 var(--dv-space-20);
  color: var(--simulator-ink);
}
.simulator-public__hero {
  display: flex;
  justify-content: space-between;
  align-items: end;
  min-height: 23rem;
  padding: var(--dv-section-gap) 0 2.2rem;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}
.simulator-public__hero p,
.simulator-public__eyebrow {
  margin: 0 0 var(--dv-space-3);
  color: var(--simulator-red);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}
.simulator-public__hero h1 {
  margin: 0;
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
  letter-spacing: var(--dv-tracking-tight);
}
.simulator-public__hero > span {
  color: var(--simulator-red);
  font-size: var(--dv-title-page);
  font-weight: var(--dv-weight-bold);
  line-height: var(--dv-leading-tight);
}
.simulator-public__content {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(15rem, 0.65fr);
  gap: clamp(2rem, 7vw, 7rem);
  padding: var(--dv-section-gap) 0;
}
.simulator-public__content h2 {
  max-width: 13ch;
  margin: 0 0 var(--dv-space-6);
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
  letter-spacing: var(--dv-tracking-tight);
}
.simulator-public__content > div > p:not(.simulator-public__eyebrow) {
  max-width: 42rem;
  font-size: var(--dv-text-lg);
  line-height: var(--dv-leading-normal);
}
.simulator-public__content a {
  display: inline-flex;
  gap: var(--dv-space-4);
  align-items: center;
  margin-top: var(--dv-space-5);
  padding: var(--dv-space-4) var(--dv-space-5);
  color: var(--dv-text-inverse);
  background: var(--simulator-ink);
  text-decoration: none;
  font-weight: var(--dv-weight-bold);
}
.simulator-public__content aside {
  align-self: end;
  padding: var(--dv-space-6);
  border-top: 0.45rem solid var(--simulator-red);
  background: var(--dv-surface-sunken);
  line-height: var(--dv-leading-normal);
  border-radius: var(--dv-radius-md);
}
.simulator-public__content aside strong {
  font-size: var(--dv-text-xl);
}
.simulator-public__content code {
  overflow-wrap: anywhere;
}
@media (max-width: 46rem) {
  .simulator-public__hero {
    min-height: 18rem;
  }
  .simulator-public__hero > span {
    font-size: 5rem;
  }
  .simulator-public__content {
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
