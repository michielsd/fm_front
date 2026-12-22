<script setup lang="ts">
import { h } from 'vue'
import type { TableColumn } from '@nuxt/ui'
import type { TableFilters } from '~/composables/useTables'
import {
  buildSelectorItems,
  columnLabel,
  formatCellValue,
  formatSortDirection,
  nextSortState,
  preferredSelectorValue,
  sortTableRows,
  tableColumnKeys,
  type SortState
} from '~/utils/dataTable'

const props = defineProps<{
  tableId: string
  title: string
  description: string
  emptyDescription: string
}>()

const route = useRoute()
const selectorValues = ref<TableFilters>({})
const handoffError = ref<string | null>(null)

const conversationId = computed(() =>
  typeof route.query.conversation === 'string' ? route.query.conversation : ''
)

const TOOL_BY_TABLE_ID = {
  au_per_maatstaf: 'au-per-maatstaf',
  cluster_totals: 'clustertotalen',
  uitkeringen: 'uitkeringen'
} as const

const tool = computed(() =>
  TOOL_BY_TABLE_ID[props.tableId as keyof typeof TOOL_BY_TABLE_ID] ?? 'clustertotalen'
)

function queryValue(field: string) {
  const value = route.query[field]
  return typeof value === 'string' ? value : ''
}

function selectorFromQuery(field: string, options: Record<string, string>) {
  const requested = queryValue(field)
  const values = Object.values(options)
  return requested && values.includes(requested) ? requested : undefined
}
const selectorsInitialized = ref(false)

const filters = computed<TableFilters>(() => ({
  gemeente: selectorValues.value.gemeente,
  circulaire: selectorValues.value.circulaire,
  jaar: selectorValues.value.jaar,
  prijzen_type: selectorValues.value.prijzen_type
}))

const filtersComplete = computed(() =>
  Boolean(
    filters.value.gemeente
    && filters.value.circulaire
    && filters.value.jaar
    && filters.value.prijzen_type
  )
)

const { tables, pending, error } = useTables(filters)

const selectedTable = computed(() =>
  tables.value.find(table => table.id === props.tableId) ?? null
)

const selectorEntries = computed(() => {
  const selectors = selectedTable.value?.selectors
  if (!selectors) {
    return []
  }

  return Object.entries(selectors).map(([field, definition]) => ({
    field,
    label: definition.label ?? field,
    options: definition.options
  }))
})

watch(
  tables,
  (list) => {
    const table = list.find(item => item.id === props.tableId) ?? list[0]
    if (!table?.selectors) {
      return
    }

    if (!selectorsInitialized.value) {
      const defaults: TableFilters = {}
      for (const [field, definition] of Object.entries(table.selectors)) {
        const key = field as keyof TableFilters
        const fromQuery = selectorFromQuery(field, definition.options)
        const preferred = fromQuery ?? preferredSelectorValue(field, definition.options)
        if (preferred) {
          defaults[key] = preferred
        }
      }
      selectorValues.value = defaults
      selectorsInitialized.value = true
      return
    }

    const next = { ...selectorValues.value }
    let changed = false
    for (const [field, definition] of Object.entries(table.selectors)) {
      const key = field as keyof TableFilters
      const current = next[key]
      const validValues = Object.values(definition.options)
      if (validValues.length === 0) {
        continue
      }

      if (!current || !validValues.includes(current)) {
        next[key] = selectorFromQuery(field, definition.options)
          ?? preferredSelectorValue(field, definition.options)
        changed = true
      }
    }
    if (changed) {
      selectorValues.value = next
    }
  },
  { immediate: true }
)

const selectorFieldNames = computed(
  () => new Set(Object.keys(selectedTable.value?.selectors ?? {}))
)

const sortState = ref<SortState>(
  props.tableId === 'uitkeringen' ? { key: 'soort', direction: 'asc' } : null
)

const handoffParams = computed(() => {
  if (!filtersComplete.value) {
    return null
  }
  return {
    gemeente: filters.value.gemeente ?? '',
    circulaire: filters.value.circulaire ?? '',
    jaar: filters.value.jaar ?? '',
    prijzen_type: filters.value.prijzen_type ?? ''
  }
})

const handoffTitle = computed(() => {
  const naam = selectedTable.value?.name || props.title
  return naam.slice(0, 120)
})

const displayedRows = computed(() => {
  const table = selectedTable.value
  const rows = (table?.rows ?? []) as Record<string, unknown>[]
  if (!table || rows.length === 0) {
    return rows
  }
  return sortTableRows(table.id, rows, sortState.value)
})

const columns = computed<TableColumn<Record<string, unknown>>[]>(() =>
  tableColumnKeys(displayedRows.value, selectorFieldNames.value).map(key => ({
    accessorKey: key,
    header: () => {
      const isActive = sortState.value?.key === key
      const direction = isActive ? sortState.value?.direction : undefined
      return h(
        'button',
        {
          type: 'button',
          class: 'inline-flex items-center gap-1 font-medium hover:underline',
          onClick: () => { sortState.value = nextSortState(sortState.value, key) }
        },
        [columnLabel(key), direction ? ` ${formatSortDirection(direction)}` : '']
      )
    },
    cell: ({ row }) => formatCellValue(row.getValue(key))
  }))
)

useSeoMeta({
  title: () => props.title,
  description: () => props.description
})
</script>

<template>
  <UPage>
    <UPageHeader
      :title="title"
      :description="description"
    >
      <template #links>
        <ToolsChatHandoff
          v-if="handoffParams"
          :tool="tool"
          :conversation-id="conversationId"
          :ready="!pending"
          :params="handoffParams"
          :title="handoffTitle"
          @error="handoffError = $event"
        />
      </template>
    </UPageHeader>

    <UPageBody>
      <div class="w-full space-y-4">
        <UAlert
          v-if="handoffError"
          color="error"
          variant="subtle"
          title="Chat openen mislukt"
          :description="handoffError"
        />

        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          title="Tabel laden mislukt"
          :description="error.message"
        />

        <div
          v-if="pending && !selectedTable"
          class="flex items-center justify-center py-16 text-muted"
        >
          <UIcon
            name="i-lucide-loader-circle"
            class="size-6 animate-spin"
          />
        </div>

        <template v-else-if="selectedTable">
          <div
            v-if="selectorEntries.length > 0"
            class="flex flex-wrap gap-4"
          >
            <UFormField
              v-for="selector in selectorEntries"
              :key="selector.field"
              :label="selector.label"
              :class="selector.field === 'gemeente' || selector.field === 'prijzen_type'
                ? 'min-w-72 max-w-lg flex-1'
                : 'min-w-48 max-w-xs flex-1'"
            >
              <USelect
                v-model="selectorValues[selector.field as keyof TableFilters]"
                :items="buildSelectorItems(selector.options, selector.field)"
                value-key="value"
                label-key="label"
                :class="selector.field === 'gemeente' || selector.field === 'prijzen_type' ? 'w-full min-w-72' : undefined"
                :ui="selector.field === 'gemeente' || selector.field === 'prijzen_type' ? { content: 'min-w-fit' } : undefined"
              />
            </UFormField>
          </div>

          <p
            v-if="!conversationId"
            class="text-sm text-muted"
          >
            Terug naar chat verschijnt als je de tool vanuit een gesprek opent en stuurt deze selectie daarheen. Analyseer in chat opent een nieuw gesprek.
          </p>

          <UEmpty
            v-if="!pending && !filtersComplete"
            icon="i-lucide-filter"
            title="Kies filters"
            description="Kies een gemeente, circulaire, jaar en prijzentype om de tabel te laden."
          />

          <UEmpty
            v-else-if="!pending && filtersComplete && (selectedTable.rows?.length ?? 0) === 0"
            icon="i-lucide-table"
            title="Geen rijen"
            :description="emptyDescription"
          />

          <div
            v-else
            class="overflow-x-auto"
          >
            <UTable
              :data="displayedRows"
              :columns="columns"
              :loading="pending"
              sticky
              class="max-h-[70vh]"
            />
          </div>
        </template>

        <UEmpty
          v-else-if="!pending"
          icon="i-lucide-table"
          title="Geen tabel"
          description="De API heeft deze tabel niet teruggegeven."
        />
      </div>
    </UPageBody>
  </UPage>
</template>
