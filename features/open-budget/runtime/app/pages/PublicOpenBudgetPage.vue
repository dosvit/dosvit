<script setup lang="ts">
import { openDownloadInNewTab } from '@dosvit/ui/lib/open-download'
import type { OpenBudgetPageInput } from '@dosvit/contracts/open-budget'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, ref } from 'vue'

import {
  formatOpenBudgetMoney,
  formatOpenBudgetPeriod,
  sumOpenBudgetClassifier,
} from '../../open-budget-view'
import { useOpenBudgetClient } from '../../use-open-budget-client'

const client = useOpenBudgetClient()
const from = ref('')
const to = ref('')
const downloadingAttachmentId = ref<string | null>(null)
const attachmentError = ref('')

/* A listbox item cannot carry an empty value, so the open ends of the range
   travel as sentinels and are unwrapped again for the request. */
const fromChoice = computed({
  get: () => from.value || 'first',
  set: (next: string) => {
    from.value = next === 'first' ? '' : next
  },
})
const toChoice = computed({
  get: () => to.value || 'last',
  set: (next: string) => {
    to.value = next === 'last' ? '' : next
  },
})

const parsePeriod = (value: string) => {
  const match = /^(\d{4})-Q([1-4])$/u.exec(value)
  return match
    ? { year: Number(match[1]), quarter: Number(match[2]) }
    : undefined
}

const input = (): OpenBudgetPageInput => {
  const fromPeriod = parsePeriod(from.value)
  const toPeriod = parsePeriod(to.value)
  return {
    ...(fromPeriod ? { from: fromPeriod } : {}),
    ...(toPeriod ? { to: toPeriod } : {}),
  }
}

const { data, error, pending, refresh } = await useAsyncData(
  'open-budget-public-page',
  () => client.public.page(input()),
)

const applyRange = (): Promise<void> => refresh()

const downloadAttachment = async (objectId: string): Promise<void> => {
  downloadingAttachmentId.value = objectId
  attachmentError.value = ''
  try {
    await openDownloadInNewTab(async () => {
      const download = await client.public.downloadAttachment({ objectId })
      return download.url
    })
  } catch {
    attachmentError.value =
      'Файл зараз недоступний. Спробуйте завантажити його пізніше.'
  } finally {
    downloadingAttachmentId.value = null
  }
}

useHead({ title: 'Відкритий бюджет · DOSVIT' })
</script>

<template>
  <main class="dv-page open-budget">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Прозорі фінанси</p>
        <h1 class="dv-page-header__title">{{ data?.settings.titleText ?? 'Відкритий бюджет' }}</h1>
        <p class="dv-page-header__lead">Планові та фактичні показники бюджету громади.</p>
      </div>
    </header>

    <p v-if="pending" class="state" aria-live="polite">Завантажуємо бюджет…</p>
    <section v-else-if="error" class="state" role="alert">
      <h2>Бюджет не завантажено</h2>
      <button type="button" @click="refresh()">Повторити</button>
    </section>

    <template v-else-if="data?.settings.mode === 'official'">
      <section v-if="data.officialProjection" class="official">
        <header>
          <div>
            <p>Офіційне джерело</p>
            <h2>{{ data.officialProjection.title }}</h2>
          </div>
          <span>{{ data.officialProjection.periodLabel }}</span>
        </header>
        <div class="metrics">
          <article><span>Доходи · план</span><strong>{{ formatOpenBudgetMoney(data.officialProjection.incomePlan, data.officialProjection.currency) }}</strong></article>
          <article><span>Доходи · факт</span><strong>{{ formatOpenBudgetMoney(data.officialProjection.incomeFact, data.officialProjection.currency) }}</strong></article>
          <article><span>Видатки · план</span><strong>{{ formatOpenBudgetMoney(data.officialProjection.expenditurePlan, data.officialProjection.currency) }}</strong></article>
          <article><span>Видатки · факт</span><strong>{{ formatOpenBudgetMoney(data.officialProjection.expenditureFact, data.officialProjection.currency) }}</strong></article>
        </div>
        <a
          :href="data.officialProjection.externalUrl"
          target="_blank"
          rel="noopener noreferrer"
        >
          Переглянути повний бюджет на офіційному порталі
          <Icon name="lucide:external-link" aria-hidden="true" />
        </a>
      </section>
      <section v-else class="state">
        <h2>Офіційні показники ще не синхронізовано</h2>
        <p>Повний бюджет доступний на державному порталі.</p>
        <a
          href="https://openbudget.gov.ua/local-budget"
          target="_blank"
          rel="noopener noreferrer"
        >
          Відкрити Open Budget
          <Icon name="lucide:external-link" aria-hidden="true" />
        </a>
      </section>
    </template>

    <template v-else-if="data">
      <form v-if="data.availablePeriods.length" class="dv-filter-bar" @submit.prevent="applyRange">
        <div class="dv-field">
          <span class="dv-label">Від періоду</span>
          <Select v-model="fromChoice">
            <SelectTrigger class="w-full" aria-label="Від періоду">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="first">Перший доступний</SelectItem>
              <SelectItem v-for="period in data.availablePeriods" :key="`from-${period.id}`" :value="`${period.year}-Q${period.quarter}`">{{ formatOpenBudgetPeriod(period) }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="dv-field">
          <span class="dv-label">До періоду</span>
          <Select v-model="toChoice">
            <SelectTrigger class="w-full" aria-label="До періоду">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="last">Останній доступний</SelectItem>
              <SelectItem v-for="period in data.availablePeriods" :key="`to-${period.id}`" :value="`${period.year}-Q${period.quarter}`">{{ formatOpenBudgetPeriod(period) }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="dv-filter-bar__actions">
          <button class="dv-btn is-primary" type="submit">Застосувати</button>
        </div>
      </form>

      <section v-if="data.classifiers.length" class="classifiers">
        <article v-for="classifier in data.classifiers" :key="classifier.id" class="dv-card classifier">
          <header>
            <div><p class="dv-eyebrow">{{ classifier.type === 'income' ? 'Доходи' : 'Видатки' }}</p><h2>{{ classifier.name }}</h2></div>
            <dl>
              <div><dt>План</dt><dd>{{ formatOpenBudgetMoney(sumOpenBudgetClassifier(classifier, 'plan')) }}</dd></div>
              <div><dt>Факт</dt><dd>{{ formatOpenBudgetMoney(sumOpenBudgetClassifier(classifier, 'fact')) }}</dd></div>
            </dl>
          </header>
          <div class="table-wrap" tabindex="0" role="region" aria-label="Показники класифікатора">
            <table>
              <thead><tr><th>Код і стаття</th><th>Період</th><th>План</th><th>Факт</th></tr></thead>
              <tbody>
                <template v-for="entry in classifier.entries" :key="entry.id">
                  <tr v-for="(point, pointIndex) in entry.values" :key="`${entry.id}-${point.period.year}-${point.period.quarter}`">
                    <td><span v-if="entry.code">{{ entry.code }}</span><strong v-if="pointIndex === 0">{{ entry.name }}</strong></td>
                    <td>{{ formatOpenBudgetPeriod(point.period) }}</td>
                    <td>{{ formatOpenBudgetMoney(point.plan) }}</td>
                    <td>{{ formatOpenBudgetMoney(point.fact) }}</td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>
        </article>
      </section>
      <section v-else class="state"><h2>Показників за цей період немає</h2></section>
    </template>

    <section v-if="data?.attachments.length" class="attachments">
      <header class="dv-section-header">
        <div>
          <p class="dv-eyebrow">Матеріали</p>
          <h2 class="dv-section-header__title">Файли бюджету</h2>
        </div>
      </header>
      <ul>
        <li v-for="attachment in data.attachments" :key="attachment.objectId" class="dv-card">
          <div>
            <strong>{{ attachment.originalName }}</strong>
            <small>{{ attachment.mediaType }} · {{ Math.max(1, Math.round(attachment.sizeBytes / 1024)) }} КБ</small>
          </div>
          <button class="dv-btn" type="button" :disabled="downloadingAttachmentId !== null" @click="downloadAttachment(attachment.objectId)">
            <Icon name="lucide:download" aria-hidden="true" />
            {{ downloadingAttachmentId === attachment.objectId ? 'Завантажуємо…' : 'Завантажити' }}
          </button>
        </li>
      </ul>
      <p v-if="attachmentError" class="attachment-error" role="alert">{{ attachmentError }}</p>
    </section>
  </main>
</template>

<style scoped>
.open-budget { color: var(--dv-text); }
.classifiers, .attachments { margin-bottom: var(--dv-space-8); }
.official header p { margin: 0; color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
/* Bare element selectors are avoided here: Vue applies this component's
   scope id to the root element of every child component, so a `.range button`
   rule also repaints the kit select trigger. */
.state button { min-height: 2.7rem; padding: var(--dv-space-2) var(--dv-space-3); border: 0; color: var(--dv-text-inverse); background: var(--dv-surface-inverse); font: inherit; font-weight: var(--dv-weight-bold); cursor: pointer; }
.official { padding: clamp(1rem, 3vw, 2rem); border: var(--dv-border-width) solid var(--dv-border); }
.classifier { padding: clamp(1rem, 3vw, 2rem); }
.attachments { display: grid; gap: var(--dv-space-4); }
.attachments ul { display: grid; gap: var(--dv-space-3); margin: 0; padding: 0; list-style: none; }
.attachments li { flex-direction: row; justify-content: space-between; gap: var(--dv-space-4); align-items: center; padding: var(--dv-space-4) var(--dv-space-5); }
.attachments li div { display: grid; gap: var(--dv-space-1); min-width: 0; }
.attachments li strong { overflow-wrap: anywhere; }
.attachments small { color: var(--dv-text-muted); font-size: var(--dv-text-xs); }
.attachment-error { margin: 0; color: var(--dv-danger); font-weight: var(--dv-weight-bold); }
.official > header, .classifier > header { display: flex; justify-content: space-between; gap: var(--dv-space-4); align-items: start; }
.official h2, .classifier h2 { margin: var(--dv-space-1) 0 0; font-size: var(--dv-title-section); letter-spacing: var(--dv-tracking-tight); }
.metrics { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--dv-space-3); margin: var(--dv-space-6) 0; }
.metrics article { display: grid; gap: var(--dv-space-2); min-height: 8rem; padding: var(--dv-space-4); background: var(--dv-surface-sunken); border-radius: var(--dv-radius-md); }
.metrics span, .classifier dt { color: var(--dv-text-muted); font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); }
.metrics strong { align-self: end; font-size: var(--dv-title-section); overflow-wrap: anywhere; }
.official a, .state a { color: var(--dv-text); font-weight: var(--dv-weight-bold); }
.classifiers { display: grid; gap: var(--dv-space-4); }
.classifier dl { display: flex; gap: var(--dv-space-6); margin: 0; text-align: right; }
.classifier dd { margin: var(--dv-space-1) 0 0; font-weight: var(--dv-weight-bold); }
.table-wrap { overflow-x: auto; margin-top: var(--dv-space-5); }
table { width: 100%; border-collapse: collapse; }
th, td { padding: var(--dv-space-3); border-bottom: var(--dv-border-width) solid var(--dv-border); text-align: right; vertical-align: top; white-space: nowrap; }
th:first-child, td:first-child { width: 100%; text-align: left; white-space: normal; }
td:first-child span { display: block; color: var(--dv-text-muted); font-size: var(--dv-text-xs); }
td:first-child strong { display: block; margin-top: var(--dv-space-1); }
.state { padding: var(--dv-space-16) var(--dv-space-8); border: 1px dashed var(--dv-border-strong); text-align: center; }
@media (max-width: 48rem) { .official > header, .classifier > header, .attachments li { flex-direction: column; align-items: stretch; } .metrics { grid-template-columns: 1fr; } .classifier dl { text-align: left; } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}

/*
 * Grid and flex children default to `min-width: auto`, so the table of nowrap
 * figures widened every ancestor past the viewport instead of scrolling inside
 * `.table-wrap`. The chain has to be released all the way down.
 */
.open-budget > *,
.classifiers,
.classifier,
.classifier > *,
.official,
.official > * {
  min-width: 0;
}
</style>
