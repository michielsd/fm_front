<script setup lang="ts">
const destinations = [
  {
    title: 'Tekstselectie',
    description: 'Kies per gemeente of zoekopdrachten de website of de PDF van een document gebruiken.',
    to: '/tekstanalyse/tekstselectie',
    icon: 'i-lucide-list-checks'
  },
  {
    title: 'Tekstfragmenten',
    description: 'Bekijk je zoekopdrachten naar zinnen in de bron uit Tekstselectie. De zoekopdracht is niet hoofdlettergevoelig.',
    to: '/tekstanalyse/tekstfragmenten',
    icon: 'i-lucide-text-search'
  },
  {
    title: 'Samenvattingen',
    description: 'Vat per gemeente de tekstfragmenten of de hele gekozen tekst samen.',
    to: '/tekstanalyse/samenvattingen',
    icon: 'i-lucide-notebook-pen'
  }
]

useSeoMeta({
  title: 'Tekstanalyse',
  description: 'Analyseer teksten uit financiële documenten.'
})
</script>

<template>
  <UPage>
    <UPageHeader
      title="Tekstanalyse"
      description="Kies een onderdeel."
    />

    <UPageBody>
      <div class="flex w-full flex-col gap-3">
        <NuxtLink
          v-for="item in destinations"
          :key="item.to"
          :to="item.to"
          class="flex items-start gap-4 rounded-xl border border-default bg-elevated/40 px-4 py-4 transition-colors hover:bg-elevated"
        >
          <UIcon
            :name="item.icon"
            class="mt-0.5 size-5 shrink-0 text-primary"
          />
          <span>
            <span class="block font-medium text-highlighted">
              {{ item.title }}
            </span>
            <span class="mt-1 block text-sm text-muted">
              {{ item.description }}
            </span>
          </span>
        </NuxtLink>
      </div>
    </UPageBody>
  </UPage>
</template>
