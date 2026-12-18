<script setup lang="ts">
defineProps<{ readonly html: string }>()
</script>

<template>
  <!-- HTML is sanitized at the feature command boundary. -->
  <div class="dv-prose" v-html="html" />
</template>

