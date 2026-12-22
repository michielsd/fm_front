<script setup lang="ts">
const {
  sources,
  selectedSources,
  pending,
  error,
  tekstanalyses,
  tekstanalysesPending,
  tekstanalysesError,
  selectedTekstanalyse,
  selectedSamenvatting,
  tekstanalyseSelected,
  chatModels,
  selectedModel,
  setSourceSelected,
  setSelectedModel,
  setTekstanalyseSelected,
  loadTekstanalyses
} = useChatSources()

const modelItems = computed(() => chatModels.value.map(item => ({
  label: item,
  value: item
})))

const menuOpen = ref(false)

function summaryKindLabel(kind: 'summary' | 'check') {
  return kind === 'check' ? 'Controle' : 'Samenvatting'
}

const menuItems = computed(() => {
  if (tekstanalysesPending.value) {
    return [{
      label: 'Tekstanalyses laden...',
      disabled: true
    }]
  }
  if (tekstanalysesError.value) {
    return [{
      label: tekstanalysesError.value,
      disabled: true
    }]
  }
  if (tekstanalyses.value.length === 0) {
    return [{
      label: 'Nog geen tekstanalyses',
      disabled: true
    }]
  }
  return tekstanalyses.value.map((item) => {
    const children = item.summaries.map(summary => ({
      label: summary.name,
      description: summaryKindLabel(summary.kind),
      onSelect: () => setTekstanalyseSelected(item.id, summary.id)
    }))
    return {
      label: item.name,
      description: `${item.label} · ${item.fragment_name}`,
      children: children.length > 0
        ? children
        : [{
            label: 'Geen samenvattingen',
            disabled: true
          }]
    }
  })
})

const menuLabel = computed(() => {
  if (selectedTekstanalyse.value && selectedSamenvatting.value) {
    return `${selectedTekstanalyse.value.name} · ${selectedSamenvatting.value.name}`
  }
  return 'Kies tekstanalyse'
})

watch(tekstanalyseSelected, async (selected) => {
  if (!selected) {
    menuOpen.value = false
    return
  }
  await loadTekstanalyses()
  if (!selectedSamenvatting.value) {
    menuOpen.value = true
  }
})

function onSourceSelected(slug: string, selected: boolean) {
  setSourceSelected(slug, selected)
}
</script>

<template>
  <div class="flex min-w-0 flex-1 flex-col gap-1">
    <div
      v-if="pending"
      class="text-xs text-muted"
    >
      Databronnen laden...
    </div>
    <p
      v-else-if="error"
      class="text-xs text-error"
    >
      {{ error }}
    </p>
    <div
      v-else
      class="flex min-w-0 flex-col gap-2"
    >
      <div class="flex flex-wrap items-center gap-3">
        <span class="text-xs font-medium text-muted">Databronnen</span>
        <UCheckbox
          v-for="source in sources"
          :key="source.slug"
          :model-value="selectedSources.includes(source.slug)"
          :label="source.label"
          @update:model-value="onSourceSelected(source.slug, Boolean($event))"
        />
        <UDropdownMenu
          v-if="tekstanalyseSelected"
          v-model:open="menuOpen"
          :items="menuItems"
          :content="{ align: 'start' }"
        >
          <UButton
            :label="menuLabel"
            color="neutral"
            variant="outline"
            size="xs"
            trailing-icon="i-lucide-chevron-down"
          />
        </UDropdownMenu>
      </div>
      <div
        v-if="modelItems.length > 0"
        class="flex items-center gap-3"
      >
        <span class="text-xs font-medium text-muted">Model</span>
        <USelect
          :model-value="selectedModel"
          :items="modelItems"
          value-key="value"
          label-key="label"
          size="xs"
          class="min-w-36"
          aria-label="Model"
          @update:model-value="setSelectedModel(String($event))"
        />
      </div>
    </div>
    <p
      v-if="!pending && selectedSources.length === 0"
      class="text-xs text-muted"
    >
      Kies minstens één databron om een vraag te stellen.
    </p>
    <p
      v-else-if="!pending && tekstanalyseSelected && !selectedSamenvatting"
      class="text-xs text-muted"
    >
      Kies een tekstanalyse en een samenvatting in het menu.
    </p>
  </div>
</template>
