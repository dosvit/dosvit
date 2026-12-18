<script setup lang="ts">
import { provideUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useHead } from 'nuxt/app'
import { ref } from 'vue'

import { landingFeatureDefinition } from '../../../definition'
import { useLandingSurfaceBindings } from '../../landing-surface'
import { useLandingClient } from '../../use-landing-client'
import AdminAppearancePanel from '../components/AdminAppearancePanel.vue'
import AdminCompositionPanel from '../components/AdminCompositionPanel.vue'
import AdminInformersPanel from '../components/AdminInformersPanel.vue'
import AdminPartnersPanel from '../components/AdminPartnersPanel.vue'
import AdminUsefulLinksPanel from '../components/AdminUsefulLinksPanel.vue'

type EditorTab = 'content' | 'appearance'

const informerForms = {
  one: 'інформер',
  few: 'інформери',
  many: 'інформерів',
} as const
const tileForms = {
  one: 'плитка',
  few: 'плитки',
  many: 'плиток',
} as const
const functionalSectionForms = {
  one: 'функціональна секція',
  few: 'функціональні секції',
  many: 'функціональних секцій',
} as const
const activePartnerForms = {
  one: 'активний партнер',
  few: 'активні партнери',
  many: 'активних партнерів',
} as const

const client = useLandingClient()
const bindings = useLandingSurfaceBindings()
const activeTab = ref<EditorTab>('content')
const unsavedChanges = provideUnsavedChangesRegistry()
const {
  data: editor,
  error,
  pending,
  refresh,
} = await useAsyncData('landing-admin-editor', () => client.admin.getEditor({}))

useHead({
  title: 'Головна сторінка · Керування',
})

const selectTab = (tab: EditorTab): void => {
  if (tab === activeTab.value || !unsavedChanges.canDiscard()) {
    return
  }
  activeTab.value = tab
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy landing-admin-page">
    <header class="dv-page-header landing-admin-heading">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ landingFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">Головна сторінка</h1>
        <span class="dv-page-header__lead">
          Вигляд, композиція та довідковий контент публічної сторінки громади.
        </span>
      </div>
      <a href="/landing" target="_blank" rel="noopener">
        Відкрити публічну сторінку
        <UIcon name="i-lucide-external-link" aria-hidden="true" />
      </a>
    </header>

    <p v-if="pending" class="landing-admin-state" aria-live="polite">
      Завантажуємо налаштування…
    </p>
    <section v-else-if="error" class="landing-admin-state is-error" role="alert">
      <h2>Налаштування недоступні</h2>
      <p>Перевірте доступ до модуля та спробуйте оновити сторінку.</p>
      <button type="button" @click="() => refresh()">
        Спробувати ще раз
      </button>
    </section>

    <template v-else-if="editor">
      <section class="landing-admin-summary" aria-label="Стан головної сторінки">
        <div>
          <strong>{{ editor.informers.length }}</strong>
          <span>{{ ukrainianPlural(editor.informers.length, informerForms) }}</span>
        </div>
        <div>
          <strong>{{ editor.shortcuts.length }}</strong>
          <span>{{ ukrainianPlural(editor.shortcuts.length, tileForms) }}</span>
        </div>
        <div>
          <strong>{{ editor.sections.length }}</strong>
          <span>
            {{
              ukrainianPlural(editor.sections.length, functionalSectionForms)
            }}
          </span>
        </div>
        <div>
          <strong>
            {{ editor.partners.filter((item) => item.isActive).length }}
          </strong>
          <span>
            {{
              ukrainianPlural(
                editor.partners.filter((item) => item.isActive).length,
                activePartnerForms,
              )
            }}
          </span>
        </div>
      </section>

      <nav class="landing-admin-tabs" aria-label="Розділи редактора">
        <button
          type="button"
          :class="{ 'is-active': activeTab === 'content' }"
          :aria-current="activeTab === 'content' ? 'page' : undefined"
          @click="selectTab('content')"
        >
          Контент і композиція
        </button>
        <button
          type="button"
          :class="{ 'is-active': activeTab === 'appearance' }"
          :aria-current="activeTab === 'appearance' ? 'page' : undefined"
          @click="selectTab('appearance')"
        >
          Вигляд
        </button>
      </nav>

      <div v-if="activeTab === 'appearance'" class="landing-admin-stack">
        <AdminAppearancePanel
          :appearance="editor.appearance"
          :gallery="editor.gallery"
          @saved="refresh"
        />
      </div>
      <div v-else class="landing-admin-stack">
        <AdminInformersPanel
          :informers="editor.informers"
          @saved="refresh"
        />
        <div class="landing-admin-two-column">
          <AdminCompositionPanel
            :shortcuts="editor.shortcuts"
            :sections="editor.sections"
            :bindings="bindings"
            @saved="refresh"
          />
        </div>
        <AdminPartnersPanel
          :partners="editor.partners"
          @saved="refresh"
        />
        <AdminUsefulLinksPanel
          :useful-links="editor.usefulLinks"
          @saved="refresh"
        />
      </div>
    </template>
  </main>
</template>

<style scoped>

.landing-admin-heading {
  display: flex;
  gap: var(--dv-space-10);
  align-items: start;
  justify-content: space-between;
  margin-bottom: var(--dv-space-8);
}

.landing-admin-heading p,
.landing-admin-heading h1,
.landing-admin-heading span {
  margin: 0;
}

.landing-admin-heading p {
  margin-bottom: var(--dv-space-2);
  color: var(--ui-error, var(--dv-accent));
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.landing-admin-heading h1 {
  color: var(--dv-text);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.landing-admin-heading span {
  display: block;
  max-width: 680px;
  margin-top: var(--dv-space-3);
  color: var(--dv-text-muted);
  line-height: var(--dv-leading-normal);
}

.landing-admin-heading a {
  display: inline-flex;
  flex: 0 0 auto;
  gap: var(--dv-space-2);
  align-items: center;
  padding: var(--dv-space-3) var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-text);
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.landing-admin-state {
  padding: var(--dv-space-10);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

.landing-admin-state h2,
.landing-admin-state p {
  margin: 0;
}

.landing-admin-state p {
  margin-top: var(--dv-space-2);
}

.landing-admin-state button {
  padding: var(--dv-space-2) var(--dv-space-3);
  margin-top: var(--dv-space-4);
  border: 0;
  color: var(--dv-accent-contrast);
  font-weight: var(--dv-weight-bold);
  background: var(--dv-accent);
}

.landing-admin-state.is-error {
  border-left: 4px solid var(--dv-accent);
  background: var(--dv-accent-soft);
}

.landing-admin-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-bottom: var(--dv-space-6);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

.landing-admin-summary div {
  display: grid;
  gap: var(--dv-space-1);
  padding: var(--dv-space-4) var(--dv-space-5);
  border-right: var(--dv-border-width) solid var(--dv-border);
}

.landing-admin-summary div:last-child {
  border-right: 0;
}

.landing-admin-summary strong {
  font-size: 1.6rem;
}

.landing-admin-summary span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.landing-admin-tabs {
  display: flex;
  gap: var(--dv-space-1);
  margin-bottom: var(--dv-space-5);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.landing-admin-tabs button {
  padding: var(--dv-space-3) var(--dv-space-5);
  border: 0;
  border-bottom: var(--dv-space-1) solid transparent;
  color: var(--dv-text-muted);
  font-weight: var(--dv-weight-bold);
  background: transparent;
  cursor: pointer;
}

.landing-admin-tabs button.is-active {
  border-bottom-color: var(--dv-accent);
  color: var(--dv-text);
}

.landing-admin-stack {
  display: grid;
  gap: var(--dv-space-5);
}

.landing-admin-two-column {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-5);
}

@media (max-width: 820px) {
  .landing-admin-heading {
    display: grid;
  }

  .landing-admin-heading a {
    justify-self: start;
  }

  .landing-admin-summary,
  .landing-admin-two-column {
    grid-template-columns: 1fr;
  }

  .landing-admin-summary div {
    border-right: 0;
    border-bottom: var(--dv-border-width) solid var(--dv-border);
  }

  .landing-admin-summary div:last-child {
    border-bottom: 0;
  }
}
</style>
