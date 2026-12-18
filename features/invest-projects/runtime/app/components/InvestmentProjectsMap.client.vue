<script setup lang="ts">
import type { DosvitMapMarker } from '@dosvit/map-ui/model'
import DosvitMap from '@dosvit/map-ui/vue'

defineOptions({ name: 'InvestmentProjectsMap' })

withDefaults(
  defineProps<{
    markers: readonly DosvitMapMarker[]
    activeKey?: string | null
    label?: string
    minHeight?: number
    tileUrl: string
    providerAttribution?: string
  }>(),
  {
    activeKey: null,
    label: 'Інтерактивна мапа інвестиційних проєктів',
    minHeight: 420,
    providerAttribution: '',
  },
)

const emit = defineEmits<{
  select: [key: string]
}>()
</script>

<template>
  <DosvitMap
    :markers="markers"
    :active-key="activeKey"
    :label="label"
    :min-height="minHeight"
    :tile-url="tileUrl"
    :provider-attribution="providerAttribution"
    @select="emit('select', $event)"
  />
</template>
