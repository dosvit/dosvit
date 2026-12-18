<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import { useAsyncData } from 'nuxt/app'
import { ref } from 'vue'

import { useEnterprisesRegistryClient } from '../../use-enterprises-registry-client'

const client = useEnterprisesRegistryClient()
const { data, error, refresh } = await useAsyncData(
  'enterprises-registry-admin-dictionaries',
  async () => {
    const [sectors, ownershipTypes] = await Promise.all([
      client.dictionaries.sectors.list({}),
      client.dictionaries.ownershipTypes.list({}),
    ])
    return { sectors, ownershipTypes }
  },
)

const sectors = ref(
  (data.value?.sectors ?? []).map((sector) => ({ ...sector })),
)
const ownershipTypes = ref(
  (data.value?.ownershipTypes ?? []).map((ownership) => ({
    ...ownership,
  })),
)
const newSectorTitle = ref('')
const newSectorColor = ref('#DE2329')
const newOwnershipTitle = ref('')
const savingKey = ref('')
const saveError = ref('')

const changedRowKeys = (): readonly string[] => {
  const savedSectors = new Map(
    (data.value?.sectors ?? []).map((sector) => [sector.id, sector]),
  )
  const savedOwnershipTypes = new Map(
    (data.value?.ownershipTypes ?? []).map((ownership) => [
      ownership.id,
      ownership,
    ]),
  )
  return [
    ...sectors.value
      .filter((sector) => {
        const saved = savedSectors.get(sector.id)
        return (
          !saved || sector.title !== saved.title || sector.color !== saved.color
        )
      })
      .map((sector) => `sector:${sector.id}`),
    ...ownershipTypes.value
      .filter((ownership) => {
        const saved = savedOwnershipTypes.get(ownership.id)
        return !saved || ownership.title !== saved.title
      })
      .map((ownership) => `ownership:${ownership.id}`),
  ]
}

const drafts = useUnsavedChangesRegistry()
drafts.register('enterprise-dictionary-rows', changedRowKeys)
drafts.register('enterprise-sector-create', () => ({
  title: newSectorTitle.value,
  color: newSectorColor.value,
}))
drafts.register('enterprise-ownership-create', newOwnershipTitle)

async function refreshDictionaries(savedKey?: string): Promise<void> {
  const dirtyKeys = new Set(changedRowKeys())
  const preservedSectors = new Map(
    sectors.value
      .filter(
        (sector) =>
          `sector:${sector.id}` !== savedKey &&
          dirtyKeys.has(`sector:${sector.id}`),
      )
      .map((sector) => [sector.id, sector]),
  )
  const preservedOwnershipTypes = new Map(
    ownershipTypes.value
      .filter(
        (ownership) =>
          `ownership:${ownership.id}` !== savedKey &&
          dirtyKeys.has(`ownership:${ownership.id}`),
      )
      .map((ownership) => [ownership.id, ownership]),
  )
  await refresh()
  sectors.value = (data.value?.sectors ?? []).map(
    (sector) => preservedSectors.get(sector.id) ?? { ...sector },
  )
  ownershipTypes.value = (data.value?.ownershipTypes ?? []).map(
    (ownership) =>
      preservedOwnershipTypes.get(ownership.id) ?? { ...ownership },
  )
}

async function createSector(): Promise<void> {
  const title = newSectorTitle.value.trim()
  if (!title) {
    return
  }
  savingKey.value = 'sector:new'
  saveError.value = ''
  try {
    await client.dictionaries.sectors.create({
      title,
      color: newSectorColor.value,
    })
    newSectorTitle.value = ''
    drafts.markSaved('enterprise-sector-create')
    await refreshDictionaries()
  } catch {
    saveError.value =
      'Галузь не створено. Назва має бути унікальною, колір — у форматі #RRGGBB.'
  } finally {
    savingKey.value = ''
  }
}

async function saveSector(index: number): Promise<void> {
  const sector = sectors.value[index]
  if (!sector) {
    return
  }
  savingKey.value = `sector:${sector.id}`
  saveError.value = ''
  try {
    await client.dictionaries.sectors.update({
      id: sector.id,
      value: { title: sector.title, color: sector.color },
    })
    await refreshDictionaries(`sector:${sector.id}`)
  } catch {
    saveError.value =
      'Галузь не збережено. Перевірте унікальність назви та колір.'
  } finally {
    savingKey.value = ''
  }
}

async function toggleSector(index: number): Promise<void> {
  const sector = sectors.value[index]
  if (!sector) {
    return
  }
  savingKey.value = `sector:${sector.id}`
  saveError.value = ''
  try {
    await client.dictionaries.sectors.setState({
      id: sector.id,
      isActive: !sector.isActive,
    })
    await refreshDictionaries()
  } catch {
    saveError.value = 'Стан галузі не змінено.'
  } finally {
    savingKey.value = ''
  }
}

async function moveSector(index: number, offset: -1 | 1): Promise<void> {
  const nextIndex = index + offset
  if (nextIndex < 0 || nextIndex >= sectors.value.length) {
    return
  }
  const ordered = [...sectors.value]
  const current = ordered[index]
  const adjacent = ordered[nextIndex]
  if (!current || !adjacent) {
    return
  }
  ordered[index] = adjacent
  ordered[nextIndex] = current
  savingKey.value = 'sector:order'
  saveError.value = ''
  try {
    await client.dictionaries.sectors.reorder({
      orderedIds: ordered.map((sector) => sector.id),
    })
    await refreshDictionaries()
  } catch {
    saveError.value = 'Порядок галузей не збережено.'
  } finally {
    savingKey.value = ''
  }
}

async function createOwnershipType(): Promise<void> {
  const title = newOwnershipTitle.value.trim()
  if (!title) {
    return
  }
  savingKey.value = 'ownership:new'
  saveError.value = ''
  try {
    await client.dictionaries.ownershipTypes.create({ title })
    newOwnershipTitle.value = ''
    drafts.markSaved('enterprise-ownership-create')
    await refreshDictionaries()
  } catch {
    saveError.value = 'Форму власності не створено. Назва має бути унікальною.'
  } finally {
    savingKey.value = ''
  }
}

async function saveOwnershipType(index: number): Promise<void> {
  const ownership = ownershipTypes.value[index]
  if (!ownership) {
    return
  }
  savingKey.value = `ownership:${ownership.id}`
  saveError.value = ''
  try {
    await client.dictionaries.ownershipTypes.update({
      id: ownership.id,
      value: { title: ownership.title },
    })
    await refreshDictionaries(`ownership:${ownership.id}`)
  } catch {
    saveError.value =
      'Форму власності не збережено. Перевірте унікальність назви.'
  } finally {
    savingKey.value = ''
  }
}

async function toggleOwnershipType(index: number): Promise<void> {
  const ownership = ownershipTypes.value[index]
  if (!ownership) {
    return
  }
  savingKey.value = `ownership:${ownership.id}`
  saveError.value = ''
  try {
    await client.dictionaries.ownershipTypes.setState({
      id: ownership.id,
      isActive: !ownership.isActive,
    })
    await refreshDictionaries()
  } catch {
    saveError.value = 'Стан форми власності не змінено.'
  } finally {
    savingKey.value = ''
  }
}

async function moveOwnershipType(index: number, offset: -1 | 1): Promise<void> {
  const nextIndex = index + offset
  if (nextIndex < 0 || nextIndex >= ownershipTypes.value.length) {
    return
  }
  const ordered = [...ownershipTypes.value]
  const current = ordered[index]
  const adjacent = ordered[nextIndex]
  if (!current || !adjacent) {
    return
  }
  ordered[index] = adjacent
  ordered[nextIndex] = current
  savingKey.value = 'ownership:order'
  saveError.value = ''
  try {
    await client.dictionaries.ownershipTypes.reorder({
      orderedIds: ordered.map((ownership) => ownership.id),
    })
    await refreshDictionaries()
  } catch {
    saveError.value = 'Порядок форм власності не збережено.'
  } finally {
    savingKey.value = ''
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy enterprise-dictionaries">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Підприємства / довідники</p>
        <h1 class="dv-page-header__title">Галузі та власність</h1>
        <span class="dv-page-header__lead">
          Неактивні значення лишаються в історичних записах, але не доступні
          для нових призначень.
        </span>
      </div>
      <UButton to="/enterprises" color="neutral" variant="ghost" leading-icon="i-lucide-arrow-left">
        До підприємств
      </UButton>
    </header>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      title="Довідники недоступні"
      description="Не вдалося завантажити галузі та форми власності."
    />
    <UAlert
      v-if="saveError"
      color="error"
      variant="subtle"
      title="Зміни не збережено"
      :description="saveError"
    />

    <div v-if="!error" class="enterprise-dictionaries__grid">
      <UCard>
        <template #header>
          <div class="dictionary-heading">
            <div>
              <span>01</span>
              <h2>Галузі</h2>
            </div>
            <small>Колір використовується як публічний маркер.</small>
          </div>
        </template>

        <form class="dictionary-create" @submit.prevent="createSector">
          <UFormField label="Нова галузь">
            <UInput
              v-model="newSectorTitle"
              placeholder="Наприклад, водопостачання"
              maxlength="200"
            />
          </UFormField>
          <UFormField label="Колір">
            <UInput v-model="newSectorColor" maxlength="7" />
          </UFormField>
          <UButton type="submit" :loading="savingKey === 'sector:new'">
            Додати
          </UButton>
        </form>

        <div class="dictionary-list">
          <article
            v-for="(sector, index) in sectors"
            :key="sector.id"
            :class="{ inactive: !sector.isActive }"
          >
            <span
              class="dictionary-color"
              :style="{ background: sector.color ?? '#9ca3af' }"
              aria-hidden="true"
            />
            <div class="dictionary-fields">
              <UInput
                v-model="sector.title"
                :aria-label="`Назва галузі: ${sector.title}`"
                maxlength="200"
              />
              <UInput
                v-model="sector.color"
                :aria-label="`Колір галузі: ${sector.title}`"
                maxlength="7"
              />
            </div>
            <div class="dictionary-actions">
              <UButton
                aria-label="Перемістити галузь вище"
                color="neutral"
                icon="i-lucide-arrow-up"
                variant="ghost"
                size="xs"
                :disabled="index === 0"
                @click="moveSector(index, -1)"
              />
              <UButton
                aria-label="Перемістити галузь нижче"
                color="neutral"
                icon="i-lucide-arrow-down"
                variant="ghost"
                size="xs"
                :disabled="index === sectors.length - 1"
                @click="moveSector(index, 1)"
              />
              <UButton
                color="neutral"
                variant="soft"
                size="xs"
                :loading="savingKey === `sector:${sector.id}`"
                @click="saveSector(index)"
              >
                Зберегти
              </UButton>
              <UButton
                :color="sector.isActive ? 'warning' : 'success'"
                variant="ghost"
                size="xs"
                :loading="savingKey === `sector:${sector.id}`"
                @click="toggleSector(index)"
              >
                {{ sector.isActive ? 'Вимкнути' : 'Увімкнути' }}
              </UButton>
            </div>
          </article>
        </div>
      </UCard>

      <UCard>
        <template #header>
          <div class="dictionary-heading">
            <div>
              <span>02</span>
              <h2>Форми власності громади</h2>
            </div>
            <small>
              Це налаштовуваний довідник, не класифікація майна.
            </small>
          </div>
        </template>

        <form
          class="dictionary-create dictionary-create--ownership"
          @submit.prevent="createOwnershipType"
        >
          <UFormField label="Нова форма власності">
            <UInput
              v-model="newOwnershipTitle"
              placeholder="Наприклад, власність громади"
              maxlength="200"
            />
          </UFormField>
          <UButton
            type="submit"
            :loading="savingKey === 'ownership:new'"
          >
            Додати
          </UButton>
        </form>

        <div class="dictionary-list">
          <article
            v-for="(ownership, index) in ownershipTypes"
            :key="ownership.id"
            :class="{ inactive: !ownership.isActive }"
          >
            <span class="dictionary-number">
              {{ String(index + 1).padStart(2, '0') }}
            </span>
            <div class="dictionary-fields">
              <UInput
                v-model="ownership.title"
                :aria-label="`Назва форми власності: ${ownership.title}`"
                maxlength="200"
              />
            </div>
            <div class="dictionary-actions">
              <UButton
                aria-label="Перемістити форму власності вище"
                color="neutral"
                icon="i-lucide-arrow-up"
                variant="ghost"
                size="xs"
                :disabled="index === 0"
                @click="moveOwnershipType(index, -1)"
              />
              <UButton
                aria-label="Перемістити форму власності нижче"
                color="neutral"
                icon="i-lucide-arrow-down"
                variant="ghost"
                size="xs"
                :disabled="index === ownershipTypes.length - 1"
                @click="moveOwnershipType(index, 1)"
              />
              <UButton
                color="neutral"
                variant="soft"
                size="xs"
                :loading="savingKey === `ownership:${ownership.id}`"
                @click="saveOwnershipType(index)"
              >
                Зберегти
              </UButton>
              <UButton
                :color="ownership.isActive ? 'warning' : 'success'"
                variant="ghost"
                size="xs"
                :loading="savingKey === `ownership:${ownership.id}`"
                @click="toggleOwnershipType(index)"
              >
                {{ ownership.isActive ? 'Вимкнути' : 'Увімкнути' }}
              </UButton>
            </div>
          </article>
        </div>
      </UCard>
    </div>
  </main>
</template>

<style scoped>
/*
 * The two dictionaries stack. Side by side each card was about 330px wide,
 * narrower than a row's own name, colour and action cells, so inputs ran out
 * of the card and the actions were painted over the names.
 */
.enterprise-dictionaries__grid {
  display: grid;
  gap: var(--dv-space-5);
}

.dictionary-heading {
  display: flex;
  gap: var(--dv-space-5);
  align-items: end;
  justify-content: space-between;
}

.dictionary-heading > div {
  display: flex;
  gap: var(--dv-space-3);
  align-items: baseline;
}

.dictionary-heading span {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.dictionary-heading h2 {
  margin: 0;
  font-size: var(--dv-text-2xl);
}

.dictionary-heading small {
  max-width: 32rem;
  color: var(--ui-text-muted);
  text-align: right;
}

.dictionary-create {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 150px auto;
  gap: var(--dv-space-3);
  align-items: end;
  padding-bottom: var(--dv-space-6);
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

.dictionary-create--ownership {
  grid-template-columns: minmax(0, 1fr) auto;
}

.dictionary-list article {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr) auto;
  gap: var(--dv-space-3);
  align-items: center;
  padding: var(--dv-space-4) 0;
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

.dictionary-list article:last-child {
  border-bottom: 0;
}

.dictionary-list article.inactive {
  padding-inline: var(--dv-space-3);
  background: var(--dv-surface-sunken);
  box-shadow: inset 3px 0 var(--dv-text-muted);
}

.dictionary-color {
  width: 12px;
  height: 42px;
  border-radius: var(--dv-radius-xs);
}

.dictionary-number {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.dictionary-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 130px;
  gap: var(--dv-space-2);
  min-width: 0;
}

.dictionary-list article:has(.dictionary-number) .dictionary-fields {
  grid-template-columns: 1fr;
}

.dictionary-actions {
  display: flex;
  gap: var(--dv-space-1);
}

@media (max-width: 780px) {
  .enterprise-dictionaries__heading,
  .dictionary-heading {
    display: block;
  }



  .dictionary-heading small {
    display: block;
    margin-top: var(--dv-space-2);
    text-align: left;
  }

  .dictionary-create {
    grid-template-columns: 1fr;
  }

  .dictionary-list article {
    grid-template-columns: 18px minmax(0, 1fr);
  }

  .dictionary-fields {
    grid-template-columns: 1fr;
  }

  .dictionary-actions {
    grid-column: 2;
    flex-wrap: wrap;
  }
}
</style>
