<script setup lang="ts">
defineProps<{ readonly html: string }>()
</script>

<template>
  <div class="dv-prose" v-html="html" />
</template>

