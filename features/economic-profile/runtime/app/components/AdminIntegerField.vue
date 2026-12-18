<script setup lang="ts">
withDefaults(
  defineProps<{
    readonly modelValue: number | null | undefined
    readonly label: string
    readonly help?: string | undefined
    readonly unit?: string | undefined
    readonly min?: number
    readonly max?: number
  }>(),
  {
    help: undefined,
    unit: undefined,
    min: 0,
    max: Number.MAX_SAFE_INTEGER,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: number | null]
}>()

function update(event: Event): void {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) {
    return
  }
  if (target.value === '') {
    emit('update:modelValue', null)
    return
  }
  const value = Number(target.value)
  emit('update:modelValue', Number.isInteger(value) ? value : null)
}
</script>

<template>
  <label class="admin-integer-field">
    <span>{{ label }}</span>
    <span class="admin-integer-field__control">
      <input
        :value="modelValue ?? ''"
        type="number"
        inputmode="numeric"
        step="1"
        :min="min"
        :max="max"
        @input="update"
      />
      <b v-if="unit">{{ unit }}</b>
    </span>
    <small v-if="help">{{ help }}</small>
  </label>
</template>

<style scoped>
.admin-integer-field {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}

.admin-integer-field > span:first-child {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.admin-integer-field__control {
  display: flex;
}

.admin-integer-field input {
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

.admin-integer-field__control b {
  display: grid;
  min-width: 52px;
  place-items: center;
  margin-left: -1px;
  color: var(--dv-text-subtle);
  background: var(--dv-surface-sunken);
  border: var(--dv-border-width) solid var(--dv-border);
  font-size: var(--dv-text-2xs);
}

.admin-integer-field small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  line-height: var(--dv-leading-snug);
}
</style>
