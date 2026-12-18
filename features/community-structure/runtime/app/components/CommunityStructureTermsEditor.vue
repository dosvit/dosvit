<script setup lang="ts">
import type {
  CommunityStructureDictionary,
  CommunityStructureElectedTermWrite,
} from '@dosvit/contracts/community-structure'

const props = defineProps<{
  modelValue: readonly CommunityStructureElectedTermWrite[]
  parties: readonly CommunityStructureDictionary[]
  commissions: readonly CommunityStructureDictionary[]
}>()
const emit = defineEmits<{
  'update:modelValue': [value: CommunityStructureElectedTermWrite[]]
}>()

const roleOptions = [
  { label: 'Голова громади', value: 'community-head' },
  { label: 'Депутат / депутатка', value: 'deputy' },
]

const officeStatusOptions = [
  { label: 'Чинна', value: 'current' },
  { label: 'Завершена', value: 'former' },
]

function addTerm(): void {
  emit('update:modelValue', [
    ...props.modelValue,
    {
      role: 'deputy',
      title: 'Депутат громади',
      officeStatus: 'current',
      startsOn: null,
      endsOn: null,
      displayAfterEnd: false,
      convocation: null,
      districtNumber: null,
      districtAddresses: [],
      partyId: null,
      commissionId: null,
    },
  ])
}

function updateTerm(
  index: number,
  patch: Partial<CommunityStructureElectedTermWrite>,
): void {
  emit(
    'update:modelValue',
    props.modelValue.map((term, currentIndex) =>
      currentIndex === index ? { ...term, ...patch } : { ...term },
    ),
  )
}

function removeTerm(index: number): void {
  emit(
    'update:modelValue',
    props.modelValue.filter((_, currentIndex) => currentIndex !== index),
  )
}

function nullableText(value: unknown): string | null {
  const text = String(value ?? '').trim()
  return text || null
}

function updateRole(index: number, value: unknown): void {
  if (value !== 'community-head' && value !== 'deputy') {
    return
  }
  updateTerm(index, { role: value })
}

function updateOfficeStatus(index: number, value: unknown): void {
  if (value !== 'current' && value !== 'former') {
    return
  }
  updateTerm(index, { officeStatus: value })
}

function updateDistrictAddresses(index: number, value: unknown): void {
  updateTerm(index, {
    districtAddresses: String(value ?? '')
      .split('\n')
      .map((address) => address.trim())
      .filter(Boolean),
  })
}

function updateDictionary(
  index: number,
  field: 'partyId' | 'commissionId',
  value: unknown,
): void {
  updateTerm(index, { [field]: value === 'none' ? null : String(value) })
}
</script>

<template>
  <div class="term-editor">
    <article
      v-for="(term, index) in modelValue"
      :key="term.id ?? `new-${index}`"
    >
      <header>
        <strong>Каденція {{ index + 1 }}</strong>
        <UButton
          color="error"
          variant="ghost"
          size="sm"
          type="button"
          @click="removeTerm(index)"
        >
          Прибрати
        </UButton>
      </header>
      <div class="dv-grid term-editor__grid">
        <UFormField label="Роль">
          <USelect
            :model-value="term.role"
            :items="roleOptions"
            value-key="value"
            @update:model-value="updateRole(index, $event)"
          />
        </UFormField>
        <UFormField label="Назва посади">
          <UInput
            :model-value="term.title"
            maxlength="300"
            @update:model-value="
              updateTerm(index, { title: String($event) })
            "
          />
        </UFormField>
        <UFormField label="Статус каденції">
          <USelect
            :model-value="term.officeStatus"
            :items="officeStatusOptions"
            value-key="value"
            @update:model-value="updateOfficeStatus(index, $event)"
          />
        </UFormField>
        <UFormField label="Початок">
          <UInput
            :model-value="term.startsOn ?? ''"
            type="date"
            @update:model-value="
              updateTerm(index, { startsOn: nullableText($event) })
            "
          />
        </UFormField>
        <UFormField label="Завершення">
          <UInput
            :model-value="term.endsOn ?? ''"
            type="date"
            @update:model-value="
              updateTerm(index, { endsOn: nullableText($event) })
            "
          />
        </UFormField>
        <UFormField label="Скликання">
          <UInput
            :model-value="term.convocation ?? ''"
            maxlength="120"
            @update:model-value="
              updateTerm(index, { convocation: nullableText($event) })
            "
          />
        </UFormField>
        <UFormField label="Номер округу">
          <UInput
            :model-value="term.districtNumber ?? ''"
            type="number"
            min="0"
            @update:model-value="
              updateTerm(index, {
                districtNumber:
                  $event === '' || $event === null
                    ? null
                    : Number($event),
              })
            "
          />
        </UFormField>
        <UFormField label="Партія">
          <USelect
            :model-value="term.partyId ?? 'none'"
            :items="[
              { label: 'Не вказано', value: 'none' },
              ...parties.map((value) => ({
                label: value.title,
                value: value.id,
              })),
            ]"
            value-key="value"
            @update:model-value="updateDictionary(index, 'partyId', $event)"
          />
        </UFormField>
        <UFormField label="Комісія">
          <USelect
            :model-value="term.commissionId ?? 'none'"
            :items="[
              { label: 'Не вказано', value: 'none' },
              ...commissions.map((value) => ({
                label: value.title,
                value: value.id,
              })),
            ]"
            value-key="value"
            @update:model-value="
              updateDictionary(index, 'commissionId', $event)
            "
          />
        </UFormField>
        <UFormField
          label="Адреси округу"
          hint="Одна адреса в кожному рядку"
          class="term-editor__wide"
        >
          <UTextarea
            :model-value="term.districtAddresses.join('\n')"
            :rows="4"
            @update:model-value="updateDistrictAddresses(index, $event)"
          />
        </UFormField>
        <UFormField label="Після завершення">
          <USwitch
            :model-value="term.displayAfterEnd"
            label="Залишати у публічній структурі"
            @update:model-value="
              updateTerm(index, { displayAfterEnd: Boolean($event) })
            "
          />
        </UFormField>
      </div>
    </article>

    <UButton type="button" color="neutral" variant="soft" @click="addTerm">
      + Додати каденцію
    </UButton>
  </div>
</template>

<style scoped>
.term-editor {
  display: grid;
  gap: var(--dv-space-3);
}

.term-editor article {
  padding: var(--dv-space-4);
  background: var(--ui-bg-muted);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-sm);
}

.term-editor article header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--dv-space-4);
}

.term-editor__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-3);
}

.term-editor__wide {
  grid-column: 1 / -1;
}

@media (max-width: 680px) {
  .term-editor__grid {
    grid-template-columns: 1fr;
  }
}
</style>
