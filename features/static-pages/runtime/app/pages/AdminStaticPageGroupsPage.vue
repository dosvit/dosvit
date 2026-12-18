<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import {
  type StaticPageGroup,
  type StaticPageGroupWrite,
  staticPageGroupWriteSchema,
} from '@dosvit/contracts/static-pages'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { staticPagesFeatureDefinition } from '../../../definition'
import { useStaticPagesClient } from '../../use-static-pages-client'

const client = useStaticPagesClient()
const groupForms = {
  one: 'група',
  few: 'групи',
  many: 'груп',
} as const
const {
  data: groups,
  error: loadError,
  pending,
  refresh,
} = await useAsyncData('static-pages-admin-group-management', () =>
  client.groups.list({}),
)

const editingId = ref<string | null>(null)
const draft = reactive<StaticPageGroupWrite>({
  slug: '',
  title: '',
  menuIcon: null,
  isActive: true,
})
const validationMessages = ref<string[]>([])
const mutationError = ref('')
const saving = ref(false)
const isEditing = computed(() => editingId.value !== null)
const { markSaved } = useUnsavedChanges(draft)
markSaved()

const resetForm = (): void => {
  editingId.value = null
  Object.assign(draft, {
    slug: '',
    title: '',
    menuIcon: null,
    isActive: true,
  })
  validationMessages.value = []
  mutationError.value = ''
  markSaved()
}

const editGroup = (group: StaticPageGroup): void => {
  editingId.value = group.id
  Object.assign(draft, {
    slug: group.slug,
    title: group.title,
    menuIcon: group.menuIcon,
    isActive: group.isActive,
  })
  validationMessages.value = []
  mutationError.value = ''
  markSaved()
}

const saveGroup = async (): Promise<void> => {
  validationMessages.value = []
  mutationError.value = ''
  const parsed = staticPageGroupWriteSchema.safeParse(draft)
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map((issue) => issue.message)
    return
  }

  saving.value = true
  try {
    if (editingId.value) {
      await client.groups.update({ id: editingId.value, ...parsed.data })
    } else {
      await client.groups.create(parsed.data)
    }
    await refresh()
    resetForm()
  } catch {
    mutationError.value =
      'Не вдалося зберегти групу. Перевірте права та унікальність slug.'
  } finally {
    saving.value = false
  }
}

const moveGroup = async (groupId: string, direction: -1 | 1): Promise<void> => {
  const ordered = [...(groups.value ?? [])]
  const index = ordered.findIndex((group) => group.id === groupId)
  const targetIndex = index + direction
  if (index < 0 || targetIndex < 0 || targetIndex >= ordered.length) {
    return
  }

  const current = ordered[index]
  const target = ordered[targetIndex]
  if (!current || !target) {
    return
  }
  ordered[index] = target
  ordered[targetIndex] = current
  mutationError.value = ''
  try {
    await client.groups.reorder({
      orderedIds: ordered.map((group) => group.id),
    })
    await refresh()
  } catch {
    mutationError.value =
      'Порядок змінився в іншій сесії. Оновіть сторінку й повторіть.'
  }
}

const removeGroup = async (group: StaticPageGroup): Promise<void> => {
  const confirmed = globalThis.confirm(
    `Видалити групу «${group.title}»? Її сторінки залишаться без групи, а опубліковані сторінки стануть видимими у верхньому рівні розділу.`,
  )
  if (!confirmed) {
    return
  }

  mutationError.value = ''
  try {
    await client.groups.remove({ id: group.id })
    if (editingId.value === group.id) {
      resetForm()
    }
    await refresh()
  } catch {
    mutationError.value = 'Не вдалося видалити групу.'
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy group-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ staticPagesFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">Групи сторінок</h1>
        <span class="dv-page-header__lead">
          Групи визначають порядок розділів і видимість дочірніх матеріалів.
        </span>
      </div>
      <UButton
        to="/static-pages"
        color="neutral"
        variant="ghost"
        leading-icon="i-lucide-arrow-left"
      >
        До сторінок
      </UButton>
    </header>

    <UAlert
      v-if="loadError"
      color="error"
      variant="subtle"
      title="Групи недоступні"
      description="Не вдалося завантажити словник груп."
    />
    <UAlert
      v-else-if="mutationError"
      color="error"
      variant="subtle"
      title="Зміну не виконано"
      :description="mutationError"
    />

    <div class="dv-layout is-rail-start group-admin__layout">
      <UCard class="dv-form group-admin__form">
        <template #header>
          <div>
            <small>{{ isEditing ? 'Редагування' : 'Нова група' }}</small>
            <h2>
              {{ isEditing ? 'Оновити групу' : 'Створити групу' }}
            </h2>
          </div>
        </template>

        <form @submit.prevent="saveGroup">
          <UFormField label="Назва" required>
            <UInput v-model="draft.title" maxlength="200" />
          </UFormField>
          <UFormField
            label="Slug"
            hint="Стабільна частина публічної адреси"
            required
          >
            <UInput
              v-model="draft.slug"
              maxlength="120"
              placeholder="administratyvni-posluhy"
            />
          </UFormField>
          <UFormField label="Іконка меню">
            <UInput
              :model-value="draft.menuIcon ?? ''"
              maxlength="80"
              placeholder="landmark"
              @update:model-value="
                draft.menuIcon = String($event).trim() || null
              "
            />
          </UFormField>
          <UFormField label="Публічна видимість">
            <USwitch v-model="draft.isActive" label="Група активна" />
          </UFormField>

          <UAlert
            v-if="validationMessages.length > 0"
            color="warning"
            variant="subtle"
            title="Перевірте поля"
            :description="validationMessages.join(' ')"
          />

          <div class="group-admin__form-actions">
            <UButton
              v-if="isEditing"
              type="button"
              color="neutral"
              variant="ghost"
              @click="resetForm"
            >
              Скасувати
            </UButton>
            <UButton type="submit" :loading="saving">
              {{ isEditing ? 'Зберегти' : 'Додати групу' }}
            </UButton>
          </div>
        </form>
      </UCard>

      <UCard class="group-admin__list">
        <template #header>
          <div class="group-admin__list-heading">
            <div>
              <small>Публічний порядок</small>
              <h2>
                {{ groups?.length ?? 0 }}
                {{ ukrainianPlural(groups?.length ?? 0, groupForms) }}
              </h2>
            </div>
            <span>Змінюйте порядок кнопками зі стрілками.</span>
          </div>
        </template>

        <div v-if="pending && !groups" class="dv-skeleton-stack">
          <USkeleton v-for="row in 3" :key="row" />
        </div>
        <ol v-else-if="groups?.length">
          <li v-for="(group, index) in groups" :key="group.id">
            <span class="group-admin__order">
              {{ String(index + 1).padStart(2, '0') }}
            </span>
            <div class="group-admin__identity">
              <strong>{{ group.title }}</strong>
              <small>/useful-info/group/{{ group.slug }}</small>
            </div>
            <UBadge
              :color="group.isActive ? 'success' : 'neutral'"
              variant="subtle"
            >
              {{ group.isActive ? 'Активна' : 'Неактивна' }}
            </UBadge>
            <div class="dv-actions group-admin__row-actions">
              <UButton
                color="neutral"
                variant="ghost"
                size="sm"
                :disabled="index === 0"
                :aria-label="`Підняти групу ${group.title}`"
                @click="moveGroup(group.id, -1)"
              >
                <UIcon name="i-lucide-arrow-up" aria-hidden="true" />
              </UButton>
              <UButton
                color="neutral"
                variant="ghost"
                size="sm"
                :disabled="index === groups.length - 1"
                :aria-label="`Опустити групу ${group.title}`"
                @click="moveGroup(group.id, 1)"
              >
                <UIcon name="i-lucide-arrow-down" aria-hidden="true" />
              </UButton>
              <UButton
                color="neutral"
                variant="soft"
                size="sm"
                @click="editGroup(group)"
              >
                Змінити
              </UButton>
              <UButton
                color="error"
                variant="ghost"
                size="sm"
                @click="removeGroup(group)"
              >
                Видалити
              </UButton>
            </div>
          </li>
        </ol>
        <div v-else class="dv-empty">
          <strong>Груп поки немає</strong>
          <span>Створіть першу групу у формі ліворуч.</span>
        </div>
      </UCard>
    </div>
  </main>
</template>

<style scoped>
.group-admin__heading p,
.group-admin small {
  margin: 0 0 var(--dv-space-2);
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}



.group-admin__heading span,
.group-admin__list-heading > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}




.group-admin__form {
  position: sticky;
  top: var(--dv-space-4);
}

.group-admin__form h2,
.group-admin__list h2 {
  margin: 0;
  font-size: var(--dv-text-lg);
}

.group-admin__form form {
  display: grid;
  gap: var(--dv-space-4);
}

.group-admin__form-actions {
  display: flex;
  gap: var(--dv-space-2);
  justify-content: flex-end;
  padding-top: var(--dv-space-1);
}

.group-admin__list-heading {
  display: flex;
  gap: var(--dv-space-4);
  align-items: end;
  justify-content: space-between;
}





ol {
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  display: grid;
  grid-template-columns: 34px minmax(180px, 1fr) auto auto;
  gap: var(--dv-space-3);
  align-items: center;
  min-height: 76px;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

li:last-child {
  border-bottom: 0;
}

.group-admin__order {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.group-admin__identity strong,
.group-admin__identity small {
  display: block;
}

.group-admin__identity strong {
  font-size: var(--dv-text-sm);
}

.group-admin__identity small {
  margin: var(--dv-space-1) 0 0;
  color: var(--dv-text-muted);
  font-weight: var(--dv-weight-medium);
  letter-spacing: 0;
  text-transform: none;
}

.group-admin__row-actions {
  display: flex;
  gap: var(--dv-space-1);
  align-items: center;
}



@media (max-width: 960px) {


  .group-admin__form {
    position: static;
  }
}

@media (max-width: 700px) {
  .group-admin__heading,
  .group-admin__list-heading {
    align-items: stretch;
    flex-direction: column;
  }

  li {
    grid-template-columns: 28px minmax(0, 1fr) auto;
  }

  .group-admin__row-actions {
    grid-column: 2 / -1;
    flex-wrap: wrap;
    padding-bottom: var(--dv-space-3);
  }
}
</style>
