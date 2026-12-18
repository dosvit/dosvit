<script setup lang="ts">
import { computed, ref } from 'vue'
import { petitionSignatureReasonLabels } from '../../petitions-view'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionProgress from './PetitionProgress.vue'

const props = defineProps<{
  readonly petitionId: string
  readonly signatureCount: number
  readonly requiredSignatureCount: number
  readonly consentVersion: string
  readonly consentHtml: string
}>()

const client = usePetitionsClient()
const state = ref<Awaited<
  ReturnType<typeof client.member.signatureState>
> | null>(null)
const count = ref(props.signatureCount)
const anonymous = ref(false)
const pending = ref(false)
const errorMessage = ref('')

try {
  state.value = await client.member.signatureState({
    petitionId: props.petitionId,
  })
} catch {
  anonymous.value = true
}

const message = computed(() => {
  if (anonymous.value) return petitionSignatureReasonLabels.anonymous
  const reason = state.value?.reason
  return reason ? petitionSignatureReasonLabels[reason] : ''
})

const sign = async (): Promise<void> => {
  pending.value = true
  errorMessage.value = ''
  try {
    const result = await client.member.sign({
      petitionId: props.petitionId,
      consentVersion: props.consentVersion,
    })
    state.value = result.state
    count.value = result.signatureCount
  } catch {
    errorMessage.value =
      'Підпис не додано. Оновіть сторінку й перевірте стан профілю та термін збору.'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <section class="petition-signing" aria-labelledby="petition-signing-title">
    <p>Підтримка громади</p>
    <h2 id="petition-signing-title">Підписати петицію</h2>
    <PetitionProgress :signed="count" :required="requiredSignatureCount" />
    <div class="dv-inverse petition-signing__consent">
      <b>Умови підписання · {{ consentVersion }}</b>
      <!-- Sanitized by the server-owned settings boundary. -->
      <div v-html="consentHtml" />
    </div>
    <button
      v-if="state?.canSign"
      type="button"
      :disabled="pending"
      @click="sign"
    >
      {{ pending ? 'Підписуємо…' : 'Підтримати петицію' }}
    </button>
    <NuxtLink v-else-if="anonymous" to="/auth/login">Увійти, щоб підписати</NuxtLink>
    <p v-if="message" class="petition-signing__message" aria-live="polite">{{ message }}</p>
    <p v-if="errorMessage" class="dv-notice is-danger" role="alert">{{ errorMessage }}</p>
  </section>
</template>

<style scoped>
.petition-signing {
  display: grid;
  gap: var(--dv-space-4);
  padding: clamp(1.3rem, 4vw, 2rem);
  color: var(--dv-text-inverse);
  background: var(--dv-text);
  border-bottom: 0.45rem solid var(--dv-accent);
  border-radius: var(--dv-radius-md);
}

.petition-signing > p,
.petition-signing > h2 {
  margin: 0;
}

.petition-signing > p:first-child {
  color: var(--dv-warning);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.petition-signing > h2 {
  font-size: 2rem;
  letter-spacing: var(--dv-tracking-tight);
}

.petition-signing__consent {
  max-height: 10rem;
  padding: var(--dv-space-3);
  overflow: auto;
  /* Ink and surface come from `.dv-inverse`; stating `--dv-text-muted` here
     put paper-calibrated muted ink on the dark panel. */
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-normal);
  border-radius: var(--dv-radius-md);
}

.petition-signing button,
.petition-signing > a {
  justify-self: start;
  padding: var(--dv-space-3) var(--dv-space-4);
  color: var(--dv-text-inverse);
  background: var(--dv-accent);
  border: 0;
  font: inherit;
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
  cursor: pointer;
}

.petition-signing button:disabled {
  cursor: wait;
  opacity: 0.65;
}

.petition-signing__message {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}



/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
