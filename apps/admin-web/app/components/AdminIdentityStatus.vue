<script setup lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports lint/correctness/noUnusedVariables: Vue script-setup bindings are consumed by the template.
import { computed } from 'vue'

import { createIdentityInitials } from '../auth/admin-session'
import { createAdminLogoutUrl } from '../auth/routes'
import { useAdminSession } from '../auth/use-admin-session'

const { session } = useAdminSession()
const identity = computed(() =>
  session.value.status === 'authenticated' ? session.value.identity : undefined,
)
const initials = computed(() =>
  identity.value ? createIdentityInitials(identity.value) : 'D',
)
</script>

<template>
  <div v-if="identity" class="admin-identity">
    <UAvatar
      :text="initials"
      :alt="identity.displayName"
      size="sm"
      class="admin-identity__avatar"
    />
    <span class="admin-identity__details">
      <strong>{{ identity.displayName }}</strong>
      <small>
        {{ identity.email ?? 'Обліковий запис Logto' }}
      </small>
    </span>
    <a class="admin-identity__logout" :href="createAdminLogoutUrl()">
      Вийти
    </a>
  </div>

  <UBadge
    v-else-if="session.status === 'disabled'"
    color="neutral"
    variant="subtle"
  >
    Локальний режим
  </UBadge>
</template>

<style scoped>
.admin-identity {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  padding-left: var(--dv-space-4);
  border-left: var(--dv-border-width) solid var(--dv-border);
}

.admin-identity__avatar {
  flex: 0 0 auto;
  background: var(--dosvit-gradient);
  border-radius: 50%;
}

.admin-identity__details {
  max-width: 190px;
}

.admin-identity__details strong,
.admin-identity__details small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.admin-identity__details strong {
  font-size: var(--dv-text-2xs);
}

.admin-identity__details small {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: 0.58rem;
}

.admin-identity__logout {
  padding: var(--dv-space-2) var(--dv-space-2);
  color: var(--dv-link);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.admin-identity__logout:hover {
  text-decoration: underline;
}

@media (max-width: 760px) {
  .admin-identity__details {
    display: none;
  }
}

@media (max-width: 520px) {
  .admin-identity {
    padding-left: var(--dv-space-2);
  }

  .admin-identity__avatar {
    display: none;
  }
}
</style>
