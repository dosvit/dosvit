<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import type {
  CommunityStructureDictionary,
  CommunityStructureDictionaryKind,
} from '@dosvit/contracts/community-structure'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { communityStructureFeatureDefinition } from '../../../definition'
import { useCommunityStructureClient } from '../../use-community-structure-client'

const client = useCommunityStructureClient()
const { data, error, refresh } = await useAsyncData(
  'community-structure-dictionaries',
  async () => {
    const [parties, commissions] = await Promise.all([
      client.admin.dictionaries.list({ kind: 'party' }),
      client.admin.dictionaries.list({ kind: 'commission' }),
    ])
    return { parties, commissions }
  },
)

const drafts = reactive<Record<string, string>>({})
const newTitles = reactive<Record<CommunityStructureDictionaryKind, string>>({
  party: '',
  commission: '',
})
const busyId = ref<string | null>(null)
const mutationError = ref('')
const unsaved = useUnsavedChangesRegistry()
unsaved.register('community-party-create', () => newTitles.party)
unsaved.register('community-commission-create', () => newTitles.commission)
unsaved.register('community-dictionary-edits', () =>
  Object.entries(drafts).sort(([left], [right]) => left.localeCompare(right)),
)

const sections = computed(() => [
  {
    kind: 'party' as const,
    eyebrow: 'Партії',
    title: 'Політичні партії',
    description: 'Використовуються у виборних каденціях депутатів.',
    values: data.value?.parties ?? [],
    placeholder: 'Назва партії',
  },
  {
    kind: 'commission' as const,
    eyebrow: 'Комісії',
    title: 'Постійні та інші комісії',
    description: 'Прив’язуються до каденції без дублювання назви.',
    values: data.value?.commissions ?? [],
    placeholder: 'Назва комісії',
  },
])

function valueTitle(value: CommunityStructureDictionary): string {
  return drafts[value.id] ?? value.title
}

async function create(kind: CommunityStructureDictionaryKind): Promise<void> {
  const title = newTitles[kind].trim()
  if (!title) return
  mutationError.value = ''
  busyId.value = `new:${kind}`
  try {
    await client.admin.dictionaries.create({ kind, value: { title } })
    newTitles[kind] = ''
    unsaved.markSaved(`community-${kind}-create`)
    await refresh()
  } catch {
    mutationError.value =
      'Не вдалося створити запис. Назва має бути унікальною.'
  } finally {
    busyId.value = null
  }
}

async function update(
  kind: CommunityStructureDictionaryKind,
  value: CommunityStructureDictionary,
): Promise<void> {
  const title = valueTitle(value).trim()
  if (!title || title === value.title) return
  mutationError.value = ''
  busyId.value = value.id
  try {
    await client.admin.dictionaries.update({
      kind,
      id: value.id,
      value: { title },
    })
    delete drafts[value.id]
    await refresh()
  } catch {
    mutationError.value = 'Не вдалося оновити запис. Назва має бути унікальною.'
  } finally {
    busyId.value = null
  }
}

async function remove(
  kind: CommunityStructureDictionaryKind,
  value: CommunityStructureDictionary,
): Promise<void> {
  if (!globalThis.confirm(`Видалити «${value.title}»?`)) return
  mutationError.value = ''
  busyId.value = value.id
  try {
    await client.admin.dictionaries.remove({ kind, id: value.id })
    delete drafts[value.id]
    await refresh()
  } catch {
    mutationError.value =
      'Запис не видалено. Спочатку приберіть його з усіх виборних каденцій.'
  } finally {
    busyId.value = null
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy dictionaries-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ communityStructureFeatureDefinition.label }} · Довідники</p>
        <h1 class="dv-page-header__title">Партії та комісії</h1>
        <span class="dv-page-header__lead">Керовані довідники для виборних каденцій.</span>
      </div>
      <UButton to="/community-structure" color="neutral" variant="ghost" leading-icon="i-lucide-arrow-left">
        До структури
      </UButton>
    </header>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      title="Довідники недоступні"
      description="Перевірте право читання модуля й повторіть."
    />
    <UAlert
      v-else-if="mutationError"
      color="error"
      variant="subtle"
      title="Зміну не виконано"
      :description="mutationError"
    />

    <section v-for="section in sections" :key="section.kind">
      <div class="section-copy">
        <b>{{ section.eyebrow }}</b>
        <h2>{{ section.title }}</h2>
        <p>{{ section.description }}</p>
      </div>
      <UCard>
        <form class="create-row" @submit.prevent="create(section.kind)">
          <UInput
            v-model="newTitles[section.kind]"
            :aria-label="section.placeholder"
            :placeholder="section.placeholder"
            maxlength="300"
          />
          <UButton
            type="submit"
            :loading="busyId === `new:${section.kind}`"
          >
            Додати
          </UButton>
        </form>
        <div class="dictionary-list">
          <div v-for="value in section.values" :key="value.id">
            <UInput
              :model-value="valueTitle(value)"
              :aria-label="`${section.title}: ${value.title}`"
              maxlength="300"
              @update:model-value="drafts[value.id] = String($event)"
            />
            <UButton
              type="button"
              color="neutral"
              variant="soft"
              :loading="busyId === value.id"
              :disabled="valueTitle(value).trim() === value.title"
              @click="update(section.kind, value)"
            >
              Зберегти
            </UButton>
            <UButton
              type="button"
              color="error"
              variant="ghost"
              :disabled="busyId !== null"
              @click="remove(section.kind, value)"
            >
              Видалити
            </UButton>
          </div>
          <p v-if="section.values.length === 0">Записів ще немає.</p>
        </div>
      </UCard>
    </section>
  </main>
</template>

<style scoped>

header {
  display: flex;
  gap: var(--dv-space-6);
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: var(--dv-space-8);
}

header p,
.section-copy b {
  margin: 0 0 var(--dv-space-2);
  color: var(--ui-primary);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

header h1,
.section-copy h2,
.section-copy p {
  margin: 0;
}

header h1 {
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

header span,
.section-copy p,
.dictionary-list > p {
  color: var(--ui-text-muted);
}

header span {
  display: block;
  margin-top: var(--dv-space-2);
}

section {
  display: grid;
  grid-template-columns: minmax(220px, 0.7fr) minmax(0, 1.5fr);
  gap: var(--dv-space-12);
  padding: var(--dv-space-8) 0;
}

section + section {
  border-top: var(--dv-border-width) solid var(--ui-border);
}

.section-copy p {
  margin-top: var(--dv-space-2);
  font-size: var(--dv-text-sm);
  line-height: var(--dv-leading-normal);
}

.create-row,
.dictionary-list > div {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: var(--dv-space-2);
}

.create-row {
  grid-template-columns: minmax(0, 1fr) auto;
  padding-bottom: var(--dv-space-4);
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

.dictionary-list {
  display: grid;
  gap: var(--dv-space-2);
  margin-top: var(--dv-space-4);
}

@media (max-width: 720px) {
  header,
  section {
    grid-template-columns: 1fr;
    flex-direction: column;
  }

  .dictionary-list > div {
    grid-template-columns: 1fr 1fr;
  }

  .dictionary-list > div > :first-child {
    grid-column: 1 / -1;
  }
}
</style>
