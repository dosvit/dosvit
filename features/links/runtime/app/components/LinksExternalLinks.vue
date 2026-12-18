<script setup lang="ts">
import type { LinksPublicItem } from '@dosvit/contracts/links'

import { linkColorValues } from '../../link-colors'

defineProps<{
  links: readonly LinksPublicItem[]
}>()

const destinationHost = (url: string): string => new URL(url).hostname
</script>

<template>
  <div class="dv-grid">
    <a
      v-for="link in links"
      :key="link.id"
      class="dv-card dv-card-link external-links__card"
      :href="link.url"
      target="_blank"
      rel="noopener noreferrer"
      :aria-label="`${link.label} (відкриється в новій вкладці)`"
      :style="{ '--link-color': linkColorValues[link.colorToken] }"
    >
      <span class="dv-card__body">
        <strong class="dv-card__title">{{ link.label }}</strong>
      </span>
      <span class="dv-card__footer">
        <small class="external-links__host">{{ destinationHost(link.url) }}</small>
        <Icon
          class="external-links__arrow"
          name="lucide:arrow-up-right"
          aria-hidden="true"
        />
      </span>
    </a>
  </div>
</template>

<style scoped>
/*
 * Each destination carries an editor-chosen colour. It is applied as a left
 * rule rather than a fill so that an arbitrary palette cannot put unreadable
 * text on a saturated card.
 */
.external-links__card {
  border-left: 4px solid var(--link-color, var(--dv-accent));
}

.external-links__card:hover {
  border-left-color: var(--link-color, var(--dv-accent));
}

.external-links__host {
  overflow: hidden;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  letter-spacing: var(--dv-tracking-wide);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.external-links__arrow {
  flex: 0 0 auto;
  color: var(--link-color, var(--dv-accent));
  font-size: var(--dv-text-lg);
}
</style>
