<script setup lang="ts">
import { computed } from 'vue'

import {
  finiteProfileNumber,
  formatProfileNumber,
} from '../../economic-profile-view'

export type ProfileBarDatum = {
  readonly id: string
  readonly label: string
  readonly value: string | number | null | undefined
  readonly color?: string
}

const props = defineProps<{
  readonly title: string
  readonly items: readonly ProfileBarDatum[]
  readonly unit?: string | undefined
}>()

const finiteItems = computed(() =>
  props.items.map((item) => ({
    ...item,
    numericValue: finiteProfileNumber(item.value) ?? 0,
  })),
)
const maximum = computed(() =>
  Math.max(0, ...finiteItems.value.map((item) => item.numericValue)),
)
</script>

<template>
  <figure class="profile-bars">
    <figcaption>{{ title }}</figcaption>
    <div class="profile-bars__plot" aria-hidden="true">
      <div v-for="item in finiteItems" :key="item.id">
        <span>{{ item.label }}</span>
        <i>
          <b
            :style="{
              width:
                maximum > 0
                  ? `${Math.max(1.5, (item.numericValue / maximum) * 100)}%`
                  : '0%',
              background: item.color ?? 'var(--dv-accent)',
            }"
          />
        </i>
        <strong>
          {{ formatProfileNumber(item.value) }}{{ unit ? ` ${unit}` : '' }}
        </strong>
      </div>
    </div>
    <table>
      <caption>
        Табличне подання:
        {{
          title
        }}
      </caption>
      <thead>
        <tr>
          <th scope="col">Показник</th>
          <th scope="col">Значення</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in finiteItems" :key="item.id">
          <th scope="row">{{ item.label }}</th>
          <td>
            {{ formatProfileNumber(item.value) }}{{ unit ? ` ${unit}` : '' }}
          </td>
        </tr>
      </tbody>
    </table>
  </figure>
</template>

<style scoped>
.profile-bars {
  margin: 0;
  padding: var(--dv-space-5);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
  border-radius: var(--dv-radius-md);
}

.profile-bars figcaption {
  margin-bottom: var(--dv-space-5);
  color: var(--dv-text);
  font-size: var(--dv-text-md);
  font-weight: var(--dv-weight-bold);
}

.profile-bars__plot {
  display: grid;
  gap: var(--dv-space-3);
}

.profile-bars__plot > div {
  display: grid;
  grid-template-columns: minmax(110px, 0.8fr) minmax(120px, 2fr) auto;
  gap: var(--dv-space-3);
  align-items: center;
}

.profile-bars__plot span,
.profile-bars__plot strong {
  font-size: var(--dv-text-xs);
}

.profile-bars__plot span {
  /* The label track has a 110px floor, so long category names must wrap
     inside it rather than push the row past the accordion. */
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--dv-text-muted);
}

.profile-bars__plot strong {
  min-width: 58px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.profile-bars__plot i {
  height: 10px;
  overflow: hidden;
  background: var(--dv-surface-sunken);
  border-radius: 999px;
}

.profile-bars__plot b {
  display: block;
  height: 100%;
  border-radius: inherit;
}

.profile-bars table {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (max-width: 560px) {
  .profile-bars {
    padding: var(--dv-space-4) var(--dv-space-4);
  }

  .profile-bars__plot > div {
    grid-template-columns: minmax(86px, 0.8fr) minmax(80px, 1.4fr);
  }

  .profile-bars__plot strong {
    grid-column: 2;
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
