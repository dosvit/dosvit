<script setup lang="ts">
/*
 * Date-range picker: one control, one popover, one calendar with a visible
 * range — instead of the two bare `<input type="date">` boxes these filters
 * used, which show a browser-native `dd.mm.yyyy` stub and give no sense of the
 * period being selected.
 *
 * The model is a plain `{ from, to }` of ISO `YYYY-MM-DD` strings so that
 * callers keep the query-parameter shape they already had.
 */
import {
  DateFormatter,
  type DateValue,
  getLocalTimeZone,
  parseDate,
} from '@internationalized/date'
import type { DateRange } from 'reka-ui'
import { computed, ref } from 'vue'
import { Popover, PopoverContent, PopoverTrigger } from '../components/popover'
import { RangeCalendar } from '../components/range-calendar'

export type IsoDateRange = {
  readonly from: string
  readonly to: string
}

const props = withDefaults(
  defineProps<{ placeholder?: string; ariaLabel?: string }>(),
  { placeholder: 'Оберіть період', ariaLabel: 'Оберіть період' },
)

const model = defineModel<IsoDateRange>({
  default: () => ({ from: '', to: '' }),
})

const open = ref(false)
const formatter = new DateFormatter('uk-UA', { dateStyle: 'medium' })

const toCalendarDate = (value: string): DateValue | undefined => {
  if (!value) {
    return undefined
  }
  try {
    return parseDate(value)
  } catch {
    return undefined
  }
}

const range = computed({
  get: (): DateRange => ({
    start: toCalendarDate(model.value.from),
    end: toCalendarDate(model.value.to),
  }),
  set: (next: DateRange) => {
    model.value = {
      from: next.start ? next.start.toString() : '',
      to: next.end ? next.end.toString() : '',
    }
  },
})

const label = computed(() => {
  const start = toCalendarDate(model.value.from)
  const end = toCalendarDate(model.value.to)

  if (!start && !end) {
    return props.placeholder
  }
  if (start && !end) {
    return `Від ${formatter.format(start.toDate(getLocalTimeZone()))}`
  }
  if (!start && end) {
    return `До ${formatter.format(end.toDate(getLocalTimeZone()))}`
  }
  return `${formatter.format(start!.toDate(getLocalTimeZone()))} — ${formatter.format(end!.toDate(getLocalTimeZone()))}`
})

const isEmpty = computed(() => !model.value.from && !model.value.to)

const clear = (): void => {
  model.value = { from: '', to: '' }
  open.value = false
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <button
        class="date-range__trigger"
        type="button"
        :aria-label="ariaLabel"
        :aria-expanded="open"
      >
        <Icon name="lucide:calendar" aria-hidden="true" />
        <span :class="{ 'date-range__placeholder': isEmpty }">{{ label }}</span>
      </button>
    </PopoverTrigger>
    <PopoverContent class="date-range__panel" align="start">
      <RangeCalendar v-model="range" locale="uk-UA" class="date-range__calendar" />
      <div class="date-range__footer">
        <button
          class="dv-btn is-small is-ghost"
          type="button"
          :disabled="isEmpty"
          @click="clear"
        >
          Очистити
        </button>
        <button class="dv-btn is-small" type="button" @click="open = false">
          Готово
        </button>
      </div>
    </PopoverContent>
  </Popover>
</template>

<style scoped>
.date-range__trigger {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  width: 100%;
  min-height: 2.5rem;
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border-strong);
  border-radius: var(--dv-radius-sm);
  font: inherit;
  font-size: var(--dv-text-sm);
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}

.date-range__trigger:hover {
  border-color: var(--dv-text-muted);
}

.date-range__trigger svg {
  flex: 0 0 auto;
  color: var(--dv-text-muted);
}

.date-range__trigger span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.date-range__placeholder {
  color: var(--dv-text-muted);
}

/* The scaffolded calendar lays its stepper out in a row without spacing, so
   the caption collides with the arrows. */
.date-range__calendar :deep([data-slot='range-calendar-header']),
.date-range__calendar :deep(.relative.flex) {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--dv-space-2);
}

.date-range__calendar :deep([data-slot='range-calendar-heading']) {
  flex: 1;
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-semibold);
  text-align: center;
  text-transform: capitalize;
}

.date-range__calendar :deep(table) {
  width: 100%;
  border-collapse: collapse;
}

.date-range__footer {
  display: flex;
  gap: var(--dv-space-2);
  justify-content: flex-end;
  padding-top: var(--dv-space-3);
  margin-top: var(--dv-space-2);
  border-top: var(--dv-border-width) solid var(--dv-border-subtle);
}
</style>
