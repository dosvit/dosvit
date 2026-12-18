<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'

import { useAppealsClient } from '../../use-appeals-client'
import AppealsPolicyPage from '../components/AppealsPolicyPage.vue'

const client = useAppealsClient()
const { data, error, pending, refresh } = await useAsyncData(
  'appeals-public-rules',
  () => client.public.rules({}),
)

useHead({ title: 'Правила подання звернень · DOSVIT' })
</script>

<template>
  <AppealsPolicyPage
    eyebrow="Порядок участі"
    title="Правила подання"
    introduction="Вимоги до змісту та оформлення звернення, які діють у громаді."
    :policy="data ?? null"
    :pending="pending"
    :failed="Boolean(error)"
    @retry="refresh()"
  />
</template>
