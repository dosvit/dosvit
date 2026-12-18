<script setup lang="ts">
import {
  formatPreservedValue,
  readPreservedFieldPath,
} from '../../economic-profile-view'

defineProps<{
  readonly payload: unknown
  readonly paths: readonly string[]
}>()
</script>

<template>
  <aside v-if="paths.length" class="preserved-panel">
    <header>
      <span aria-hidden="true"><UIcon name="i-lucide-info" /></span>
      <div>
        <p>Лише для адміністраторів</p>
        <h2>Збережені імпортні дані</h2>
        <small>
          Ці поля не виходять у публічний API. Їх не можна змінити, доки
          відповідальна особа не затвердить окреме рішення.
        </small>
      </div>
    </header>

    <details v-for="path in paths" :key="path">
      <summary>
        <code>{{ path }}</code>
        <span>Показати значення</span>
      </summary>
      <pre>{{ formatPreservedValue(readPreservedFieldPath(payload, path)) }}</pre>
    </details>
  </aside>
</template>

<style scoped>
.preserved-panel {
  overflow: hidden;
  border: var(--dv-border-width) solid var(--dv-warning);
  background: var(--dv-warning-soft);
}

.preserved-panel > header {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: var(--dv-space-3);
  padding: var(--dv-space-5);
  border-bottom: var(--dv-border-width) solid var(--dv-border-strong);
}

.preserved-panel > header > span {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  color: var(--dv-text);
  border: var(--dv-border-width) solid currentColor;
  border-radius: 50%;
  font-family: Georgia, serif;
  font-weight: var(--dv-weight-bold);
}

.preserved-panel p,
.preserved-panel h2,
.preserved-panel small {
  margin: 0;
}

.preserved-panel p {
  margin-bottom: var(--dv-space-1);
  color: var(--dv-text);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.preserved-panel h2 {
  font-size: var(--dv-text-md);
}

.preserved-panel small {
  display: block;
  max-width: 75ch;
  margin-top: var(--dv-space-1);
  color: var(--dv-text);
  line-height: var(--dv-leading-normal);
}

.preserved-panel details + details {
  border-top: var(--dv-border-width) solid var(--dv-border-strong);
}

.preserved-panel summary {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
  justify-content: space-between;
  padding: var(--dv-space-3) var(--dv-space-5);
  cursor: pointer;
}


.preserved-panel code {
  overflow-wrap: anywhere;
  color: var(--dv-text);
  font-size: var(--dv-text-xs);
}

.preserved-panel summary span {
  flex: 0 0 auto;
  color: var(--dv-text);
  font-size: var(--dv-text-2xs);
}

.preserved-panel pre {
  max-height: 280px;
  margin: 0;
  padding: var(--dv-space-4) var(--dv-space-5);
  overflow: auto;
  border-top: var(--dv-border-width) solid var(--dv-border-strong);
  background: var(--dv-surface);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-normal);
  white-space: pre-wrap;
}
</style>
