<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { computed } from 'vue'

import { petitionProgress } from '../../petitions-view'

const props = defineProps<{
  readonly signed: number
  readonly required: number
  readonly compact?: boolean
}>()

const requiredSignatureForms = {
  one: 'підпису',
  few: 'підписів',
  many: 'підписів',
} as const

const percentage = computed(() =>
  petitionProgress(props.signed, props.required),
)
</script>

<template>
  <div class="dv-progress" :class="{ 'is-compact': compact }">
    <div class="dv-progress__figures">
      <strong class="dv-progress__value">{{ signed.toLocaleString('uk-UA') }}</strong>
      <span class="dv-progress__label">
        з {{ required.toLocaleString('uk-UA') }}
        {{ ukrainianPlural(required, requiredSignatureForms) }}
      </span>
      <b class="dv-progress__percent">{{ percentage }}%</b>
    </div>
    <div
      class="dv-progress__track"
      role="progressbar"
      :aria-valuenow="signed"
      aria-valuemin="0"
      :aria-valuemax="required"
      :aria-label="`${signed} з ${required} ${ukrainianPlural(required, requiredSignatureForms)}`"
    >
      <i class="dv-progress__bar" :style="{ width: `${percentage}%` }" />
    </div>
  </div>
</template>

