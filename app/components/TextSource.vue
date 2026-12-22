<script setup lang="ts">
const props = defineProps<{
  locator: string
  channel: string
  documentLabel: string
}>()

const href = computed(() =>
  props.channel === 'website' ? websiteHref(props.locator) : ''
)
const label = computed(() => {
  if (props.channel === 'pdf') {
    return pdfSourceLabel(props.documentLabel, props.locator)
  }
  return props.locator
})
</script>

<template>
  <a
    v-if="href"
    :href="href"
    target="_blank"
    rel="noreferrer"
    class="break-all text-primary"
  >
    {{ label }}
  </a>
  <span v-else>
    {{ label }}
  </span>
</template>
