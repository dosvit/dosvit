<script setup lang="ts">
import type { EconomicProfileAddress } from '@dosvit/contracts/economic-profile'

import AdminTextField from './AdminTextField.vue'

const props = withDefaults(
  defineProps<{
    readonly modelValue: EconomicProfileAddress | null | undefined
    readonly label?: string
  }>(),
  {
    label: 'Адреса',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: EconomicProfileAddress | null]
}>()

type AddressTextKey =
  | 'displayLabel'
  | 'postcode'
  | 'country'
  | 'countryCode'
  | 'region'
  | 'district'
  | 'locality'
  | 'street'
  | 'building'
  | 'apartment'

function add(): void {
  emit('update:modelValue', {
    displayLabel: '',
    postcode: null,
    country: null,
    countryCode: null,
    region: null,
    district: null,
    locality: null,
    street: null,
    building: null,
    apartment: null,
    latitude: null,
    longitude: null,
  })
}

function remove(): void {
  if (
    globalThis.confirm(
      'Прибрати адресу? Зміну буде застосовано після збереження.',
    )
  ) {
    emit('update:modelValue', null)
  }
}

function updateText(key: AddressTextKey, value: string | null): void {
  if (!props.modelValue) {
    return
  }
  emit('update:modelValue', {
    ...props.modelValue,
    [key]: key === 'displayLabel' ? (value ?? '') : value,
  })
}

function updateCoordinate(
  key: 'latitude' | 'longitude',
  value: string | null,
): void {
  if (!props.modelValue) {
    return
  }
  const number = value === null ? null : Number(value)
  emit('update:modelValue', {
    ...props.modelValue,
    [key]: number !== null && Number.isFinite(number) ? number : null,
  })
}
</script>

<template>
  <section class="address-editor">
    <header>
      <strong>{{ label }}</strong>
      <button
        v-if="modelValue"
        type="button"
        @click="remove"
      >
        Прибрати адресу
      </button>
    </header>

    <button v-if="!modelValue" type="button" class="address-editor__add" @click="add">
      + Додати адресу
    </button>

    <div v-else class="dv-grid address-editor__grid">
      <AdminTextField
        class="address-editor__wide"
        label="Адреса одним рядком"
        :model-value="modelValue.displayLabel"
        @update:model-value="updateText('displayLabel', $event)"
      />
      <AdminTextField
        label="Поштовий індекс"
        :model-value="modelValue.postcode"
        @update:model-value="updateText('postcode', $event)"
      />
      <AdminTextField
        label="Код країни"
        help="Дві латинські літери, наприклад UA."
        :model-value="modelValue.countryCode"
        :maxlength="2"
        @update:model-value="updateText('countryCode', $event?.toUpperCase() ?? null)"
      />
      <AdminTextField
        label="Країна"
        :model-value="modelValue.country"
        @update:model-value="updateText('country', $event)"
      />
      <AdminTextField
        label="Область"
        :model-value="modelValue.region"
        @update:model-value="updateText('region', $event)"
      />
      <AdminTextField
        label="Район"
        :model-value="modelValue.district"
        @update:model-value="updateText('district', $event)"
      />
      <AdminTextField
        label="Населений пункт"
        :model-value="modelValue.locality"
        @update:model-value="updateText('locality', $event)"
      />
      <AdminTextField
        label="Вулиця"
        :model-value="modelValue.street"
        @update:model-value="updateText('street', $event)"
      />
      <AdminTextField
        label="Будинок"
        :model-value="modelValue.building"
        @update:model-value="updateText('building', $event)"
      />
      <AdminTextField
        label="Приміщення"
        :model-value="modelValue.apartment"
        @update:model-value="updateText('apartment', $event)"
      />
      <AdminTextField
        label="Широта"
        inputmode="decimal"
        :model-value="modelValue.latitude?.toString() ?? null"
        @update:model-value="updateCoordinate('latitude', $event)"
      />
      <AdminTextField
        label="Довгота"
        inputmode="decimal"
        :model-value="modelValue.longitude?.toString() ?? null"
        @update:model-value="updateCoordinate('longitude', $event)"
      />
    </div>
  </section>
</template>

<style scoped>
.address-editor {
  display: grid;
  gap: var(--dv-space-2);
  padding: var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

.address-editor > header {
  display: flex;
  gap: var(--dv-space-3);
  align-items: center;
  justify-content: space-between;
}

.address-editor > header strong {
  font-size: var(--dv-text-xs);
}

.address-editor button {
  min-height: 32px;
  padding: var(--dv-space-1) var(--dv-space-2);
  color: var(--dv-text-subtle);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-xs);
  font: inherit;
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.address-editor__add {
  justify-self: start;
}

.address-editor__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-3);
}

.address-editor__wide {
  grid-column: 1 / -1;
}

@media (max-width: 580px) {
  .address-editor__grid {
    grid-template-columns: 1fr;
  }

  .address-editor__wide {
    grid-column: auto;
  }
}
</style>
