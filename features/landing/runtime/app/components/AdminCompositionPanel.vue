<script setup lang="ts">
import { useRegisteredUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type {
  LandingAdminSection,
  LandingAdminShortcut,
  LandingContributionKey,
} from '@dosvit/contracts/landing'
import { computed, ref, watch } from 'vue'

import {
  landingContributionByKey,
  landingContributionDefinitions,
} from '../../../contributions'
import type { LandingSurfaceBindings } from '../../landing-surface'
import { useLandingClient } from '../../use-landing-client'

const props = defineProps<{
  shortcuts: readonly LandingAdminShortcut[]
  sections: readonly LandingAdminSection[]
  bindings: LandingSurfaceBindings
}>()
const emit = defineEmits<{ saved: [] }>()
const client = useLandingClient()
const shortcutKeys = ref<string[]>([])
const sectionKeys = ref<LandingContributionKey[]>([])
const saving = ref<'shortcuts' | 'sections' | null>(null)
const actionError = ref<string | null>(null)
const shortcutsDraft = useRegisteredUnsavedChanges(
  'landing-composition-shortcuts',
  shortcutKeys,
)
const sectionsDraft = useRegisteredUnsavedChanges(
  'landing-composition-sections',
  sectionKeys,
)

watch(
  () => [props.shortcuts, props.sections] as const,
  ([shortcuts, sections]) => {
    if (!shortcutsDraft.hasChanges.value) {
      shortcutKeys.value = shortcuts.map((item) => item.featureKey)
      shortcutsDraft.markSaved()
    }
    if (!sectionsDraft.hasChanges.value) {
      sectionKeys.value = sections.map((item) => item.contributionKey)
      sectionsDraft.markSaved()
    }
  },
  { immediate: true, deep: true },
)

const availableShortcuts = computed(() => {
  const entries = Object.values(props.bindings.shortcuts).filter(
    (entry) => entry.featureKey !== 'landing',
  )
  const knownKeys = new Set(entries.map((entry) => entry.featureKey))
  const retained = shortcutKeys.value
    .filter((key) => !knownKeys.has(key))
    .map((featureKey) => ({
      featureKey,
      label: featureKey,
      path: '',
      icon: null,
      isEnabled: false,
    }))
  return [...entries, ...retained].sort((left, right) =>
    left.label.localeCompare(right.label, 'uk'),
  )
})

const errorMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : 'Не вдалося зберегти склад сторінки.'

const saveShortcuts = async (): Promise<void> => {
  saving.value = 'shortcuts'
  actionError.value = null
  try {
    await client.admin.shortcuts.replace({
      featureKeys: [...shortcutKeys.value],
    })
    shortcutsDraft.markSaved()
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    saving.value = null
  }
}

const toggleSection = (key: LandingContributionKey): void => {
  const index = sectionKeys.value.indexOf(key)
  if (index >= 0) {
    sectionKeys.value.splice(index, 1)
    return
  }
  sectionKeys.value.push(key)
}

const moveSection = (index: number, direction: -1 | 1): void => {
  const destination = index + direction
  if (destination < 0 || destination >= sectionKeys.value.length) {
    return
  }
  const reordered = [...sectionKeys.value]
  const [key] = reordered.splice(index, 1)
  if (!key) {
    return
  }
  reordered.splice(destination, 0, key)
  sectionKeys.value = reordered
}

const saveSections = async (): Promise<void> => {
  saving.value = 'sections'
  actionError.value = null
  try {
    await client.admin.sections.replace({
      contributionKeys: [...sectionKeys.value],
    })
    sectionsDraft.markSaved()
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    saving.value = null
  }
}

const sectionOwnerEnabled = (key: LandingContributionKey): boolean => {
  const definition = landingContributionByKey.get(key)
  return definition
    ? props.bindings.shortcuts[definition.featureKey]?.isEnabled === true
    : false
}
</script>

<template>
  <section class="landing-admin-card">
    <header>
      <div>
        <p>Композиція</p>
        <h2>Плитки розділів</h2>
      </div>
      <strong>{{ shortcutKeys.length }} / 12</strong>
    </header>
    <p v-if="actionError" class="landing-admin-alert" role="alert">
      {{ actionError }}
    </p>
    <p v-if="shortcutKeys.length > 0 && shortcutKeys.length < 3" class="hint">
      Публічний блок приховано, доки немає щонайменше трьох доступних плиток.
    </p>
    <div class="landing-admin-options">
      <label v-for="entry in availableShortcuts" :key="entry.featureKey">
        <input
          v-model="shortcutKeys"
          type="checkbox"
          :value="entry.featureKey"
          :disabled="
            !shortcutKeys.includes(entry.featureKey) &&
            shortcutKeys.length >= 12
          "
        />
        <span>
          <strong>{{ entry.label }}</strong>
          <small>
            {{
              entry.isEnabled
                ? entry.featureKey
                : `${entry.featureKey} · збережено, але неактивне`
            }}
          </small>
        </span>
      </label>
    </div>
    <button
      type="button"
      :disabled="saving !== null"
      @click="saveShortcuts"
    >
      {{ saving === 'shortcuts' ? 'Зберігаємо…' : 'Зберегти плитки' }}
    </button>
  </section>

  <section class="landing-admin-card">
    <header>
      <div>
        <p>Композиція</p>
        <h2>Функціональні секції</h2>
      </div>
      <strong>{{ sectionKeys.length }} / 7</strong>
    </header>
    <div class="landing-admin-options">
      <label
        v-for="definition in landingContributionDefinitions"
        :key="definition.key"
      >
        <input
          type="checkbox"
          :checked="sectionKeys.includes(definition.key)"
          @change="toggleSection(definition.key)"
        />
        <span>
          <strong>{{ definition.label }}</strong>
          <small>
            {{ definition.key }}
            <em v-if="!sectionOwnerEnabled(definition.key)">
              · власник неактивний
            </em>
          </small>
        </span>
      </label>
    </div>
    <ol>
      <li v-for="(key, index) in sectionKeys" :key="key">
        <span>
          <strong>{{ landingContributionByKey.get(key)?.label ?? key }}</strong>
          <small>{{ key }}</small>
        </span>
        <div>
          <button
            type="button"
            aria-label="Перемістити вище"
            :disabled="index === 0"
            @click="moveSection(index, -1)"
          >
            <UIcon name="i-lucide-arrow-up" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Перемістити нижче"
            :disabled="index === sectionKeys.length - 1"
            @click="moveSection(index, 1)"
          >
            <UIcon name="i-lucide-arrow-down" aria-hidden="true" />
          </button>
        </div>
      </li>
    </ol>
    <button
      type="button"
      :disabled="saving !== null"
      @click="saveSections"
    >
      {{ saving === 'sections' ? 'Зберігаємо…' : 'Зберегти секції' }}
    </button>
  </section>
</template>

<style scoped>
/* The two cards share a row; the shorter one keeps its rows at the top
   instead of spreading them over the height it is stretched to. */
.landing-admin-card {
  display: grid;
  align-content: start;
  gap: var(--dv-space-5);
  padding: var(--dv-space-6);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

header {
  display: flex;
  align-items: end;
  justify-content: space-between;
}

header p,
header h2 {
  margin: 0;
}

header p {
  margin-bottom: var(--dv-space-1);
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

header strong {
  color: var(--dv-text-muted);
}

.landing-admin-alert,
.hint {
  padding: var(--dv-space-3) var(--dv-space-4);
  margin: 0;
  border-left: 4px solid var(--dv-accent);
  color: var(--dv-text);
  background: var(--dv-accent-soft);
}

.hint {
  border-color: var(--dv-warning);
  color: var(--dv-text);
  background: var(--dv-warning-soft);
}

.landing-admin-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-2);
}

.landing-admin-options label {
  display: flex;
  gap: var(--dv-space-2);
  align-items: start;
  padding: var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
}

.landing-admin-options input {
  width: 18px;
  height: 18px;
}

.landing-admin-options span,
ol li > span {
  display: grid;
  gap: var(--dv-space-1);
}

small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

small em {
  color: var(--dv-text);
  font-style: normal;
}

ol {
  padding: 0;
  margin: 0;
  list-style: none;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

ol li {
  display: flex;
  gap: var(--dv-space-5);
  align-items: center;
  justify-content: space-between;
  padding: var(--dv-space-3) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

ol li > div {
  display: flex;
  gap: var(--dv-space-1);
}

button {
  width: fit-content;
  padding: var(--dv-space-2) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-accent);
  color: var(--dv-accent-contrast);
  font-weight: var(--dv-weight-bold);
  background: var(--dv-accent);
  cursor: pointer;
}

ol button {
  padding: var(--dv-space-2) var(--dv-space-2);
  color: var(--dv-text);
  background: transparent;
}

button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

@media (max-width: 720px) {
  .landing-admin-options {
    grid-template-columns: 1fr;
  }
}
</style>
