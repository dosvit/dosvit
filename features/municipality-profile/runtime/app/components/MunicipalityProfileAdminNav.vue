<script setup lang="ts">
import { useAsyncData } from 'nuxt/app'

import { useMunicipalityProfileClient } from '../../use-municipality-profile-client'

/*
 * Messages residents send from the public contacts page land in the feedback
 * inbox, and nothing else in the administration points at it. The tab says
 * how many are waiting so the inbox is found because something is in it,
 * rather than because somebody already knew where to look.
 *
 * Lazy and failure-tolerant: an administrator without the feedback
 * permission still gets a working profile page, just no number.
 */
const client = useMunicipalityProfileClient()
const { data: newFeedbackCount } = useAsyncData(
  'municipality-feedback-new-count',
  async () => {
    try {
      const inbox = await client.feedback.admin.list({ page: 1, pageSize: 1 })
      return inbox.newCount
    } catch {
      return 0
    }
  },
  { lazy: true, default: () => 0 },
)
</script>

<template>
  <nav class="profile-admin-nav" aria-label="Адміністрування громади">
    <NuxtLink to="/municipality-profile">Контакти громади</NuxtLink>
    <NuxtLink to="/municipality-profile/feedback">
      Зворотний зв’язок
      <UBadge
        v-if="newFeedbackCount > 0"
        color="primary"
        variant="solid"
        size="sm"
        :aria-label="`${newFeedbackCount} нових`"
      >
        {{ newFeedbackCount }}
      </UBadge>
    </NuxtLink>
  </nav>
</template>

<style scoped>
.profile-admin-nav { display: flex; gap: var(--dv-space-2); margin-bottom: var(--dv-space-5); padding-bottom: var(--dv-space-3); overflow-x: auto; border-bottom: var(--dv-border-width) solid var(--ui-border, var(--dv-border)); }
.profile-admin-nav a { display: inline-flex; gap: var(--dv-space-2); align-items: center; flex: 0 0 auto; padding: var(--dv-space-2) .8rem; color: var(--ui-text-muted, var(--dv-text-muted)); border-radius: .35rem; font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); text-decoration: none; }
.profile-admin-nav a:hover,.profile-admin-nav a.router-link-exact-active { color: var(--ui-text, var(--dv-text)); background: var(--ui-bg-elevated, var(--dv-surface)); }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
