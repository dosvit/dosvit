<script setup lang="ts">
defineProps<{
  readonly title: string
  readonly itemLabel: string
  readonly count: number
}>()

defineEmits<{
  add: []
  remove: [index: number]
  move: [change: { readonly index: number; readonly direction: -1 | 1 }]
}>()
</script>

<template>
  <section class="ordered-items">
    <header>
      <div>
        <h3>{{ title }}</h3>
        <span>{{ count }}</span>
      </div>
      <button type="button" @click="$emit('add')">
        + Додати
      </button>
    </header>

    <p v-if="count === 0" class="dv-empty">
      Елементів ще немає.
    </p>
    <ol v-else>
      <li v-for="index in count" :key="index">
        <header>
          <strong>{{ itemLabel }} {{ index }}</strong>
          <div>
            <button
              type="button"
              :disabled="index === 1"
              :aria-label="`Перемістити ${itemLabel.toLowerCase()} ${index} вище`"
              @click="$emit('move', { index: index - 1, direction: -1 })"
            >
              <UIcon name="i-lucide-arrow-up" aria-hidden="true" />
            </button>
            <button
              type="button"
              :disabled="index === count"
              :aria-label="`Перемістити ${itemLabel.toLowerCase()} ${index} нижче`"
              @click="$emit('move', { index: index - 1, direction: 1 })"
            >
              <UIcon name="i-lucide-arrow-down" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="danger"
              :aria-label="`Видалити ${itemLabel.toLowerCase()} ${index}`"
              @click="$emit('remove', index - 1)"
            >
              Видалити
            </button>
          </div>
        </header>
        <div class="ordered-items__body">
          <slot :index="index - 1" />
        </div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.ordered-items {
  display: grid;
  gap: var(--dv-space-3);
}

.ordered-items > header {
  display: flex;
  gap: var(--dv-space-3);
  align-items: center;
  justify-content: space-between;
}

.ordered-items > header > div {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
}

.ordered-items h3 {
  margin: 0;
  font-size: var(--dv-text-sm);
}

.ordered-items > header span {
  display: grid;
  min-width: 24px;
  height: 24px;
  place-items: center;
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  border-radius: 50%;
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.ordered-items button {
  min-height: 34px;
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text);
  background: var(--dv-surface-sunken);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-xs);
  font: inherit;
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.ordered-items button:hover:not(:disabled) {
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  border-color: var(--dv-text);
}


.ordered-items button:disabled {
  cursor: not-allowed;
  opacity: 0.42;
}

.ordered-items button.danger {
  color: var(--dv-text);
  background: var(--dv-accent-soft);
  border-color: var(--dv-border);
}

.ordered-items ol {
  display: grid;
  gap: var(--dv-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.ordered-items li {
  overflow: hidden;
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

.ordered-items li > header {
  display: flex;
  gap: var(--dv-space-3);
  align-items: center;
  justify-content: space-between;
  padding: var(--dv-space-2) var(--dv-space-3);
  background: var(--dv-surface-sunken);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.ordered-items li > header strong {
  font-size: var(--dv-text-xs);
}

.ordered-items li > header div {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
}

.ordered-items__body {
  display: grid;
  gap: var(--dv-space-3);
  padding: var(--dv-space-3);
}



@media (max-width: 560px) {
  .ordered-items li > header {
    align-items: start;
    flex-direction: column;
  }
}
</style>
