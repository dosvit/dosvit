<script setup lang="ts">
/*
 * A single labelled specimen. Every state a component can reach gets its own
 * cell, because the defects this workbench exists to catch — a tag spilling
 * out of its trigger, a calendar wider than its popover, an inverse panel
 * rendering ink on ink — are only visible when the state is actually on
 * screen next to its neighbours.
 *
 * `width` sizes the cell to the layout the component really ships in: filter
 * controls are proven inside a narrow column, not stretched across the page.
 */
withDefaults(
  defineProps<{
    label: string
    hint?: string
    width?: 'auto' | 'column' | 'full'
  }>(),
  { width: 'auto' },
)
</script>

<template>
  <div class="wb-specimen" :data-width="width">
    <div class="wb-specimen__label">
      <span>{{ label }}</span>
      <span v-if="hint" class="dv-hint wb-specimen__hint">{{ hint }}</span>
    </div>
    <div class="wb-specimen__stage">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.wb-specimen {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: var(--dv-space-2);
}

.wb-specimen[data-width='column'] {
  width: 100%;
  max-width: 20rem;
}

.wb-specimen[data-width='full'] {
  width: 100%;
}

.wb-specimen__label {
  display: flex;
  gap: var(--dv-space-2);
  align-items: baseline;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-semibold);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

.wb-specimen__hint {
  font-weight: var(--dv-weight-regular);
  letter-spacing: normal;
  text-transform: none;
}

.wb-specimen__stage {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  gap: var(--dv-space-3);
  align-items: center;
}

.wb-specimen[data-width='column'] .wb-specimen__stage,
.wb-specimen[data-width='full'] .wb-specimen__stage {
  display: block;
}
</style>
