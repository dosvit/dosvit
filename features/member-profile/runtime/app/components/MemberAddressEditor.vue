<script setup lang="ts">
import type { GeocodingSuggestion } from '@dosvit/contracts/geocoding'
import GeocodingAddressSearch from '@dosvit/geocoding-ui/vue'

import {
  type EditableMemberAddressField,
  editMemberAddressField,
  type MemberAddressDraft,
  selectMemberAddressSuggestion,
  useManualMemberAddress,
} from '../../member-address'

const props = defineProps<{ modelValue: MemberAddressDraft }>()
const emit = defineEmits<{
  'update:modelValue': [value: MemberAddressDraft]
}>()

const update = (value: MemberAddressDraft): void => {
  emit('update:modelValue', value)
}

const selectSuggestion = (suggestion: GeocodingSuggestion): void => {
  update(selectMemberAddressSuggestion(props.modelValue, suggestion))
}

const chooseManualEntry = (): void => {
  update(useManualMemberAddress(props.modelValue))
}

const inputValue = (event: Event): string => {
  const target = event.target
  return target instanceof HTMLInputElement ? target.value : ''
}

const editField = (field: EditableMemberAddressField, event: Event): void => {
  update(editMemberAddressField(props.modelValue, field, inputValue(event)))
}

const toggle = (event: Event): void => {
  const target = event.target
  update({
    ...props.modelValue,
    enabled: target instanceof HTMLInputElement ? target.checked : false,
  })
}
</script>

<template>
  <fieldset class="member-address">
    <label class="member-address__toggle">
      <input
        :checked="modelValue.enabled"
        type="checkbox"
        @change="toggle"
      />
      Зберігати цю адресу
    </label>

    <template v-if="modelValue.enabled">
      <GeocodingAddressSearch
        :selected-label="
          modelValue.provider === 'photon'
            ? 'Обрано з адресного пошуку'
            : null
        "
        @select="selectSuggestion"
        @manual="chooseManualEntry"
      />

      <label>
        <span>Населений пункт</span>
        <input
          :value="modelValue.locality"
          required
          maxlength="300"
          @input="editField('locality', $event)"
        />
      </label>
      <label>
        <span>Вулиця</span>
        <input
          :value="modelValue.street"
          maxlength="300"
          @input="editField('street', $event)"
        />
      </label>
      <div class="member-address__short-fields">
        <label>
          <span>Будинок</span>
          <input
            :value="modelValue.building"
            maxlength="80"
            @input="editField('building', $event)"
          />
        </label>
        <label>
          <span>Квартира</span>
          <input
            :value="modelValue.apartment"
            maxlength="80"
            @input="editField('apartment', $event)"
          />
        </label>
        <label>
          <span>Індекс</span>
          <input
            :value="modelValue.postcode"
            maxlength="20"
            @input="editField('postcode', $event)"
          />
        </label>
      </div>
    </template>
  </fieldset>
</template>

<style scoped>
.member-address { display: grid; gap: var(--dv-space-4); margin: 0; padding: 0; border: 0; }
.member-address label { display: grid; gap: var(--dv-space-1); }
.member-address label > span { font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.member-address input { min-width: 0; padding: var(--dv-space-3); background: var(--dv-surface); border: var(--dv-border-width) solid var(--dv-border); font: inherit; border-radius: var(--dv-radius-md); }
.member-address__toggle { grid-template-columns: auto 1fr; align-items: center; justify-content: start; padding: var(--dv-space-3); background: var(--dv-surface-sunken); border-radius: var(--dv-radius-md); }
.member-address__short-fields { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--dv-space-3); }
@media (max-width: 760px) { .member-address__short-fields { grid-template-columns: 1fr; } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
