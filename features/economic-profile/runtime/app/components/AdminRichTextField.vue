<script setup lang="ts">
import {
  emptyTiptapDocument,
  type TiptapDocument,
} from '@dosvit/contracts/rich-text'
import RichTextEditor from '@dosvit/rich-text/vue'

withDefaults(
  defineProps<{
    readonly modelValue: TiptapDocument | null | undefined
    readonly label: string
    readonly help?: string | undefined
  }>(),
  {
    help: undefined,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: TiptapDocument | null]
}>()

function clear(): void {
  if (
    globalThis.confirm(
      'Очистити цей форматований текст? Зміну буде застосовано після збереження.',
    )
  ) {
    emit('update:modelValue', null)
  }
}
</script>

<template>
  <section class="admin-rich-field">
    <header>
      <div>
        <strong>{{ label }}</strong>
        <small v-if="help">{{ help }}</small>
      </div>
      <button
        v-if="modelValue"
        type="button"
        @click="clear"
      >
        Очистити
      </button>
    </header>

    <RichTextEditor
      v-if="modelValue"
      :model-value="modelValue"
      @update:model-value="$emit('update:modelValue', $event)"
    />
    <button
      v-else
      type="button"
      class="admin-rich-field__add"
      @click="$emit('update:modelValue', emptyTiptapDocument)"
    >
      + Додати форматований текст
    </button>
  </section>
</template>

<style scoped>
.admin-rich-field {
  display: grid;
  gap: var(--dv-space-2);
}

.admin-rich-field > header {
  display: flex;
  gap: var(--dv-space-3);
  align-items: start;
  justify-content: space-between;
}

.admin-rich-field header div {
  display: grid;
  gap: var(--dv-space-1);
}

.admin-rich-field strong {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-2xs);
}

.admin-rich-field small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  line-height: var(--dv-leading-snug);
}

.admin-rich-field button {
  min-height: 32px;
  padding: var(--dv-space-1) var(--dv-space-2);
  color: var(--dv-text-subtle);
  background: var(--dv-surface-sunken);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-xs);
  font: inherit;
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.admin-rich-field__add {
  justify-self: start;
}
</style>
