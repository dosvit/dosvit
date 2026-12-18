<script setup lang="ts">
/*
 * The three composed filter fields, plus the filter bar they ship inside.
 *
 * Every one of these is shown at the selection counts that break naive
 * layouts: nothing chosen, one short value, one very long value, and more
 * values than the trigger can hold. The bar at the bottom is the real
 * arrangement from the public list pages, so a control that looks fine on its
 * own but misaligns its neighbours is caught here rather than on /petitions.
 */
import DateRangeField from '@dosvit/ui/filters/DateRangeField'
import type { FacetOption } from '@dosvit/ui/filters/FacetTagSelect'
import FacetTagSelect from '@dosvit/ui/filters/FacetTagSelect'
import NumberRangeField from '@dosvit/ui/filters/NumberRangeField'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { ref } from 'vue'
import WorkbenchSpecimen from '../WorkbenchSpecimen.vue'
import WorkbenchStory from '../WorkbenchStory.vue'

const statuses: readonly FacetOption[] = [
  { value: 'draft', label: 'Готується', count: 4 },
  { value: 'active', label: 'Триває', count: 18 },
  { value: 'review', label: 'На розгляді', count: 7 },
  { value: 'done', label: 'Завершено', count: 132 },
  { value: 'archived', label: 'В архіві', count: 91 },
]

const departments: readonly FacetOption[] = [
  {
    value: 'housing',
    label: 'Управління житлово-комунального господарства та благоустрою',
    count: 12,
  },
  { value: 'education', label: 'Управління освіти', count: 33 },
  { value: 'culture', label: 'Управління культури і туризму', count: 8 },
  {
    value: 'social',
    label: 'Управління соціального захисту населення',
    count: 21,
  },
  { value: 'land', label: 'Відділ земельних відносин', count: 5 },
  {
    value: 'architecture',
    label: 'Відділ містобудування та архітектури',
    count: 9,
  },
]

const noneSelected = ref<string[]>([])
const oneSelected = ref<string[]>(['active'])
const twoSelected = ref<string[]>(['active', 'review'])
const manySelected = ref<string[]>([
  'draft',
  'active',
  'review',
  'done',
  'archived',
])
const longSelected = ref<string[]>(['housing'])
const emptyOptions = ref<string[]>([])

const emptyRange = ref({ from: '', to: '' })
const openRange = ref({ from: '2026-03-01', to: '' })
const closedRange = ref({ from: '2026-03-01', to: '2026-08-31' })

const emptyAmount = ref({ min: '', max: '' })
const lowerBound = ref({ min: '50000', max: '' })
const bothBounds = ref({ min: '50000', max: '2400000' })

/* The bar below is live so the controls can be driven with the keyboard and
   the mouse in the state they actually ship in. */
const barSearch = ref('')
const barStatuses = ref<string[]>(['active'])
const barDepartments = ref<string[]>([])
const barPeriod = ref({ from: '', to: '' })
const barBudget = ref({ min: '', max: '' })
const barSort = ref('newest')
</script>

<template>
  <WorkbenchStory
    id="facet-tag-select"
    title="FacetTagSelect"
    note="Multi-value picker. The trigger has a fixed height, so it shows two tags and counts the rest — the failure it replaces let five tags spill outside the control and pushed the remove icons off the edge."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="nothing selected" width="column">
        <FacetTagSelect v-model="noneSelected" :options="statuses" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="one selected" width="column">
        <FacetTagSelect v-model="oneSelected" :options="statuses" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="two selected" hint="at the visible limit" width="column">
        <FacetTagSelect v-model="twoSelected" :options="statuses" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="five selected" hint="expects +3" width="column">
        <FacetTagSelect v-model="manySelected" :options="statuses" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen
        label="very long label"
        hint="must ellipsise"
        width="column"
      >
        <FacetTagSelect v-model="longSelected" :options="departments" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="no options" hint="empty search result" width="column">
        <FacetTagSelect
          v-model="emptyOptions"
          :options="[]"
          placeholder="Немає доступних значень"
        />
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="date-range-field"
    title="DateRangeField"
    note="One control, one popover, one calendar. A single month is deliberate: two months overflowed the popover and collided with the month stepper."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="empty" width="column">
        <DateRangeField v-model="emptyRange" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="open start only" width="column">
        <DateRangeField v-model="openRange" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="closed range" width="column">
        <DateRangeField v-model="closedRange" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="custom placeholder" width="column">
        <DateRangeField
          v-model="emptyRange"
          placeholder="Період публікації"
          aria-label="Період публікації"
        />
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="number-range-field"
    title="NumberRangeField"
    note="Two bounds and a shared unit inside one bordered control, so the pair reads as a single range."
  >
    <div class="wb-grid">
      <WorkbenchSpecimen label="empty" width="column">
        <NumberRangeField v-model="emptyAmount" unit="грн" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="lower bound only" width="column">
        <NumberRangeField v-model="lowerBound" unit="грн" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="both bounds" width="column">
        <NumberRangeField v-model="bothBounds" unit="грн" />
      </WorkbenchSpecimen>
      <WorkbenchSpecimen label="no unit" width="column">
        <NumberRangeField
          v-model="emptyAmount"
          min-placeholder="від"
          max-placeholder="до"
        />
      </WorkbenchSpecimen>
    </div>
  </WorkbenchStory>

  <WorkbenchStory
    id="filter-bar"
    title="Filter bar"
    note="The arrangement the public list pages ship, at the width they ship it. The bar owns three bands — label, control, hint — and every cell is a subgrid across them, so a label that wraps moves every control in that row together instead of only its own."
  >
    <form class="dv-filter-bar" @submit.prevent>
      <div class="dv-field dv-filter-bar__search">
        <label class="dv-label" for="wb-bar-search">Пошук</label>
        <input
          id="wb-bar-search"
          v-model="barSearch"
          class="dv-input"
          type="search"
          placeholder="Назва або номер"
        />
      </div>

      <div class="dv-field">
        <span class="dv-label">Статус</span>
        <FacetTagSelect
          aria-label="Статус"
          v-model="barStatuses"
          :options="statuses"
          placeholder="Усі статуси"
        />
      </div>

      <div class="dv-field">
        <span class="dv-label">Підрозділ</span>
        <FacetTagSelect
          aria-label="Підрозділ"
          v-model="barDepartments"
          :options="departments"
          placeholder="Усі підрозділи"
        />
      </div>

      <div class="dv-field">
        <span class="dv-label">Період</span>
        <DateRangeField v-model="barPeriod" />
      </div>

      <div class="dv-field">
        <span class="dv-label">Сума</span>
        <NumberRangeField v-model="barBudget" unit="грн" />
        <p class="dv-hint">Разом з ПДВ.</p>
      </div>

      <div class="dv-field">
        <span class="dv-label">Сортування</span>
        <Select v-model="barSort">
          <SelectTrigger class="w-full" aria-label="Сортування">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Спочатку нові</SelectItem>
            <SelectItem value="oldest">Спочатку старі</SelectItem>
            <SelectItem value="amount">За сумою</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Застосувати</button>
        <button class="dv-btn" type="reset">Скинути</button>
      </div>
    </form>
  </WorkbenchStory>
</template>

<style scoped>
.wb-grid {
  display: grid;
  gap: var(--dv-space-5);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  align-items: start;
}
</style>
