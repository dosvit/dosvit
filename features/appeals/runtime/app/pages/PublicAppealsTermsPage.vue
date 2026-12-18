<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'

import { useAppealsClient } from '../../use-appeals-client'
import AppealsPolicyPage from '../components/AppealsPolicyPage.vue'

const client = useAppealsClient()
const { data, error, pending, refresh } = await useAsyncData(
  'appeals-public-terms',
  () => client.public.terms({}),
)

useHead({ title: 'Строки розгляду звернень · DOSVIT' })
</script>

<template>
  <AppealsPolicyPage
    eyebrow="Офіційний порядок"
    title="Строки розгляду"
    introduction="Чинні строки та умови опрацювання звернень у громаді."
    :policy="data ?? null"
    :pending="pending"
    :failed="Boolean(error)"
    @retry="refresh()"
  />
</template>
