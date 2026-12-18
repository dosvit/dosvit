<script setup lang="ts">
/*
 * Numeric range: two bounds in one control with a shared unit, so a budget or
 * amount filter reads as a single range rather than two unrelated boxes whose
 * relationship the reader has to infer from their labels.
 */
import { computed } from 'vue'

export type NumberRange = {
  readonly min: string
  readonly max: string
}

withDefaults(
  defineProps<{
    unit?: string
    minPlaceholder?: string
    maxPlaceholder?: string
  }>(),
  { unit: '', minPlaceholder: 'від', maxPlaceholder: 'до' },
)

const model = defineModel<NumberRange>({
  default: () => ({ min: '', max: '' }),
})

const min = computed({
  get: () => model.value.min,
  set: (value: string) => {
    model.value = { ...model.value, min: value.replace(/[^\d]/gu, '') }
  },
})

const max = computed({
  get: () => model.value.max,
  set: (value: string) => {
    model.value = { ...model.value, max: value.replace(/[^\d]/gu, '') }
  },
})
</script>

<template>
  <div class="number-range">
    <input
      v-model="min"
      class="number-range__input"
      inputmode="numeric"
      :placeholder="minPlaceholder"
      :aria-label="`Значення від${unit ? `, ${unit}` : ''}`"
    />
    <span class="number-range__dash" aria-hidden="true">—</span>
    <input
      v-model="max"
      class="number-range__input"
      inputmode="numeric"
      :placeholder="maxPlaceholder"
      :aria-label="`Значення до${unit ? `, ${unit}` : ''}`"
    />
    <span v-if="unit" class="number-range__unit">{{ unit }}</span>
  </div>
</template>

<style scoped>
.number-range {
  display: flex;
  gap: var(--dv-space-1);
  align-items: center;
  min-height: 2.5rem;
  padding-inline: var(--dv-space-2);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border-strong);
  border-radius: var(--dv-radius-sm);
}

.number-range:focus-within {
  border-color: var(--dv-text-muted);
}

.number-range__input {
  width: 100%;
  min-width: 0;
  padding-block: var(--dv-space-2);
  color: var(--dv-text);
  background: transparent;
  border: 0;
  font: inherit;
  font-size: var(--dv-text-sm);
  font-variant-numeric: tabular-nums;
}

.number-range__input:focus {
  outline: none;
}

.number-range__dash,
.number-range__unit {
  flex: 0 0 auto;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}
</style>
