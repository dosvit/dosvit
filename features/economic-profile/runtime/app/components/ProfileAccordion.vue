<script setup lang="ts">
import { ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    readonly id: string
    readonly title: string
    readonly level?: 1 | 2 | 3
    readonly open?: boolean
    readonly summary?: string | null
  }>(),
  {
    level: 1,
    open: false,
    summary: null,
  },
)

const details = ref<HTMLDetailsElement | null>(null)

watch(
  () => props.open,
  (open) => {
    if (details.value) {
      details.value.open = open
    }
  },
)
</script>

<template>
  <details
    :id="id"
    ref="details"
    class="dv-accordion has-marker"
    :class="`profile-accordion--level-${level}`"
    :open="open"
  >
    <summary>
      <span class="dv-accordion__marker" aria-hidden="true" />
      <span class="dv-accordion__copy">
        <strong class="dv-accordion__title">{{ title }}</strong>
        <small v-if="summary" class="dv-accordion__summary">{{ summary }}</small>
      </span>
      <span class="dv-accordion__icon" aria-hidden="true"><Icon name="lucide:plus" /></span>
    </summary>
    <div class="dv-accordion__content">
      <slot />
    </div>
  </details>
</template>

<style scoped>
/*
 * Everything structural now comes from `.dv-accordion`. What stays is the one
 * thing this feature genuinely adds: nesting depth, which tunes the heading
 * scale and recolours the marker.
 */
.profile-accordion--level-2 {
  --dv-accordion-marker: var(--dv-warning);
  margin-left: 2px;
}










</style>
