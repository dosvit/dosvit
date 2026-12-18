<script setup lang="ts">
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { serviceCatalogSettingsWriteSchema } from '@dosvit/contracts/services'
import RichTextEditor from '@dosvit/rich-text/vue'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import { servicesFeatureDefinition } from '../../../definition'
import { useServicesClient } from '../../use-services-client'
import ServicesAdminNav from '../components/ServicesAdminNav.vue'

const client = useServicesClient()
const { data: settings, error: loadError } = await useAsyncData(
  'services-admin-settings',
  () => client.admin.settings.get({}),
)

const draft = ref<TiptapDocument>(
  structuredClone(
    settings.value?.about ?? {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    },
  ),
)
const savedSnapshot = ref(JSON.stringify(draft.value))
const hasChanges = computed(
  () => JSON.stringify(draft.value) !== savedSnapshot.value,
)
const saving = ref(false)
const saveError = ref('')
const savedMessage = ref('')

async function save(): Promise<void> {
  saveError.value = ''
  savedMessage.value = ''
  const parsed = serviceCatalogSettingsWriteSchema.safeParse({
    about: draft.value,
  })
  if (!parsed.success) {
    saveError.value =
      'Текст містить непідтримувану структуру. Перевірте таблиці та форматування.'
    return
  }
  saving.value = true
  try {
    const updated = await client.admin.settings.update(parsed.data)
    draft.value = structuredClone(updated.about)
    savedSnapshot.value = JSON.stringify(draft.value)
    savedMessage.value = 'Опис каталогу збережено.'
  } catch {
    saveError.value =
      'Опис не збережено. Перевірте право керування налаштуваннями.'
  } finally {
    saving.value = false
  }
}

function shouldLeave(): boolean {
  return (
    !hasChanges.value ||
    globalThis.confirm('Є незбережені зміни. Залишити сторінку без збереження?')
  )
}

function beforeUnload(event: BeforeUnloadEvent): void {
  if (hasChanges.value) {
    event.preventDefault()
  }
}

onBeforeRouteLeave(() => shouldLeave())
onMounted(() => globalThis.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() =>
  globalThis.removeEventListener('beforeunload', beforeUnload),
)

useHead({ title: 'Про каталог послуг · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy services-about">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ servicesFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">Про каталог</h1>
        <span class="dv-page-header__lead">
          Вступний текст на публічній сторінці «Послуги громадянам».
        </span>
      </div>
      <UButton
        :loading="saving"
        :disabled="!hasChanges || Boolean(loadError)"
        @click="save"
      >
        Зберегти опис
      </UButton>
    </header>

    <ServicesAdminNav />

    <UAlert
      v-if="loadError"
      color="error"
      variant="subtle"
      title="Налаштування недоступні"
      description="Не вдалося завантажити опис каталогу."
    />
    <UAlert
      v-if="saveError"
      color="error"
      variant="subtle"
      title="Зміни не збережено"
      :description="saveError"
    />
    <p v-if="savedMessage" class="dv-notice is-success" role="status">
      {{ savedMessage }}
    </p>

    <div v-if="settings" class="dv-layout services-about__layout">
      <UCard>
        <template #header>
          <div class="services-about__card-header">
            <div>
              <h2>Вступний текст</h2>
              <p>Можна використовувати таблиці, списки й посилання.</p>
            </div>
            <UBadge
              :color="hasChanges ? 'warning' : 'success'"
              variant="subtle"
            >
              {{ hasChanges ? 'Є незбережені зміни' : 'Збережено' }}
            </UBadge>
          </div>
        </template>
        <RichTextEditor v-model="draft" />
      </UCard>

      <aside>
        <h2>Де з’явиться текст</h2>
        <p>
          Поруч із заголовком каталогу, перед переліком напрямів. Опис має
          пояснювати, як знайти послугу, а не дублювати кожну інструкцію.
        </p>
        <dl>
          <div>
            <dt>Оновлено</dt>
            <dd>
              {{
                new Intl.DateTimeFormat('uk-UA', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'Europe/Kyiv',
                }).format(new Date(settings.updatedAt))
              }}
            </dd>
          </div>
          <div>
            <dt>Мова</dt>
            <dd>Українська</dd>
          </div>
        </dl>
      </aside>
    </div>
  </main>
</template>

<style scoped>


.services-about__card-header {
  display: flex;
  gap: var(--dv-space-5);
  align-items: start;
  justify-content: space-between;
}

.services-about__card-header h2,
.services-about__card-header p {
  margin: 0;
}

.services-about__card-header p {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.services-about aside {
  padding: var(--dv-space-6);
  background: var(--dv-warning-soft);
  border-top: 5px solid var(--dv-warning);
}

.services-about aside h2,
.services-about aside p,
.services-about aside dl {
  margin: 0;
}

.services-about aside h2 {
  font-size: var(--dv-text-lg);
}

.services-about aside p {
  margin-top: var(--dv-space-2);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
  line-height: var(--dv-leading-normal);
}

.services-about aside dl {
  display: grid;
  gap: var(--dv-space-4);
  margin-top: var(--dv-space-5);
}

.services-about aside dt {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.services-about aside dd {
  margin: var(--dv-space-1) 0 0;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

@media (max-width: 820px) {

}

@media (max-width: 680px) {
  .services-about {
    width: min(100% - 24px, 1280px);
  }


}
</style>
