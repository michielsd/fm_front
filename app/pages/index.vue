<script setup lang="ts">
const destinations = [
  {
    title: 'Chat',
    description: 'Stel vragen over begrotingen en kengetallen.',
    to: '/chat',
    icon: 'i-lucide-message-square'
  },
  {
    title: 'Tools',
    description: 'Open hulpmiddelen zoals de begrotingsanalyse.',
    to: '/tools',
    icon: 'i-lucide-chart-column'
  },
  {
    title: 'Data viewer',
    description: 'Bekijk records uit de databronnen.',
    to: '/dataviewer',
    icon: 'i-lucide-database'
  },
  {
    title: 'Tekstanalyse',
    description: 'Kies bronnen en analyseer teksten uit financiële documenten.',
    to: '/tekstanalyse',
    icon: 'i-lucide-file-search'
  }
]

useSeoMeta({
  title: 'FIN monitor',
  description: 'Chat, tools, tekstanalyse en de data viewer voor gemeentelijke begrotingsgegevens.'
})
</script>

<template>
  <UPage>
    <UPageHeader
      title="FIN Monitor"
      description="Kies een optie."
    />

    <UPageBody>
      <UPageGrid>
        <UPageCard
          v-for="item in destinations"
          :key="item.to"
          :title="item.title"
          :description="item.description"
          :icon="item.icon"
          :to="item.to"
        />
      </UPageGrid>
    </UPageBody>
  </UPage>
</template>
