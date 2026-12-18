<script setup lang="ts">
import {
  type UnsavedChangesRegistration,
  useUnsavedChangesRegistry,
} from '@dosvit/admin-forms/unsaved-changes'
import type {
  MunicipalityOrganizationRole,
  OrganizationMember,
} from '@dosvit/contracts/organization-membership'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref, watch } from 'vue'

import { useOrganizationMembershipClient } from '@/identity/organization-membership-client'
import {
  invitationStatusLabel,
  isPendingInvitation,
  organizationRoleOptions,
  organizationRolesLabel,
} from '@/identity/organization-membership-view'

defineOptions({ name: 'OrganizationTeamPage' })

const memberForms = {
  one: 'учасник',
  few: 'учасники',
  many: 'учасників',
} as const
const recordForms = {
  one: 'запис',
  few: 'записи',
  many: 'записів',
} as const

const client = useOrganizationMembershipClient()
const {
  data: snapshot,
  error,
  pending,
  refresh,
} = await useAsyncData('organization-membership', () => client.list({}))

const inviteDraft = reactive({
  email: '',
  role: 'member' as MunicipalityOrganizationRole,
  expiresInDays: 7,
})
const memberRoleDrafts = reactive<Record<string, MunicipalityOrganizationRole>>(
  {},
)
const activeAction = ref<string | null>(null)
const notice = ref('')
const actionError = ref('')
const operationIds = new Map<
  string,
  { readonly fingerprint: string; readonly id: string }
>()
const unsaved = useUnsavedChangesRegistry()
unsaved.register('team-invite', inviteDraft)
const roleDraftRegistrations = new Map<string, UnsavedChangesRegistration>()

const pendingInvitations = computed(
  () =>
    snapshot.value?.invitations.filter((invitation) =>
      isPendingInvitation(invitation),
    ).length ?? 0,
)

watch(
  () => snapshot.value?.members,
  (members) => {
    const memberIds = new Set((members ?? []).map((member) => member.id))
    for (const member of members ?? []) {
      const key = `team-role:${member.id}`
      const role = member.roles[0] ?? 'member'
      const registration = roleDraftRegistrations.get(member.id)
      if (!registration) {
        memberRoleDrafts[member.id] = role
        roleDraftRegistrations.set(
          member.id,
          unsaved.register(key, () => memberRoleDrafts[member.id]),
        )
      } else if (!registration.hasChanges.value) {
        memberRoleDrafts[member.id] = role
        unsaved.markSaved(key)
      }
    }
    for (const [memberId, registration] of roleDraftRegistrations) {
      if (memberIds.has(memberId)) continue
      registration.unregister()
      roleDraftRegistrations.delete(memberId)
      delete memberRoleDrafts[memberId]
    }
  },
  { immediate: true },
)

const formatDate = (value: string | null): string => {
  if (!value) {
    return 'Ще не входив'
  }

  return new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

const runAction = async (
  key: string,
  successMessage: string,
  action: () => Promise<unknown>,
): Promise<void> => {
  activeAction.value = key
  notice.value = ''
  actionError.value = ''

  try {
    await action()
    await refresh()
    notice.value = successMessage
  } catch {
    actionError.value =
      'Не вдалося підтвердити результат у Logto. Повторна спроба перевірить ту саму операцію; непідтверджену повторну відправку має звірити оператор.'
  } finally {
    activeAction.value = null
  }
}

const withStableOperationId = async <Result>(
  actionKey: string,
  fingerprint: string,
  operation: (operationId: string) => Promise<Result>,
): Promise<Result> => {
  const current = operationIds.get(actionKey)
  const identity =
    current?.fingerprint === fingerprint
      ? current
      : { fingerprint, id: crypto.randomUUID() }
  operationIds.set(actionKey, identity)

  const result = await operation(identity.id)
  operationIds.delete(actionKey)
  return result
}

const inviteMember = async (): Promise<void> => {
  await runAction(
    'invite',
    `Запрошення для ${inviteDraft.email} надіслано.`,
    async () => {
      const payload = { ...inviteDraft }
      await withStableOperationId(
        'invite',
        JSON.stringify(payload),
        (operationId) => client.invite({ operationId, ...payload }),
      )
      inviteDraft.email = ''
      inviteDraft.role = 'member'
      inviteDraft.expiresInDays = 7
      unsaved.markSaved('team-invite')
    },
  )
}

const updateRole = async (member: OrganizationMember): Promise<void> => {
  const role = memberRoleDrafts[member.id]
  if (!role || member.roles.includes(role)) {
    return
  }

  await runAction(`role:${member.id}`, 'Роль учасника оновлено.', async () => {
    await withStableOperationId(`role:${member.id}`, role, (operationId) =>
      client.updateRole({ operationId, userId: member.id, role }),
    )
    unsaved.markSaved(`team-role:${member.id}`)
  })
}

const hasRoleChange = (member: OrganizationMember): boolean => {
  const role = memberRoleDrafts[member.id]
  return role !== undefined && !member.roles.includes(role)
}

const removeMember = async (member: OrganizationMember): Promise<void> => {
  if (
    !window.confirm(
      `Вилучити ${member.displayName} з команди громади? Обліковий запис Logto не буде видалено.`,
    )
  ) {
    return
  }

  await runAction(
    `remove:${member.id}`,
    'Учасника вилучено з організації громади.',
    () =>
      withStableOperationId(`remove:${member.id}`, member.id, (operationId) =>
        client.removeMember({ operationId, userId: member.id }),
      ),
  )
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy team-page">
    <header class="dv-page-header team-heading">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow team-heading__eyebrow">Доступ / Logto</p>
        <h1 class="dv-page-header__title">Команда громади</h1>
        <p class="dv-page-header__lead">
          Запрошуйте працівників і керуйте їхніми ролями в організації цієї
          громади. Паролі, MFA та відновлення облікових записів обслуговує
          Logto.
        </p>
      </div>
      <div class="dv-page-header__aside team-heading__metrics" aria-label="Статистика доступу">
        <span>
          <strong>{{ snapshot?.members.length ?? 0 }}</strong>
          {{ ukrainianPlural(snapshot?.members.length ?? 0, memberForms) }}
        </span>
        <span><strong>{{ pendingInvitations }}</strong> запрошень</span>
      </div>
    </header>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      title="Не вдалося завантажити команду"
      description="Перевірте доступ до Logto Management API та дозвіл members:manage."
    />
    <UAlert
      v-else-if="actionError"
      color="error"
      variant="subtle"
      title="Дію не виконано"
      :description="actionError"
    />
    <UAlert
      v-else-if="notice"
      color="success"
      variant="subtle"
      title="Готово"
      :description="notice"
    />

    <section class="invite-panel" aria-labelledby="invite-title">
      <div>
        <p>Нове запрошення</p>
        <h2 id="invite-title">Додати людину до команди</h2>
        <span>
          Logto надішле лист із безпечним посиланням. Запрошення діє лише для
          поточної громади.
        </span>
      </div>
      <form class="invite-form" @submit.prevent="inviteMember">
        <label>
          <span>Електронна пошта</span>
          <input
            v-model="inviteDraft.email"
            name="email"
            type="email"
            autocomplete="email"
            required
            maxlength="254"
            placeholder="name@hromada.gov.ua"
          />
        </label>
        <label>
          <span>Роль</span>
          <select v-model="inviteDraft.role" name="role">
            <option
              v-for="role in organizationRoleOptions"
              :key="role.value"
              :value="role.value"
            >
              {{ role.label }}
            </option>
          </select>
        </label>
        <label>
          <span>Діє, днів</span>
          <input
            v-model.number="inviteDraft.expiresInDays"
            name="expiresInDays"
            type="number"
            min="1"
            max="30"
            required
          />
        </label>
        <UButton type="submit" :loading="activeAction === 'invite'">
          Надіслати запрошення
        </UButton>
      </form>
    </section>

    <section class="team-section" aria-labelledby="members-title">
      <div class="team-section__heading">
        <div>
          <p>Активний доступ</p>
          <h2 id="members-title">Учасники</h2>
        </div>
        <span>
          {{
            pending
              ? 'Оновлюємо…'
              : `${snapshot?.members.length ?? 0} ${ukrainianPlural(snapshot?.members.length ?? 0, recordForms)}`
          }}
        </span>
      </div>

      <div v-if="pending && !snapshot" class="team-empty" aria-live="polite">
        Завантажуємо учасників…
      </div>
      <div v-else-if="!snapshot?.members.length" class="team-empty">
        У Logto ще немає учасників цієї організації.
      </div>
      <div v-else class="member-list">
        <article
          v-for="member in snapshot.members"
          :key="member.id"
          class="member-row"
        >
          <UAvatar
            :src="member.avatarUrl ?? undefined"
            :alt="member.displayName"
            :text="member.displayName.slice(0, 2).toLocaleUpperCase('uk-UA')"
            size="lg"
          />
          <div class="member-row__identity">
            <div>
              <h3>{{ member.displayName }}</h3>
              <UBadge v-if="member.isCurrentActor" color="neutral" variant="subtle">
                Ви
              </UBadge>
              <UBadge v-if="member.isSuspended" color="warning" variant="subtle">
                Призупинено
              </UBadge>
            </div>
            <p>{{ member.email ?? 'Email не вказано' }}</p>
            <small>Останній вхід: {{ formatDate(member.lastSignInAt) }}</small>
          </div>
          <div class="member-row__current-role">
            <span>Поточна роль</span>
            <strong>{{ organizationRolesLabel(member.roles) }}</strong>
          </div>
          <div class="dv-actions member-row__actions">
            <select
              v-model="memberRoleDrafts[member.id]"
              :aria-label="`Нова роль для ${member.displayName}`"
              :disabled="member.isCurrentActor"
            >
              <option
                v-for="role in organizationRoleOptions"
                :key="role.value"
                :value="role.value"
              >
                {{ role.label }}
              </option>
            </select>
            <UButton
              color="neutral"
              variant="outline"
              :disabled="
                member.isCurrentActor ||
                !hasRoleChange(member)
              "
              :loading="activeAction === `role:${member.id}`"
              @click="updateRole(member)"
            >
              Змінити роль
            </UButton>
            <UButton
              color="error"
              variant="ghost"
              :disabled="member.isCurrentActor"
              :loading="activeAction === `remove:${member.id}`"
              @click="removeMember(member)"
            >
              Вилучити
            </UButton>
          </div>
        </article>
      </div>
    </section>

    <section class="team-section" aria-labelledby="invitations-title">
      <div class="team-section__heading">
        <div>
          <p>Доставка через Logto</p>
          <h2 id="invitations-title">Запрошення</h2>
        </div>
        <span>
          {{ snapshot?.invitations.length ?? 0 }}
          {{
            ukrainianPlural(
              snapshot?.invitations.length ?? 0,
              recordForms,
            )
          }}
        </span>
      </div>

      <div v-if="!snapshot?.invitations.length" class="team-empty">
        Запрошень ще немає.
      </div>
      <div v-else class="invitation-list">
        <article
          v-for="invitation in snapshot.invitations"
          :key="invitation.id"
          class="invitation-row"
        >
          <div>
            <h3>{{ invitation.email }}</h3>
            <p>
              {{ organizationRolesLabel(invitation.roles) }} · до
              {{ formatDate(invitation.expiresAt) }}
            </p>
          </div>
          <UBadge
            :color="isPendingInvitation(invitation) ? 'warning' : 'neutral'"
            variant="subtle"
          >
            {{ invitationStatusLabel(invitation.status) }}
          </UBadge>
          <div class="dv-actions invitation-row__actions">
            <UButton
              color="neutral"
              variant="outline"
              :disabled="!isPendingInvitation(invitation)"
              :loading="activeAction === `resend:${invitation.id}`"
              @click="
                runAction(
                  `resend:${invitation.id}`,
                  'Лист-запрошення надіслано повторно.',
                  () =>
                    withStableOperationId(
                      `resend:${invitation.id}`,
                      invitation.id,
                      (operationId) =>
                        client.resendInvitation({
                          operationId,
                          invitationId: invitation.id,
                        }),
                    ),
                )
              "
            >
              Надіслати ще раз
            </UButton>
            <UButton
              color="error"
              variant="ghost"
              :disabled="!isPendingInvitation(invitation)"
              :loading="activeAction === `revoke:${invitation.id}`"
              @click="
                runAction(
                  `revoke:${invitation.id}`,
                  'Запрошення відкликано.',
                  () =>
                    withStableOperationId(
                      `revoke:${invitation.id}`,
                      invitation.id,
                      (operationId) =>
                        client.revokeInvitation({
                          operationId,
                          invitationId: invitation.id,
                        }),
                    ),
                )
              "
            >
              Відкликати
            </UButton>
          </div>
        </article>
      </div>
    </section>
  </main>
</template>

<style scoped>

.team-heading,
.team-section__heading,
.member-row,
.invitation-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.team-heading {
  gap: var(--dv-space-10);
  align-items: flex-start;
  margin-bottom: var(--dv-space-6);
}

.team-heading h1,
.team-heading p,
.team-section h2,
.team-section h3,
.team-section p,
.invite-panel h2,
.invite-panel p,
.invite-panel span {
  margin-top: 0;
}

.team-heading h1 {
  margin-bottom: var(--dv-space-2);
  color: var(--dv-text);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.team-heading > div:first-child > p:last-child {
  max-width: 720px;
  margin-bottom: 0;
  color: var(--dv-text-muted);
  line-height: var(--dv-leading-normal);
}

.team-heading__eyebrow,
.invite-panel > div > p,
.team-section__heading p {
  margin-bottom: var(--dv-space-2);
  color: var(--ui-error, var(--dv-accent));
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.team-heading__metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(110px, 1fr));
  flex: 0 0 auto;
  border: var(--dv-border-width) solid var(--dv-border);
  background: white;
}

.team-heading__metrics span {
  display: grid;
  gap: var(--dv-space-1);
  padding: var(--dv-space-3) var(--dv-space-4);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.team-heading__metrics span + span {
  border-left: var(--dv-border-width) solid var(--dv-border);
}

.team-heading__metrics strong {
  color: var(--dv-text);
  font-size: 1.4rem;
}

.invite-panel,
.team-section {
  margin-top: var(--dv-space-5);
  border: var(--dv-border-width) solid var(--dv-border);
  background: white;
  box-shadow: var(--dv-shadow-md);
}

.invite-panel {
  display: grid;
  grid-template-columns: minmax(230px, 0.8fr) minmax(0, 1.8fr);
  gap: clamp(28px, 5vw, 70px);
  padding: clamp(24px, 4vw, 40px);
}

.invite-panel h2,
.team-section h2 {
  margin-bottom: var(--dv-space-2);
  color: var(--dv-text);
  font-size: 1.35rem;
}

.invite-panel > div > span {
  display: block;
  color: var(--dv-text-muted);
  line-height: var(--dv-leading-normal);
}

.invite-form {
  display: grid;
  grid-template-columns: minmax(180px, 2fr) minmax(140px, 1fr) 95px auto;
  gap: var(--dv-space-3);
  align-items: end;
}

.invite-form label,
.member-row__actions {
  display: grid;
  gap: var(--dv-space-2);
}

.invite-form label > span,
.member-row__current-role > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

input,
select {
  width: 100%;
  min-height: 40px;
  padding: var(--dv-space-2) var(--dv-space-2);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-xs);
  background: white;
  color: var(--dv-text);
}

.team-section__heading {
  padding: var(--dv-space-5) var(--dv-space-6);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.team-section__heading h2,
.team-section__heading p {
  margin-bottom: 0;
}

.team-section__heading > span,
.member-row small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.member-row,
.invitation-row {
  gap: var(--dv-space-5);
  padding: var(--dv-space-4) var(--dv-space-6);
}

.member-row + .member-row,
.invitation-row + .invitation-row {
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.member-row__identity {
  flex: 1 1 280px;
  min-width: 0;
}

.member-row__identity > div {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
  align-items: center;
}

.member-row h3,
.invitation-row h3 {
  margin-bottom: var(--dv-space-1);
  font-size: var(--dv-text-md);
}

.member-row p,
.invitation-row p {
  margin-bottom: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.member-row__current-role {
  display: grid;
  gap: var(--dv-space-1);
  flex: 0 0 150px;
}

.member-row__current-role strong {
  font-size: var(--dv-text-sm);
}

.member-row__actions {
  grid-template-columns: minmax(135px, 1fr) auto auto;
  align-items: center;
  flex: 0 1 470px;
}

.invitation-row > div:first-child {
  flex: 1 1 auto;
}

.invitation-row__actions {
  display: flex;
  gap: var(--dv-space-2);
}

.team-empty {
  padding: var(--dv-space-8) var(--dv-space-6);
  color: var(--dv-text-muted);
  text-align: center;
}

@media (max-width: 980px) {
  .team-heading,
  .invite-panel {
    grid-template-columns: 1fr;
  }

  .team-heading {
    display: grid;
  }

  .team-heading__metrics {
    width: min(100%, 320px);
  }

  .invite-form {
    grid-template-columns: 1fr 1fr;
  }

  .member-row {
    display: grid;
    grid-template-columns: auto 1fr;
  }

  .member-row__current-role,
  .member-row__actions {
    grid-column: 2;
  }
}

@media (max-width: 640px) {
  .team-heading__metrics,
  .invite-form,
  .member-row__actions {
    grid-template-columns: 1fr;
  }

  .member-row,
  .invitation-row {
    align-items: flex-start;
  }

  .invitation-row {
    display: grid;
  }

  .member-row__actions {
    width: 100%;
  }

  .invitation-row__actions {
    display: grid;
  }
}
</style>
