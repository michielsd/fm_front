<script setup lang="ts">
defineProps<{
  kengetal: string
  gemeenteNaam: string
}>()
</script>

<template>
  <div class="overflow-hidden rounded-xl border border-default bg-elevated/40">
    <div class="flex items-start justify-between gap-3 border-b border-default px-4 py-3">
      <div class="space-y-1.5">
        <p class="font-medium text-highlighted">
          {{ kengetal }}
        </p>
        <p class="text-sm text-muted">
          {{ gemeenteNaam }}
        </p>
      </div>
      <USkeleton class="h-8 w-36 rounded-md" />
    </div>

    <div class="space-y-3 px-4 py-4">
      <USkeleton class="h-80 w-full rounded-lg" />
      <p class="text-center text-xs text-muted">
        Grafiek laden…
      </p>
    </div>
  </div>
</template>
