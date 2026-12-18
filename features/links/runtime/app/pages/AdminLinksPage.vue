<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import {
  type LinksAdminItem,
  type LinksColorToken,
  linksColorTokens,
} from '@dosvit/contracts/links'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { linkColorValues } from '../../link-colors'
import { useLinksClient } from '../../use-links-client'

const client = useLinksClient()
const { data, error, pending, refresh } = await useAsyncData(
  'links-admin-list',
  () => client.admin.list({}),
)

const editingId = ref<string | null>(null)
const busyId = ref<string | null>(null)
const isSaving = ref(false)
const actionError = ref<string | null>(null)
const form = reactive({
  label: '',
  url: '',
  colorToken: 'BlueGreen' as LinksColorToken,
  isActive: true,
})
const { markSaved } = useUnsavedChanges(form)
markSaved()

const links = computed(() => data.value ?? [])
const activeCount = computed(
  () => links.value.filter((link) => link.isActive).length,
)
const inactiveCount = computed(() => links.value.length - activeCount.value)

const errorMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : 'Не вдалося виконати дію.'

function resetForm(): void {
  editingId.value = null
  Object.assign(form, {
    label: '',
    url: '',
    colorToken: 'BlueGreen',
    isActive: true,
  })
  markSaved()
}

function startEdit(link: LinksAdminItem): void {
  editingId.value = link.id
  Object.assign(form, {
    label: link.label,
    url: link.url,
    colorToken: link.colorToken,
    isActive: link.isActive,
  })
  markSaved()
  actionError.value = null
}

async function saveLink(): Promise<void> {
  isSaving.value = true
  actionError.value = null
  try {
    if (editingId.value) {
      await client.admin.update({
        id: editingId.value,
        label: form.label,
        url: form.url,
        colorToken: form.colorToken,
      })
    } else {
      await client.admin.create({
        label: form.label,
        url: form.url,
        colorToken: form.colorToken,
        isActive: form.isActive,
      })
    }
    resetForm()
    await refresh()
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    isSaving.value = false
  }
}

async function toggleLink(link: LinksAdminItem): Promise<void> {
  busyId.value = link.id
  actionError.value = null
  try {
    await client.admin.setActive({
      id: link.id,
      isActive: !link.isActive,
    })
    await refresh()
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busyId.value = null
  }
}

async function removeLink(link: LinksAdminItem): Promise<void> {
  if (
    !window.confirm(`Видалити «${link.label}»? Цю дію неможливо скасувати.`)
  ) {
    return
  }

  busyId.value = link.id
  actionError.value = null
  try {
    await client.admin.remove({ id: link.id })
    if (editingId.value === link.id) {
      resetForm()
    }
    await refresh()
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    busyId.value = null
  }
}

useHead({
  title: 'Сторонні сервіси · Керування',
})
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy links-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Налаштування розділу</p>
        <h1 class="dv-page-header__title">Сторонні сервіси</h1>
      </div>
      <dl>
        <div>
          <dt>Активні</dt>
          <dd>{{ activeCount }}</dd>
        </div>
        <div>
          <dt>Неактивні</dt>
          <dd>{{ inactiveCount }}</dd>
        </div>
      </dl>
    </header>

    <p v-if="actionError" class="dv-notice" role="alert">
      {{ actionError }}
    </p>

    <div class="dv-layout links-admin__layout">
      <section class="links-admin__list" aria-labelledby="links-list-title">
        <div class="links-admin__section-title">
          <div>
            <span>{{ links.length }}</span>
            <h2 id="links-list-title">Посилання</h2>
          </div>
          <p>Публічний порядок: дата створення, потім ідентифікатор.</p>
        </div>

        <p v-if="pending" class="dv-notice" aria-live="polite">
          Завантажуємо список…
        </p>
        <section v-else-if="error" class="dv-empty">
          <h3>Не вдалося завантажити посилання</h3>
          <p>Оновіть сторінку та спробуйте ще раз.</p>
        </section>
        <section v-else-if="links.length === 0" class="dv-empty">
          <h3>Посилань ще немає</h3>
          <p>Створіть перший сервіс у формі праворуч.</p>
        </section>
        <ul v-else>
          <li
            v-for="link in links"
            :key="link.id"
            :class="{ 'is-inactive': !link.isActive }"
          >
            <span
              class="links-admin__color"
              :style="{ background: linkColorValues[link.colorToken] }"
              :title="link.colorToken"
            />
            <div class="links-admin__item-copy">
              <div>
                <strong>{{ link.label }}</strong>
                <em :class="{ 'is-active': link.isActive }">
                  {{ link.isActive ? 'Активне' : 'Неактивне' }}
                </em>
              </div>
              <a
                :href="link.url"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ link.url }}
              </a>
            </div>
            <div class="dv-actions links-admin__actions">
              <button type="button" @click="startEdit(link)">
                Редагувати
              </button>
              <button
                type="button"
                :disabled="busyId === link.id"
                @click="toggleLink(link)"
              >
                {{ link.isActive ? 'Вимкнути' : 'Увімкнути' }}
              </button>
              <button
                class="is-danger"
                type="button"
                :disabled="busyId === link.id"
                @click="removeLink(link)"
              >
                Видалити
              </button>
            </div>
          </li>
        </ul>
      </section>

      <aside class="links-admin__editor">
        <div class="links-admin__section-title">
          <div>
            <span>{{ editingId ? '02' : '01' }}</span>
            <h2>{{ editingId ? 'Редагування' : 'Нове посилання' }}</h2>
          </div>
        </div>

        <form @submit.prevent="saveLink">
          <label>
            <span>Назва українською</span>
            <input
              v-model="form.label"
              type="text"
              required
              maxlength="191"
              autocomplete="off"
              placeholder="Наприклад, Електронні послуги"
            />
          </label>
          <label>
            <span>Абсолютна HTTP(S) адреса</span>
            <input
              v-model="form.url"
              type="url"
              required
              maxlength="2048"
              autocomplete="url"
              placeholder="https://service.example"
            />
          </label>
          <label>
            <span>Колір картки</span>
            <div class="links-admin__color-input">
              <i
                :style="{ background: linkColorValues[form.colorToken] }"
                aria-hidden="true"
              />
              <select v-model="form.colorToken">
                <option v-for="token in linksColorTokens" :key="token">
                  {{ token }}
                </option>
              </select>
            </div>
          </label>
          <label v-if="!editingId" class="links-admin__check">
            <input v-model="form.isActive" type="checkbox" />
            <span>Одразу показувати на публічній сторінці</span>
          </label>
          <p v-else class="dv-hint links-admin__hint">
            Активність змінюється окремою дією у списку.
          </p>
          <div class="links-admin__form-actions">
            <button type="submit" :disabled="isSaving">
              {{
                isSaving
                  ? 'Зберігаємо…'
                  : editingId
                    ? 'Зберегти зміни'
                    : 'Створити посилання'
              }}
            </button>
            <button
              v-if="editingId"
              type="button"
              class="is-secondary"
              @click="resetForm"
            >
              Скасувати
            </button>
          </div>
        </form>
      </aside>
    </div>
  </main>
</template>

<style scoped>

















/*
 * Columns, gap and the mobile collapse come from `.dv-layout`. The private
 * grid this replaced pinned a 320px minimum on the editor at every width, so
 * below about 700px the list column was squeezed to zero and its rows
 * disappeared entirely.
 */
.links-admin__layout {
  padding-top: var(--dv-space-10);
}

.links-admin__section-title {
  display: flex;
  gap: var(--dv-space-6);
  align-items: end;
  justify-content: space-between;
  margin-bottom: var(--dv-space-4);
}

.links-admin__section-title > div {
  display: flex;
  gap: var(--dv-space-3);
  align-items: baseline;
}

.links-admin__section-title span {
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.links-admin__section-title h2 {
  margin: 0;
  font-size: var(--dv-text-2xl);
}

.links-admin__section-title p {
  max-width: 310px;
  margin: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.links-admin__list ul {
  padding: 0;
  margin: 0;
  list-style: none;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.links-admin__list li {
  display: grid;
  grid-template-columns: 9px minmax(0, 1fr) auto;
  gap: var(--dv-space-4);
  align-items: stretch;
  padding: var(--dv-space-4) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.links-admin__list li.is-inactive {
  padding-inline: var(--dv-space-3);
  background: var(--dv-surface-sunken);
  box-shadow: inset 3px 0 var(--dv-text-muted);
}

.links-admin__color {
  min-height: 72px;
  border-radius: var(--dv-radius-xs);
}

.links-admin__item-copy {
  min-width: 0;
  padding: var(--dv-space-1) 0;
}

.links-admin__item-copy > div {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
}

.links-admin__item-copy strong {
  overflow: hidden;
  font-size: var(--dv-text-md);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.links-admin__item-copy em {
  padding: var(--dv-space-1) var(--dv-space-2);
  border-radius: 999px;
  color: var(--dv-text);
  font-size: var(--dv-text-2xs);
  font-style: normal;
  font-weight: var(--dv-weight-bold);
  background: var(--dv-warning-soft);
  text-transform: uppercase;
}

.links-admin__item-copy em.is-active {
  color: var(--dv-text);
  background: var(--dv-success-soft);
}

.links-admin__item-copy a {
  display: block;
  margin-top: var(--dv-space-2);
  overflow: hidden;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.links-admin__actions {
  display: flex;
  gap: var(--dv-space-1);
  align-items: center;
}

.links-admin button {
  min-height: 36px;
  padding: 0 var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-xs);
  color: var(--dv-text);
  font: inherit;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  background: var(--dv-surface);
  cursor: pointer;
}

.links-admin button:hover:not(:disabled) {
  border-color: var(--dv-text);
}

.links-admin button:disabled {
  cursor: wait;
  opacity: 0.55;
}

.links-admin button.is-danger {
  color: var(--dv-text);
}

.links-admin__editor {
  position: sticky;
  top: var(--dv-space-6);
  padding: var(--dv-space-6);
  border-top: 5px solid var(--dv-accent);
  background: var(--dv-surface-sunken);
}

.links-admin__editor form,
.links-admin__editor label:not(.links-admin__check) {
  display: grid;
  gap: var(--dv-space-2);
}

.links-admin__editor form {
  gap: var(--dv-space-5);
}

.links-admin__editor label > span {
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.links-admin__editor input[type='text'],
.links-admin__editor input[type='url'],
.links-admin__editor select {
  width: 100%;
  min-height: 46px;
  box-sizing: border-box;
  padding: 0 var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-xs);
  color: var(--dv-text);
  font: inherit;
  background: var(--dv-surface);
}

.links-admin__color-input {
  display: grid;
  grid-template-columns: 46px 1fr;
}

.links-admin__color-input i {
  border-radius: var(--dv-radius-xs) 0 0 var(--dv-radius-xs);
}

.links-admin__color-input select {
  border-left: 0;
  border-radius: 0 var(--dv-radius-xs) var(--dv-radius-xs) 0;
}

.links-admin__check {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
}

.links-admin__check input {
  width: 18px;
  height: 18px;
  accent-color: var(--dv-accent);
}

.links-admin__hint {
  margin: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.links-admin__form-actions {
  display: flex;
  gap: var(--dv-space-2);
}

.links-admin__form-actions button[type='submit'] {
  flex: 1;
  min-height: 46px;
  border-color: var(--dv-accent);
  color: var(--dv-text-inverse);
  background: var(--dv-accent);
}

.links-admin__form-actions .is-secondary {
  min-height: 46px;
}







@media (max-width: 980px) {


  .links-admin__editor {
    position: static;
  }
}

@media (max-width: 680px) {
  .links-admin {
    width: min(100% - 28px, 1380px);
  }



  .links-admin__list li {
    grid-template-columns: 7px minmax(0, 1fr);
  }

  .links-admin__actions {
    grid-column: 2;
    flex-wrap: wrap;
  }
}
</style>
