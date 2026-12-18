<script setup lang="ts">
import type { MemberPickerItem } from '@dosvit/contracts/member-profile'
import { onBeforeUnmount, ref, watch } from 'vue'

import { useMemberProfileClient } from '../../member-profile-client'

const props = withDefaults(
  defineProps<{
    modelValue: string | null
    label?: string
    disabled?: boolean
  }>(),
  {
    label: 'Мешканець громади',
    disabled: false,
  },
)
const emit = defineEmits<{
  'update:modelValue': [value: string | null]
  selected: [value: MemberPickerItem | null]
}>()

const client = useMemberProfileClient()
const query = ref('')
const items = ref<MemberPickerItem[]>([])
const selected = ref<MemberPickerItem | null>(null)
const loading = ref(false)
const open = ref(false)
const error = ref('')
let searchTimer: ReturnType<typeof setTimeout> | undefined
let searchVersion = 0

const search = async (): Promise<void> => {
  const version = ++searchVersion
  loading.value = true
  error.value = ''
  try {
    const result = await client.admin.search({
      query: query.value,
      page: 1,
      pageSize: 20,
    })
    if (version === searchVersion) items.value = result.items
  } catch {
    if (version === searchVersion) {
      items.value = []
      error.value = 'Не вдалося завантажити членів цієї громади.'
    }
  } finally {
    if (version === searchVersion) loading.value = false
  }
}

const scheduleSearch = (): void => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => void search(), 180)
}

const choose = (item: MemberPickerItem): void => {
  selected.value = item
  query.value = item.displayName
  open.value = false
  emit('update:modelValue', item.memberProfileId)
  emit('selected', item)
}

const clear = (): void => {
  selected.value = null
  query.value = ''
  emit('update:modelValue', null)
  emit('selected', null)
  open.value = true
  void search()
}

watch(query, () => {
  if (selected.value && query.value !== selected.value.displayName) {
    selected.value = null
    emit('update:modelValue', null)
    emit('selected', null)
  }
  if (open.value) scheduleSearch()
})

watch(
  () => props.modelValue,
  (value) => {
    if (value === null && selected.value !== null) selected.value = null
  },
)

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})
</script>

<template>
  <div class="member-picker">
    <label>
      <span>{{ label }}</span>
      <div class="member-picker__input">
        <UInput
          v-model="query"
          :disabled="disabled"
          placeholder="Почніть вводити ім’я, email або телефон"
          autocomplete="off"
          role="combobox"
          :aria-expanded="open"
          aria-controls="member-picker-results"
          @focus="open = true; void search()"
        />
        <UButton
          v-if="modelValue"
          type="button"
          color="neutral"
          variant="ghost"
          :disabled="disabled"
          aria-label="Очистити вибір"
          @click="clear"
        >
          Очистити
        </UButton>
      </div>
    </label>

    <div
      v-if="open"
      id="member-picker-results"
      class="member-picker__results"
      role="listbox"
    >
      <p v-if="loading">Шукаємо у вибраній громаді…</p>
      <p v-else-if="error" role="alert">{{ error }}</p>
      <p v-else-if="items.length === 0">Збігів не знайдено.</p>
      <button
        v-for="item in items"
        v-else
        :key="item.memberProfileId"
        type="button"
        role="option"
        :aria-selected="item.memberProfileId === modelValue"
        @click="choose(item)"
      >
        <strong>{{ item.displayName }}</strong>
        <span>{{ item.email ?? item.phone ?? 'Контакти не вказані' }}</span>
        <small v-if="item.missingFields.length > 0">
          Профіль заповнено частково
        </small>
        <small v-else>Профіль заповнено</small>
      </button>
    </div>
  </div>
</template>

<style scoped>
.member-picker { position: relative; display: grid; gap: var(--dv-space-2); }
.member-picker label,.member-picker label > span { display: grid; gap: var(--dv-space-2); }
.member-picker label > span { font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; letter-spacing: var(--dv-tracking-wide); }
.member-picker__input { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--dv-space-2); }
.member-picker__results { position: absolute; z-index: 30; inset: calc(100% + .25rem) 0 auto; max-height: 22rem; overflow-y: auto; padding: var(--dv-space-1); background: var(--ui-bg); border: var(--dv-border-width) solid var(--ui-border); box-shadow: var(--dv-shadow-lg); }
.member-picker__results > p { margin: 0; padding: var(--dv-space-3); color: var(--ui-text-muted); font-size: var(--dv-text-sm); }
.member-picker__results button { display: grid; width: 100%; gap: var(--dv-space-1); padding: var(--dv-space-3); text-align: left; color: inherit; background: transparent; border: 0; border-bottom: var(--dv-border-width) solid var(--ui-border); cursor: pointer; }
.member-picker__results button:hover,.member-picker__results button[aria-selected='true'] { background: var(--ui-bg-elevated); }
.member-picker__results span,.member-picker__results small { color: var(--ui-text-muted); font-size: var(--dv-text-xs); }
</style>
