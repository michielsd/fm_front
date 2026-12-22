<script setup lang="ts">
import type { KengetallenWidgetSpec } from '~/types/kengetallen-widget'
import {
  defaultSelectedBegrotingen,
  filterVisibleSeries,
  listSelectableBegrotingen
} from '~/utils/kengetallenChart'

const props = defineProps<{
  spec: KengetallenWidgetSpec
  showToolLink?: boolean
}>()

const { conversationId } = useChatStream()

const toolTo = computed(() => {
  if (!props.showToolLink || !props.spec.gemeente || !props.spec.kengetal) {
    return ''
  }
  const query = new URLSearchParams({
    gemeente: props.spec.gemeente,
    kengetal: props.spec.kengetal
  })
  if (props.spec.selected_begrotingen?.length) {
    query.set('begrotingen', props.spec.selected_begrotingen.join(','))
  }
  if (conversationId.value) {
    query.set('conversation', conversationId.value)
  }
  return `/tools/kengetallen?${query.toString()}`
})

const visibleSeries = computed(() => {
  const available = listSelectableBegrotingen(
    props.spec.series,
    props.spec.options.begrotingen
  )
  const requested = props.spec.selected_begrotingen ?? []
  const kept = requested.filter(value => available.includes(value))
  const selected = kept.length > 0 ? kept : defaultSelectedBegrotingen(available)
  return filterVisibleSeries(props.spec.series, selected)
})
</script>

<template>
  <div class="overflow-hidden rounded-xl border border-default bg-elevated/40">
    <div class="flex flex-wrap items-start justify-between gap-3 border-b border-default px-4 py-3">
      <div>
        <p class="font-medium text-highlighted">
          {{ spec.kengetal }}
        </p>
        <p class="text-sm text-muted">
          {{ spec.gemeente_naam }}
        </p>
      </div>

      <UButton
        v-if="toolTo"
        :to="toolTo"
        icon="i-lucide-sliders-horizontal"
        label="Open in de tool"
      />
    </div>

    <div class="px-4 py-4">
      <ChatKengetallenChart
        v-if="visibleSeries.length > 0"
        :series="visibleSeries"
      />
      <p
        v-else
        class="py-8 text-center text-sm text-muted"
      >
        Geen grafiekdata voor deze selectie.
      </p>
    </div>
  </div>
</template>
