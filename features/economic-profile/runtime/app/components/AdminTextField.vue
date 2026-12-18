<script setup lang="ts">
withDefaults(
  defineProps<{
    readonly modelValue: string | null | undefined
    readonly label: string
    readonly help?: string | undefined
    readonly unit?: string | undefined
    readonly type?: 'text' | 'url' | 'tel' | 'email'
    readonly inputmode?: 'text' | 'decimal' | 'numeric'
    readonly maxlength?: number
    readonly placeholder?: string | undefined
  }>(),
  {
    help: undefined,
    unit: undefined,
    type: 'text',
    inputmode: 'text',
    maxlength: 10_000,
    placeholder: undefined,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string | null]
}>()

function update(event: Event): void {
  const target = event.target
  if (
    !(
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    )
  ) {
    return
  }
  emit('update:modelValue', target.value === '' ? null : target.value)
}
</script>

<template>
  <label class="admin-text-field">
    <span>{{ label }}</span>
    <span class="admin-text-field__control">
      <input
        :value="modelValue ?? ''"
        :type="type"
        :inputmode="inputmode"
        :maxlength="maxlength"
        :placeholder="placeholder"
        @input="update"
      />
      <b v-if="unit">{{ unit }}</b>
    </span>
    <small v-if="help">{{ help }}</small>
  </label>
</template>

<style scoped>
.admin-text-field {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}

.admin-text-field > span:first-child {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  line-height: var(--dv-leading-snug);
}

.admin-text-field__control {
  display: flex;
  min-width: 0;
}

.admin-text-field input {
  width: 100%;
  min-width: 0;
  min-height: 40px;
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-xs);
  font: inherit;
  font-size: var(--dv-text-sm);
}

.admin-text-field__control b {
  display: grid;
  min-width: 52px;
  place-items: center;
  margin-left: -1px;
  color: var(--dv-text-subtle);
  background: var(--dv-surface-sunken);
  border: var(--dv-border-width) solid var(--dv-border);
  font-size: var(--dv-text-2xs);
}

.admin-text-field small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  line-height: var(--dv-leading-snug);
}
</style>
