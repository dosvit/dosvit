<script setup lang="ts">
import type { GeocodingSuggestion } from '@dosvit/contracts/geocoding'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { onBeforeUnmount, ref, useId, watch } from 'vue'

defineOptions({ name: 'GeocodingAddressSearch' })

const props = withDefaults(
  defineProps<{
    selectedLabel?: string | null
    label?: string
    placeholder?: string
    help?: string
    disabled?: boolean
    limit?: number
  }>(),
  {
    selectedLabel: null,
    label: 'Знайти адресу',
    placeholder: 'Наприклад, Шевченка 7',
    help: 'Пошук підказує адреси поблизу громади. Поля форми завжди можна уточнити вручну.',
    disabled: false,
    limit: 5,
  },
)

const emit = defineEmits<{
  select: [suggestion: GeocodingSuggestion]
  manual: []
}>()

const client = useDosvitContractClient().geocoding
const searchId = `geocoding-address-search-${useId()}`
const resultsId = `${searchId}-results`
const query = ref('')
const state = ref<'idle' | 'loading' | 'ready' | 'unavailable'>('idle')
const suggestions = ref<readonly GeocodingSuggestion[]>([])
let searchTimer: ReturnType<typeof setTimeout> | undefined
let requestSequence = 0

const resetResults = (): void => {
  suggestions.value = []
  state.value = 'idle'
}

const runSearch = async (rawQuery: string, sequence: number): Promise<void> => {
  const normalized = rawQuery.trim()
  if (normalized.length < 2 || props.disabled) return

  state.value = 'loading'
  try {
    const result = await client.search({
      query: normalized,
      limit: Math.max(1, Math.min(8, props.limit)),
    })
    if (sequence !== requestSequence) return
    if (result.status === 'unavailable') {
      suggestions.value = []
      state.value = 'unavailable'
      return
    }
    suggestions.value = result.suggestions
    state.value = 'ready'
  } catch {
    if (sequence !== requestSequence) return
    suggestions.value = []
    state.value = 'unavailable'
  }
}

watch(
  () => [query.value, props.disabled] as const,
  ([value, disabled]) => {
    if (searchTimer) clearTimeout(searchTimer)
    requestSequence += 1
    const sequence = requestSequence
    if (disabled || value.trim().length < 2) {
      resetResults()
      return
    }
    searchTimer = setTimeout(() => void runSearch(value, sequence), 350)
  },
)

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
  requestSequence += 1
})

const selectSuggestion = (suggestion: GeocodingSuggestion): void => {
  emit('select', suggestion)
  query.value = ''
  resetResults()
}

const chooseManualEntry = (): void => {
  emit('manual')
  resetResults()
}

const suggestionKey = (suggestion: GeocodingSuggestion): string =>
  suggestion.reference ??
  `${suggestion.latitude}:${suggestion.longitude}:${suggestion.displayLabel}`
</script>

<template>
  <div class="geocoding-address-search">
    <label :for="searchId">
      <span>{{ label }}</span>
      <input
        :id="searchId"
        v-model="query"
        type="search"
        maxlength="200"
        autocomplete="off"
        role="combobox"
        aria-autocomplete="list"
        :aria-controls="resultsId"
        :aria-expanded="state === 'ready' && suggestions.length > 0"
        :placeholder="placeholder"
        :disabled="disabled"
      />
    </label>
    <small>{{ help }}</small>

    <p v-if="state === 'loading'" class="geocoding-address-search__status" role="status">
      Шукаємо адресу…
    </p>
    <p
      v-else-if="state === 'unavailable'"
      class="geocoding-address-search__status geocoding-address-search__status--warning"
      role="status"
    >
      Пошук адрес тимчасово недоступний. Продовжте ручне введення.
    </p>
    <p
      v-else-if="state === 'ready' && suggestions.length === 0"
      class="geocoding-address-search__status"
      role="status"
    >
      Збігів не знайдено. Перевірте запит або введіть адресу вручну.
    </p>

    <ul
      v-if="state === 'ready' && suggestions.length"
      :id="resultsId"
      class="geocoding-address-search__results"
      role="listbox"
    >
      <li v-for="suggestion in suggestions" :key="suggestionKey(suggestion)" role="option">
        <button type="button" @click="selectSuggestion(suggestion)">
          {{ suggestion.displayLabel }}
        </button>
      </li>
    </ul>

    <div class="geocoding-address-search__mode">
      <span v-if="selectedLabel">✓ {{ selectedLabel }}</span>
      <span v-else>Ручне введення доступне</span>
      <button type="button" @click="chooseManualEntry">Ввести вручну</button>
    </div>
  </div>
</template>

<style scoped>
.geocoding-address-search { display: grid; gap: var(--dv-space-2); padding: var(--dv-space-4); background: var(--ui-bg-elevated, var(--dv-surface-sunken)); border-top: .25rem solid var(--ui-primary, var(--dv-warning)); }
.geocoding-address-search label { display: grid; gap: var(--dv-space-1); }
.geocoding-address-search label > span { font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.geocoding-address-search input { min-width: 0; padding: var(--dv-space-3); color: inherit; background: var(--ui-bg, var(--dv-surface)); border: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); font: inherit; }
.geocoding-address-search small { color: var(--ui-text-muted, var(--dv-text-muted)); line-height: var(--dv-leading-snug); }
.geocoding-address-search__status { margin: 0; padding: var(--dv-space-3); background: var(--ui-bg, var(--dv-surface)); font-size: var(--dv-text-sm); }
.geocoding-address-search__status--warning { border-left: .25rem solid var(--dv-warning); }
.geocoding-address-search__results { display: grid; gap: var(--dv-space-1); margin: 0; padding: 0; list-style: none; }
.geocoding-address-search__results button { width: 100%; padding: var(--dv-space-3); color: inherit; background: var(--ui-bg, var(--dv-surface)); border: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); font: inherit; text-align: left; cursor: pointer; }
.geocoding-address-search__results button:hover,.geocoding-address-search__results button:focus-visible { border-color: var(--ui-primary, var(--dv-accent)); outline: 2px solid transparent; }
.geocoding-address-search__mode { display: flex; gap: var(--dv-space-3); align-items: center; justify-content: space-between; font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); }
.geocoding-address-search__mode button { padding: var(--dv-space-2) var(--dv-space-3); color: inherit; background: transparent; border: var(--dv-border-width) solid currentColor; font: inherit; font-weight: var(--dv-weight-bold); cursor: pointer; }
@media (max-width: 620px) { .geocoding-address-search__mode { align-items: start; flex-direction: column; } }
</style>
