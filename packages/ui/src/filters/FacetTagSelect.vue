<script setup lang="ts">
/*
 * Multi-value facet picker: a combobox whose trigger shows the current
 * selection as removable tags.
 *
 * This replaces `<select multiple>`, which on a filter bar is both ugly and
 * genuinely hard to use — it needs ctrl-click to add, gives no affordance for
 * removing one value, and sizes itself from a `size` attribute rather than
 * from its content.
 */

import { computed, ref } from 'vue'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '../components/command'
import { Popover, PopoverContent, PopoverTrigger } from '../components/popover'

export type FacetOption = {
  readonly value: string
  readonly label: string
  readonly count?: number
}

const props = withDefaults(
  defineProps<{
    options: readonly FacetOption[]
    /*
     * The trigger is a button whose content is a row of tags, so it has no
     * usable accessible name of its own. Filter bars label these fields with
     * a plain `<span class="dv-label">`, which is not associated with
     * anything, so the name has to be passed in.
     */
    ariaLabel?: string
    placeholder?: string
    searchPlaceholder?: string
    emptyLabel?: string
  }>(),
  {
    ariaLabel: '',
    placeholder: 'Не обрано',
    searchPlaceholder: 'Почніть вводити…',
    emptyLabel: 'Нічого не знайдено',
  },
)

const model = defineModel<string[]>({ default: () => [] })
const open = ref(false)

const VISIBLE_TAGS = 2

const selected = computed(() =>
  model.value.flatMap((value) => {
    const option = props.options.find((item) => item.value === value)
    return option ? [option] : []
  }),
)

/* The trigger sits in a filter-bar cell, so it shows a couple of tags and
   counts the rest rather than growing to fit every selection. */
const visible = computed(() => selected.value.slice(0, VISIBLE_TAGS))
const overflow = computed(() =>
  Math.max(0, selected.value.length - VISIBLE_TAGS),
)

const toggle = (value: string): void => {
  model.value = model.value.includes(value)
    ? model.value.filter((item) => item !== value)
    : [...model.value, value]
}

const remove = (value: string): void => {
  model.value = model.value.filter((item) => item !== value)
}

const clear = (): void => {
  model.value = []
}
</script>

<template>
  <Popover v-model:open="open">
    <!--
      The control is a container, not one big button: the per-tag remove
      controls are real buttons, and nesting them inside the trigger would
      make them unreachable for assistive technology. The trigger fills the
      remaining space so the control still opens from anywhere that is not a
      tag.
    -->
    <div class="facet-select">
      <span v-if="selected.length" class="facet-select__tags">
        <span
          v-for="option in visible"
          :key="option.value"
          class="facet-select__tag"
        >
          <span class="facet-select__tag-label">{{ option.label }}</span>
          <button
            class="facet-select__tag-remove"
            type="button"
            :aria-label="`Прибрати ${option.label}`"
            @click="remove(option.value)"
          >
            <Icon name="lucide:x" aria-hidden="true" />
          </button>
        </span>
        <span v-if="overflow" class="facet-select__overflow">
          +{{ overflow }}
        </span>
      </span>
      <PopoverTrigger as-child>
        <button
          class="facet-select__open"
          type="button"
          :aria-expanded="open"
          :aria-label="ariaLabel || placeholder"
        >
          <span v-if="!selected.length" class="facet-select__placeholder">
            {{ placeholder }}
          </span>
          <Icon
            class="facet-select__chevron"
            name="lucide:chevrons-up-down"
            aria-hidden="true"
          />
        </button>
      </PopoverTrigger>
    </div>
    <PopoverContent class="facet-select__panel" align="start">
      <Command :multiple="true">
        <CommandInput :placeholder="searchPlaceholder" />
        <CommandEmpty>{{ emptyLabel }}</CommandEmpty>
        <!-- The listbox needs a name of its own: it is portalled away from
             the field label. -->
        <CommandList :aria-label="ariaLabel || placeholder">
          <CommandGroup>
            <CommandItem
              v-for="option in options"
              :key="option.value"
              :value="option.value"
              @select.prevent="toggle(option.value)"
            >
              <span class="facet-select__check" aria-hidden="true">
                <Icon v-if="model.includes(option.value)" name="lucide:check" />
              </span>
              <span class="facet-select__option-label">{{ option.label }}</span>
              <span v-if="option.count !== undefined" class="facet-select__count">
                {{ option.count }}
              </span>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
      <div v-if="selected.length" class="facet-select__footer">
        <button class="dv-btn is-small is-ghost" type="button" @click="clear">
          Очистити
        </button>
      </div>
    </PopoverContent>
  </Popover>
</template>

<style scoped>
/* The bordered box. The height matches every other control on a filter bar,
   and the overflow rule is what keeps a long selection from spilling out. */
.facet-select {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  width: 100%;
  height: 2.5rem;
  padding: 0 var(--dv-space-3);
  overflow: hidden;
  color: var(--dv-text);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border-strong);
  border-radius: var(--dv-radius-sm);
  font-size: var(--dv-text-sm);
}

.facet-select:hover,
.facet-select:focus-within {
  border-color: var(--dv-text-muted);
}

/* Fills whatever the tags leave, so the control opens from the empty area. */
.facet-select__open {
  display: flex;
  min-width: 0;
  flex: 1;
  height: 100%;
  gap: var(--dv-space-2);
  align-items: center;
  justify-content: space-between;
  padding: 0;
  color: inherit;
  background: none;
  border: 0;
  font: inherit;
  font-size: inherit;
  text-align: left;
  cursor: pointer;
}

/* One line, always. At the largest statutory text scale a two-word
   placeholder wrapped and the first line rose out of the fixed-height
   trigger. */
.facet-select__placeholder {
  min-width: 0;
  overflow: hidden;
  color: var(--dv-text-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.facet-select__tags {
  display: flex;
  gap: var(--dv-space-1);
  align-items: center;
  flex: 0 1 auto;
  flex-wrap: nowrap;
  min-width: 0;
  overflow: hidden;
}

.facet-select__tag {
  display: inline-flex;
  gap: var(--dv-space-1);
  align-items: center;
  min-width: 0;
  padding: 0.125rem var(--dv-space-1) 0.125rem var(--dv-space-2);
  overflow: hidden;
  color: var(--dv-accent-soft-contrast);
  background: var(--dv-accent-soft);
  border-radius: var(--dv-radius-pill);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-semibold);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.facet-select__tag-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.facet-select__overflow {
  flex: 0 0 auto;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-semibold);
}

.facet-select__tag-remove {
  display: grid;
  width: 1rem;
  height: 1rem;
  flex: 0 0 auto;
  place-items: center;
  padding: 0;
  color: inherit;
  background: none;
  border: 0;
  border-radius: var(--dv-radius-pill);
  cursor: pointer;
}

.facet-select__tag-remove:hover {
  color: var(--dv-accent-contrast);
  background: var(--dv-accent);
}

.facet-select__chevron {
  flex: 0 0 auto;
  margin-left: auto;
  color: var(--dv-text-muted);
}

.facet-select__check {
  display: grid;
  width: 1rem;
  height: 1rem;
  flex: 0 0 auto;
  place-items: center;
  color: var(--dv-accent);
}

.facet-select__option-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.facet-select__count {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-variant-numeric: tabular-nums;
}

.facet-select__footer {
  display: flex;
  justify-content: flex-end;
  padding: var(--dv-space-2);
  border-top: var(--dv-border-width) solid var(--dv-border-subtle);
}
</style>
