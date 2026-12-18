<script setup lang="ts">
import type {
  PetitionMineSummary,
  PetitionSummary,
} from '@dosvit/contracts/petitions'
import { ukrainianPlural } from '@dosvit/localization'
import { computed } from 'vue'
import {
  formatPetitionDate,
  petitionLifecycleLabels,
  petitionRemainingDays,
  petitionResponsibleLabel,
} from '../../petitions-view'
import PetitionProgress from './PetitionProgress.vue'

const props = defineProps<{
  readonly petition: PetitionSummary | PetitionMineSummary
  readonly to?: string | null
}>()

const dayForms = {
  one: 'день',
  few: 'дні',
  many: 'днів',
} as const

const detailPath = computed(() => props.to ?? props.petition.publicPath)
const displayedTimestamp = computed(
  () =>
    props.petition.signatureDeadlineAt ??
    props.petition.publishedAt ??
    props.petition.createdAt,
)
</script>

<template>
  <article
    class="dv-card has-rail petition-card"
    :style="{ '--dv-card-rail': petition.category.color }"
  >
    <div class="dv-card__body petition-card__main">
      <header>
        <span>№ {{ petition.number }}</span>
        <b>{{ petitionLifecycleLabels[petition.lifecycle] }}</b>
      </header>
      <div class="petition-card__body">
        <p>{{ petition.category.label }}</p>
        <h2><NuxtLink v-if="detailPath" class="dv-card__cover" :to="detailPath">{{ petition.title }}</NuxtLink><span v-else>{{ petition.title }}</span></h2>
        <span>{{ petition.bodyExcerpt }}</span>
      </div>
      <PetitionProgress
        :signed="petition.signatureCount"
        :required="petition.requiredSignatureCount"
        compact
      />
    </div>
    <footer class="dv-card__footer petition-card__footer">
      <span>{{ petitionResponsibleLabel(petition.responsible) }}</span>
      <time :datetime="displayedTimestamp">
        <template v-if="petition.lifecycle === 'collecting' && petition.signatureDeadlineAt">
          {{ petitionRemainingDays(petition.signatureDeadlineAt) }}
          {{
            ukrainianPlural(
              petitionRemainingDays(petition.signatureDeadlineAt),
              dayForms,
            )
          }}
          до завершення
        </template>
        <template v-else-if="petition.publishedAt">{{ formatPetitionDate(petition.publishedAt) }}</template>
        <template v-else>Створено {{ formatPetitionDate(petition.createdAt) }}</template>
      </time>
    </footer>
  </article>
</template>

<style scoped>
.petition-card__main {
  gap: var(--dv-space-5);
  grid-template-rows: auto 1fr auto;
}

.petition-card__main > header,
.petition-card__footer {
  display: flex;
  gap: var(--dv-space-4);
  justify-content: space-between;
  min-width: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

.petition-card__main > header b {
  color: var(--dv-accent);
  text-transform: uppercase;
}

.petition-card__body {
  align-self: start;
}

.petition-card__body p,
.petition-card__body h2,
.petition-card__body > span {
  margin: 0;
}

.petition-card__body p {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.petition-card__body h2 {
  margin: var(--dv-space-2) 0 var(--dv-space-3);
  font-size: var(--dv-title-section);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.petition-card__body h2 a,
.petition-card__body h2 span {
  color: inherit;
  text-decoration: none;
}

.petition-card__body h2 a:hover {
  color: var(--dv-accent);
}

.petition-card__body > span {
  display: -webkit-box;
  overflow: hidden;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-normal);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.petition-card__footer {
  align-items: end;
  flex-wrap: nowrap;
}

.petition-card__footer > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.petition-card__footer time {
  flex: none;
  text-align: right;
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
