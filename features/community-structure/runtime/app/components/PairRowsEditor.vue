<script setup lang="ts">
/*
 * A list of two-part entries — a working day and its hours, a direction of
 * work and its description — edited as rows of fields.
 *
 * These used to be one textarea with a "назва | значення" line format. The
 * format was the whole problem: "Пн–Пт 9:00–18:00", the way anyone writes a
 * schedule, was rejected for lacking the pipe, and a description could not
 * run past one line. Two fields per row leave nothing to get wrong.
 */
export type PairRow = { title: string; description: string }

const rows = defineModel<PairRow[]>('rows', { required: true })

const props = defineProps<{
  readonly titleLabel: string
  readonly descriptionLabel: string
  readonly titlePlaceholder: string
  readonly descriptionPlaceholder: string
  readonly addLabel: string
  readonly max: number
  /** Long descriptions get a growing textarea instead of a single line. */
  readonly multilineDescription?: boolean
}>()

function addRow(): void {
  rows.value.push({ title: '', description: '' })
}

function removeRow(index: number): void {
  rows.value.splice(index, 1)
}
</script>

<template>
  <div class="pair-rows">
    <div v-if="rows.length" class="pair-rows__head" aria-hidden="true">
      <span>{{ props.titleLabel }}</span>
      <span>{{ props.descriptionLabel }}</span>
    </div>
    <div v-for="(row, index) in rows" :key="index" class="pair-rows__row">
      <UInput
        v-model="row.title"
        class="w-full"
        :placeholder="props.titlePlaceholder"
        :aria-label="`${props.titleLabel}, рядок ${index + 1}`"
      />
      <UTextarea
        v-if="props.multilineDescription"
        v-model="row.description"
        class="w-full"
        autoresize
        :rows="2"
        :placeholder="props.descriptionPlaceholder"
        :aria-label="`${props.descriptionLabel}, рядок ${index + 1}`"
      />
      <UInput
        v-else
        v-model="row.description"
        class="w-full"
        :placeholder="props.descriptionPlaceholder"
        :aria-label="`${props.descriptionLabel}, рядок ${index + 1}`"
      />
      <UButton
        type="button"
        color="error"
        variant="ghost"
        icon="i-lucide-trash-2"
        :aria-label="`Прибрати рядок ${index + 1}`"
        @click="removeRow(index)"
      />
    </div>
    <div class="dv-actions">
      <UButton
        type="button"
        color="neutral"
        variant="soft"
        icon="i-lucide-plus"
        :disabled="rows.length >= props.max"
        @click="addRow"
      >
        {{ props.addLabel }}
      </UButton>
    </div>
  </div>
</template>

<style scoped>
.pair-rows {
  display: grid;
  gap: var(--dv-space-2);
}

.pair-rows__head,
.pair-rows__row {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) auto;
  gap: var(--dv-space-2);
  align-items: start;
}

/* The head has no third cell; it still lines up with the fields beneath. */
.pair-rows__head {
  padding-right: var(--dv-space-10);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-semibold);
}

@media (max-width: 640px) {
  .pair-rows__head {
    display: none;
  }

  .pair-rows__row {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .pair-rows__row > :nth-child(2) {
    grid-column: 1;
  }
}
</style>
