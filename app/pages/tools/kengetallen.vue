<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { KengetallenRow, KengetallenWidgetSpec } from '~/types/kengetallen-widget'
import {
  defaultSelectedBegrotingen,
  filterRowsForTable,
  filterVisibleSeries,
  formatWaarde,
  isKengetallenWidgetSpec,
  listSelectableBegrotingen
} from '~/utils/kengetallenChart'

interface GemeenteCatalogEntry {
  code: string
  naam: string
}

interface CatalogPayload {
  gemeenten?: GemeenteCatalogEntry[]
  defaults?: {
    gemeente?: string
  }
  error?: string
}

const route = useRoute()
const router = useRouter()
const config = useRuntimeConfig()
const { apiFetch } = useAuth()

const gemeente = ref('')
const kengetal = ref('')
const conversationId = ref('')
const catalog = ref<GemeenteCatalogEntry[]>([])
const spec = ref<KengetallenWidgetSpec | null>(null)
const initialBegrotingen = route.query.begrotingen
const selectedBegrotingen = ref<string[]>(
  (typeof initialBegrotingen === 'string' ? initialBegrotingen : '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
)
const selectionKey = ref<string | null>(null)
const pending = ref(true)
const error = ref<string | null>(null)

let requestSerial = 0
let queryQueue: Promise<void> = Promise.resolve()

function queryString(value: unknown) {
  return typeof value === 'string' ? value : ''
}

const gemeenteItems = computed(() =>
  catalog.value.map(entry => ({
    label: `${entry.naam} (${entry.code})`,
    value: entry.code
  }))
)

const kengetalItems = computed(() =>
  (spec.value?.options.kengetallen ?? []).map(value => ({ label: value, value }))
)

const availableBegrotingen = computed(() =>
  spec.value
    ? listSelectableBegrotingen(spec.value.series, spec.value.options.begrotingen)
    : []
)

const begrotingItems = computed(() =>
  availableBegrotingen.value.map(value => ({ label: value, value }))
)

const visibleSeries = computed(() =>
  spec.value ? filterVisibleSeries(spec.value.series, selectedBegrotingen.value) : []
)

const visibleRows = computed(() =>
  spec.value ? filterRowsForTable(spec.value.rows, selectedBegrotingen.value) : []
)

const tableColumns = computed<TableColumn<KengetallenRow>[]>(() => [
  { accessorKey: 'begroting', header: 'Begroting' },
  { accessorKey: 'jaar', header: 'Jaar' },
  { accessorKey: 'type_raming', header: 'Type raming' },
  {
    accessorKey: 'waarde',
    header: 'Waarde',
    cell: ({ row }) => formatWaarde(row.getValue('waarde') as string | null)
  }
])

const pageDescription = computed(() => {
  if (spec.value) {
    return `${spec.value.gemeente_naam}: ${spec.value.kengetal}.`
  }
  return 'Bekijk gemeentelijke kengetallen als grafiek en tabel.'
})

watch(
  () => [spec.value?.gemeente, spec.value?.kengetal, availableBegrotingen.value] as const,
  ([nextGemeente, nextKengetal, available]) => {
    if (!nextGemeente || !nextKengetal) {
      return
    }
    const key = `${nextGemeente}:${nextKengetal}`
    const allowed = new Set(available)
    const kept = selectedBegrotingen.value.filter(value => allowed.has(value))
    if (selectionKey.value !== key) {
      selectedBegrotingen.value = kept.length > 0
        ? kept
        : defaultSelectedBegrotingen(available)
      selectionKey.value = key
      return
    }
    selectedBegrotingen.value = kept
  },
  { immediate: true }
)

function scheduleQuerySync(serial: number, nextGemeente: string, nextKengetal: string) {
  queryQueue = queryQueue.then(async () => {
    if (serial !== requestSerial) {
      return
    }
    const query: Record<string, string> = {
      gemeente: nextGemeente,
      kengetal: nextKengetal
    }
    if (conversationId.value) {
      query.conversation = conversationId.value
    }
    await router.replace({ path: '/tools/kengetallen', query })
  }).catch(() => undefined)
}

async function fetchCatalog() {
  const response = await apiFetch(`${config.public.apiBase}/api/begrotingsanalyse/catalog/`)
  const payload = await response.json().catch(() => null) as CatalogPayload | null
  if (!response.ok || !payload || payload.error || !payload.defaults?.gemeente) {
    throw new Error(payload?.error ?? `Request failed (${response.status})`)
  }
  return payload
}

async function loadChart(nextGemeente: string, nextKengetal = '') {
  const current = ++requestSerial
  pending.value = true
  error.value = null
  gemeente.value = nextGemeente
  if (nextKengetal) {
    kengetal.value = nextKengetal
  }
  try {
    const params = new URLSearchParams({ gemeente: nextGemeente })
    if (nextKengetal) {
      params.set('kengetal', nextKengetal)
    }
    const response = await apiFetch(`${config.public.apiBase}/api/kengetallen-chart/?${params.toString()}`)
    const payload = await response.json().catch(() => null)
    if (current !== requestSerial) {
      return
    }
    if (!response.ok || !isKengetallenWidgetSpec(payload)) {
      const message = payload && typeof payload === 'object' && 'error' in payload
        ? String(payload.error)
        : `Request failed (${response.status})`
      throw new Error(message)
    }
    spec.value = payload
    gemeente.value = payload.gemeente
    kengetal.value = payload.kengetal
    if (!catalog.value.some(entry => entry.code === payload.gemeente)) {
      catalog.value = [
        ...catalog.value,
        { code: payload.gemeente, naam: payload.gemeente_naam }
      ]
    }
    scheduleQuerySync(current, payload.gemeente, payload.kengetal)
  } catch (err) {
    if (current !== requestSerial) {
      return
    }
    error.value = err instanceof Error ? err.message : 'Kengetallen laden mislukt'
    if (spec.value) {
      gemeente.value = spec.value.gemeente
      kengetal.value = spec.value.kengetal
    }
  } finally {
    if (current === requestSerial) {
      pending.value = false
    }
  }
}

async function loadPage() {
  pending.value = true
  error.value = null
  const requestedGemeente = queryString(route.query.gemeente)
  const requestedKengetal = queryString(route.query.kengetal)
  try {
    const catalogPayload = await fetchCatalog()
    catalog.value = catalogPayload.gemeenten ?? []
    const entry = catalog.value.find(item =>
      item.code === requestedGemeente || item.naam === requestedGemeente
    )
    if (requestedGemeente && !entry) {
      throw new Error(`Onbekende gemeente: ${requestedGemeente}`)
    }
    const selectedCode = entry?.code ?? catalogPayload.defaults?.gemeente ?? ''
    if (!selectedCode) {
      throw new Error('Geen gemeente beschikbaar')
    }
    await loadChart(selectedCode, requestedGemeente ? requestedKengetal : '')
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Opties laden mislukt'
    pending.value = false
  }
}

function onGemeenteChange(value: string | undefined) {
  if (!value || value === gemeente.value) {
    return
  }
  void loadChart(value)
}

function onKengetalChange(value: string | undefined) {
  if (!value || value === kengetal.value || !gemeente.value) {
    return
  }
  void loadChart(gemeente.value, value)
}

const handoffParams = computed(() => {
  if (!spec.value?.gemeente || !spec.value.kengetal) {
    return null
  }
  const params: Record<string, string> = {
    gemeente: spec.value.gemeente,
    kengetal: spec.value.kengetal
  }
  if (selectedBegrotingen.value.length > 0) {
    params.begrotingen = selectedBegrotingen.value.join(',')
  }
  return params
})

const handoffTitle = computed(() => {
  if (!spec.value) {
    return 'Kengetallen'
  }
  return `${spec.value.kengetal} ${spec.value.gemeente_naam}`.trim()
})

function onHandoffError(message: string) {
  error.value = message
}

onMounted(() => {
  conversationId.value = queryString(route.query.conversation)
  void loadPage()
})

useSeoMeta({
  title: 'Kengetallen',
  description: 'Bekijk gemeentelijke kengetallen als grafiek en tabel.'
})
</script>

<template>
  <UPage>
    <UPageHeader
      title="Kengetallen"
      :description="pageDescription"
    >
      <template #links>
        <ToolsChatHandoff
          v-if="handoffParams"
          tool="kengetallen"
          :conversation-id="conversationId"
          :ready="!pending && selectedBegrotingen.length > 0"
          :params="handoffParams"
          :title="handoffTitle"
          @error="onHandoffError"
        />
      </template>
    </UPageHeader>

    <UPageBody>
      <div class="flex w-full flex-col gap-4">
        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          title="Kengetallen laden mislukt"
          :description="error"
        />

        <div
          v-if="pending && gemeenteItems.length === 0"
          class="flex flex-col gap-4"
        >
          <div class="flex flex-wrap gap-3">
            <USkeleton class="h-14 min-w-64 flex-1 rounded-md" />
            <USkeleton class="h-14 min-w-64 flex-1 rounded-md" />
            <USkeleton class="h-14 min-w-64 flex-1 rounded-md" />
          </div>
          <USkeleton class="h-80 w-full rounded-xl" />
        </div>

        <p
          v-if="gemeenteItems.length > 0 && !conversationId"
          class="text-sm text-muted"
        >
          Terug naar chat verschijnt als je de tool vanuit een gesprek opent en stuurt deze selectie daarheen. Analyseer in chat opent een nieuw gesprek.
        </p>

        <div
          v-if="gemeenteItems.length > 0"
          class="flex flex-wrap items-end gap-3"
        >
          <UFormField
            label="Gemeente"
            class="min-w-72 flex-1"
          >
            <USelect
              :model-value="gemeente"
              :items="gemeenteItems"
              :loading="pending"
              class="w-full"
              @update:model-value="onGemeenteChange"
            />
          </UFormField>

          <UFormField
            label="Kengetal"
            class="min-w-64 flex-1"
          >
            <USelect
              :model-value="kengetal"
              :items="kengetalItems"
              :loading="pending"
              class="w-full"
              @update:model-value="onKengetalChange"
            />
          </UFormField>

          <UFormField
            label="Begrotingen"
            class="min-w-64 flex-1"
          >
            <USelect
              v-model="selectedBegrotingen"
              multiple
              :items="begrotingItems"
              :loading="pending"
              placeholder="Selecteer begrotingen"
              class="w-full"
            />
          </UFormField>
        </div>

        <USkeleton
          v-if="pending && !spec && gemeenteItems.length > 0"
          class="h-80 w-full rounded-xl"
        />

        <template v-if="spec">
          <div class="overflow-hidden rounded-xl border border-default bg-elevated/40">
            <div class="border-b border-default px-4 py-3">
              <p class="font-medium text-highlighted">
                {{ spec.kengetal }}
              </p>
              <p class="text-sm text-muted">
                {{ spec.gemeente_naam }}
              </p>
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
                Selecteer minimaal één begroting om de grafiek te tonen.
              </p>
            </div>
          </div>

          <div class="overflow-hidden rounded-xl border border-default bg-elevated/40">
            <div class="border-b border-default px-4 py-3">
              <p class="font-medium text-highlighted">
                Tabel
              </p>
            </div>
            <div class="px-4 py-4">
              <UTable
                v-if="visibleRows.length > 0"
                :data="visibleRows"
                :columns="tableColumns"
                sticky
                class="max-h-[70vh]"
              />
              <p
                v-else
                class="py-8 text-center text-sm text-muted"
              >
                Selecteer minimaal één begroting om de tabel te tonen.
              </p>
            </div>
          </div>
        </template>
      </div>
    </UPageBody>
  </UPage>
</template>
