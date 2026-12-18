<script setup lang="ts">
import 'leaflet/dist/leaflet.css'

import type {
  LayerGroup,
  Map as LeafletMap,
  Marker as LeafletMarker,
} from 'leaflet'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { DosvitMapMarker } from './model'

defineOptions({ name: 'DosvitMap' })

const props = withDefaults(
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
    label: 'Інтерактивна мапа громади',
    minHeight: 420,
    providerAttribution: '',
  },
)

const emit = defineEmits<{
  select: [key: string]
}>()

const container = ref<HTMLElement | null>(null)
const unavailableMessage = ref('')
const boundedMinHeight = computed(() =>
  Math.max(240, Math.min(760, props.minHeight)),
)

let leaflet: typeof import('leaflet') | null = null
let map: LeafletMap | null = null
let markerLayer: LayerGroup | null = null
const renderedMarkers = new Map<string, LeafletMarker>()

const makeMarkerIcon = (active: boolean) => {
  if (!leaflet) {
    throw new Error('Leaflet is not ready.')
  }
  return new leaflet.Icon.Default({
    className: active
      ? 'dosvit-map-marker dosvit-map-marker--active'
      : 'dosvit-map-marker',
  })
}

const makePopup = (marker: DosvitMapMarker): HTMLElement => {
  const popup = document.createElement('article')
  popup.className = 'dosvit-map-popup'

  const title = document.createElement('strong')
  title.textContent = marker.title
  popup.append(title)

  if (marker.detail) {
    const detail = document.createElement('span')
    detail.textContent = marker.detail
    popup.append(detail)
  }

  if (marker.href) {
    const link = document.createElement('a')
    link.href = marker.href
    link.textContent = marker.linkLabel ?? 'Відкрити'
    popup.append(link)
  }
  return popup
}

const focusActiveMarker = (openPopup = true): void => {
  if (!map || !leaflet) return
  for (const marker of props.markers) {
    const rendered = renderedMarkers.get(marker.key)
    if (!rendered) continue
    rendered.setIcon(makeMarkerIcon(marker.key === props.activeKey))
  }

  if (!props.activeKey) return
  const active = renderedMarkers.get(props.activeKey)
  if (!active) return
  map.panTo(active.getLatLng(), { animate: false })
  if (openPopup) active.openPopup()
}

const renderMarkers = (): void => {
  if (!map || !markerLayer || !leaflet) return
  markerLayer.clearLayers()
  renderedMarkers.clear()

  for (const marker of props.markers) {
    const rendered = leaflet
      .marker([marker.latitude, marker.longitude], {
        alt: marker.title,
        icon: makeMarkerIcon(marker.key === props.activeKey),
        keyboard: true,
        riseOnHover: true,
        title: marker.title,
      })
      .bindPopup(makePopup(marker), { maxWidth: 300, minWidth: 180 })
      .on('click', () => emit('select', marker.key))
      .addTo(markerLayer)
    renderedMarkers.set(marker.key, rendered)
  }

  const coordinates = props.markers.map(
    (marker) => [marker.latitude, marker.longitude] as [number, number],
  )
  if (coordinates.length === 1 && coordinates[0]) {
    map.setView(coordinates[0], 14, { animate: false })
  } else if (coordinates.length > 1) {
    map.fitBounds(coordinates, {
      animate: false,
      maxZoom: 15,
      padding: [34, 34],
    })
  }

  void nextTick(() => map?.invalidateSize({ animate: false }))
}

onMounted(async () => {
  if (!container.value || props.markers.length === 0) return
  try {
    leaflet = await import('leaflet')
    map = leaflet.map(container.value, {
      attributionControl: false,
      scrollWheelZoom: false,
      zoomControl: true,
    })
    markerLayer = leaflet.layerGroup().addTo(map)
    leaflet
      .tileLayer(props.tileUrl, {
        maxZoom: 19,
        minZoom: 3,
        noWrap: true,
      })
      .on('tileerror', () => {
        unavailableMessage.value =
          'Частина картографічної основи недоступна. Список адрес залишається доступним.'
      })
      .addTo(map)
    renderMarkers()
  } catch {
    unavailableMessage.value =
      'Інтерактивну мапу не вдалося завантажити. Скористайтеся адресою поруч із мапою.'
  }
})

watch(
  () => props.markers,
  () => renderMarkers(),
  { deep: true },
)
watch(
  () => props.activeKey,
  () => focusActiveMarker(),
)

onBeforeUnmount(() => {
  map?.remove()
  renderedMarkers.clear()
  markerLayer = null
  map = null
  leaflet = null
})
</script>

<template>
  <section
    class="dosvit-map"
    :style="{ '--dosvit-map-min-height': `${boundedMinHeight}px` }"
  >
    <div ref="container" class="dosvit-map__canvas" :aria-label="label" />
    <p v-if="unavailableMessage" class="dosvit-map__notice" role="status">
      {{ unavailableMessage }}
    </p>
    <footer class="dosvit-map__attribution">
      <span v-if="providerAttribution">{{ providerAttribution }} · </span>
      ©
      <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>
      ·
      <a href="https://www.openstreetmap.org/fixthemap">Повідомити про неточність</a>
    </footer>
  </section>
</template>

<style scoped>
.dosvit-map {
  position: relative;
  display: grid;
  min-width: 0;
  overflow: hidden;
  background: var(--dv-surface-sunken);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
}

.dosvit-map__canvas {
  z-index: 0;
  min-height: var(--dosvit-map-min-height);
  border-radius: var(--dv-radius-md);
}

.dosvit-map__notice {
  position: absolute;
  z-index: 600;
  top: var(--dv-space-3);
  right: var(--dv-space-3);
  max-width: min(360px, calc(100% - 24px));
  margin: 0;
  padding: var(--dv-space-2) var(--dv-space-3);
  background: var(--dv-surface);
  border-left: 4px solid var(--dv-warning);
  box-shadow: var(--dv-shadow-lg);
  font-size: var(--dv-text-sm);
}

.dosvit-map__attribution {
  padding: var(--dv-space-2) var(--dv-space-2);
  background: var(--ui-bg, var(--dv-surface));
  color: var(--ui-text-muted, var(--dv-text-muted));
  font-size: var(--dv-text-2xs);
  line-height: var(--dv-leading-snug);
  text-align: right;
}

.dosvit-map__attribution a {
  color: inherit;
}

.dosvit-map :deep(.dosvit-map-marker) {
  transition: filter var(--dv-duration-base) var(--dv-ease), transform var(--dv-duration-base) var(--dv-ease);
}

.dosvit-map :deep(.dosvit-map-marker--active),
.dosvit-map :deep(.dosvit-map-marker:focus) {
  filter: drop-shadow(0 0 4px color-mix(in oklab, var(--dv-neutral-950) 90%, transparent));
  transform: scale(1.14);
  transform-origin: 50% 100%;
}

.dosvit-map :deep(.dosvit-map-popup) {
  display: grid;
  gap: var(--dv-space-1);
  color: var(--dv-text);
  font-family: inherit;
  font-size: var(--dv-text-sm);
  line-height: var(--dv-leading-snug);
}
</style>
