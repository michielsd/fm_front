<script setup lang="ts">
import {
  buildSelectorItems,
  preferredSelectorValue
} from '~/utils/dataTable'

interface SelectorDefinition {
  label?: string
  options: Record<string, string>
}

interface MaatstafRow {
  volumen: string
  gewicht_1: string | null
  gewicht_2: string | null
  gewicht_percentage: string | null
  volumen_1: string | null
  volumen_2: string | null
  volumen_percentage: string | null
  uitkeringsfactor_1: string | null
  uitkeringsfactor_2: string | null
  uitkeringsfactor_percentage: string | null
  product_1: string | null
  product_2: string | null
  product_verschil: string | null
}

interface ClusterComparison {
  cluster: string
  totaal_1: string | null
  totaal_2: string | null
  verschil: string | null
  percentage: string | null
  maatstaven: MaatstafRow[]
}

interface TotalComparison {
  totaal_1: string | null
  totaal_2: string | null
  verschil: string | null
  percentage: string | null
}

interface ComparisonPayload {
  name?: string
  circulaire_1_label?: string
  circulaire_2_label?: string
  clusters?: ClusterComparison[]
  totaal?: TotalComparison | null
  selectors?: Record<string, SelectorDefinition>
}

interface Filters {
  gemeente?: string
  circulaire_1?: string
  circulaire_2?: string
  jaar?: string
  prijzen_type?: string
}

const FILTER_FIELDS = ['gemeente', 'jaar', 'prijzen_type'] as const
const MONTH_RANK: Record<string, number> = { mei: 0, september: 1 }

function circulaireRank(value: string) {
  const [maand, jaar] = value.split('|')
  const year = Number(jaar)
  if (!Number.isFinite(year)) {
    return Number.MAX_SAFE_INTEGER
  }
  return year * 100 + (MONTH_RANK[maand ?? ''] ?? 99)
}

function circulaireValues(options: Record<string, string>) {
  return [...new Set(Object.values(options))].sort((a, b) => circulaireRank(a) - circulaireRank(b))
}

function alignCirculaires(
  values: string[],
  current: Filters,
  useQuery: boolean,
  options: Record<string, string>
) {
  const latest = values[values.length - 1]
  const previous = values.length > 1 ? values[values.length - 2] : latest
  if (!latest || !previous) {
    return current
  }

  let left = useQuery ? selectorFromQuery('circulaire_1', options) : current.circulaire_1
  let right = useQuery ? selectorFromQuery('circulaire_2', options) : current.circulaire_2
  if (!left || !values.includes(left)) {
    left = previous
  }
  if (!right || !values.includes(right)) {
    right = latest
  }
  if (circulaireRank(left) > circulaireRank(right)) {
    const swapped = left
    left = right
    right = swapped
  }
  if (values.length > 1 && circulaireRank(left) >= circulaireRank(right)) {
    const rightIndex = values.indexOf(right)
    if (rightIndex > 0) {
      left = values[rightIndex - 1] ?? previous
    } else {
      left = values[0] ?? previous
      right = values[1] ?? latest
    }
  }
  return { ...current, circulaire_1: left, circulaire_2: right }
}

const route = useRoute()
const config = useRuntimeConfig()
const { authedFetch } = useAuth()

const selectorValues = ref<Filters>({})
const selectorsInitialized = ref(false)
const expanded = ref<Record<string, boolean>>({})

function queryValue(field: string) {
  const value = route.query[field]
  return typeof value === 'string' ? value : ''
}

function selectorFromQuery(field: string, options: Record<string, string>) {
  const requested = queryValue(field)
  return requested && Object.values(options).includes(requested) ? requested : undefined
}

function circulaireSelectItems(field: 'circulaire_1' | 'circulaire_2', options: Record<string, string>) {
  const values = circulaireValues(options)
  const left = selectorValues.value.circulaire_1
  const right = selectorValues.value.circulaire_2
  const allowed = values.filter((value) => {
    if (values.length < 2) {
      return true
    }
    if (field === 'circulaire_1') {
      return !right || circulaireRank(value) < circulaireRank(right)
    }
    return !left || circulaireRank(value) > circulaireRank(left)
  })
  const labels = new Map(Object.entries(options).map(([label, value]) => [value, label]))
  return [...allowed].reverse().map(value => ({
    label: labels.get(value) ?? value,
    value
  }))
}

const filters = computed<Filters>(() => ({
  gemeente: selectorValues.value.gemeente,
  circulaire_1: selectorValues.value.circulaire_1,
  circulaire_2: selectorValues.value.circulaire_2,
  jaar: selectorValues.value.jaar,
  prijzen_type: selectorValues.value.prijzen_type
}))

const filtersComplete = computed(() =>
  Boolean(
    filters.value.gemeente
    && filters.value.circulaire_1
    && filters.value.circulaire_2
    && filters.value.jaar
    && filters.value.prijzen_type
  )
)

function buildUrl(base: string, current: Filters) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(current)) {
    if (value) {
      params.set(key, value)
    }
  }
  const query = params.toString()
  return query ? `${base}/api/au-vergelijking/?${query}` : `${base}/api/au-vergelijking/`
}

const url = computed(() => buildUrl(config.public.apiBase, filters.value))

const { data, pending, error } = useFetch<ComparisonPayload>(url, {
  key: () => `au-vergelijking:${url.value}`,
  watch: [url],
  $fetch: authedFetch
})

const selectorEntries = computed(() =>
  Object.entries(data.value?.selectors ?? {}).map(([field, definition]) => ({
    field,
    label: definition.label ?? field,
    options: definition.options ?? {}
  }))
)

watch(
  data,
  (payload) => {
    const selectors = payload?.selectors
    if (!selectors) {
      return
    }

    const next = { ...selectorValues.value }
    let changed = false
    for (const field of FILTER_FIELDS) {
      const definition = selectors[field]
      const options = definition?.options ?? {}
      const validValues = Object.values(options)
      if (validValues.length === 0) {
        continue
      }
      const current = next[field]
      const currentValid = Boolean(current && validValues.includes(current))
      if (selectorsInitialized.value && currentValid) {
        continue
      }
      const fromQuery = !selectorsInitialized.value ? selectorFromQuery(field, options) : undefined
      const value = fromQuery ?? preferredSelectorValue(field, options)
      if (value && value !== current) {
        next[field] = value
        changed = true
      }
    }

    const circulaireOptions = selectors.circulaire_2?.options ?? selectors.circulaire_1?.options ?? {}
    const orderedCirculaires = circulaireValues(circulaireOptions)
    if (orderedCirculaires.length > 0) {
      const aligned = alignCirculaires(
        orderedCirculaires,
        next,
        !selectorsInitialized.value,
        circulaireOptions
      )
      if (aligned.circulaire_1 !== next.circulaire_1 || aligned.circulaire_2 !== next.circulaire_2) {
        next.circulaire_1 = aligned.circulaire_1
        next.circulaire_2 = aligned.circulaire_2
        changed = true
      }
    }

    if (changed) {
      selectorValues.value = next
    }
    selectorsInitialized.value = true
  },
  { immediate: true }
)

watch(
  () => [
    selectorValues.value.circulaire_1,
    selectorValues.value.circulaire_2,
    data.value?.selectors?.circulaire_1?.options
  ],
  () => {
    if (!selectorsInitialized.value) {
      return
    }
    const options = data.value?.selectors?.circulaire_1?.options ?? {}
    const ordered = circulaireValues(options)
    if (ordered.length === 0) {
      return
    }
    const aligned = alignCirculaires(ordered, selectorValues.value, false, options)
    if (
      aligned.circulaire_1 !== selectorValues.value.circulaire_1
      || aligned.circulaire_2 !== selectorValues.value.circulaire_2
    ) {
      selectorValues.value = aligned
    }
  }
)

watch(filters, () => {
  expanded.value = {}
})

function toggleCluster(cluster: string) {
  expanded.value = {
    ...expanded.value,
    [cluster]: !expanded.value[cluster]
  }
}

function formatAmount(value: string | null | undefined) {
  if (value === null || value === undefined || value === '') {
    return ''
  }
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) {
    return ''
  }
  return numeric.toLocaleString('nl-NL', { maximumFractionDigits: 0 })
}

function formatDecimal(value: string | null | undefined) {
  if (value === null || value === undefined || value === '') {
    return ''
  }
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) {
    return ''
  }
  return numeric.toLocaleString('nl-NL', { maximumFractionDigits: 6 })
}

function formatPercent(value: string | null | undefined) {
  if (value === null || value === undefined || value === '') {
    return ''
  }
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) {
    return ''
  }
  return numeric.toLocaleString('nl-NL', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  })
}

const label1 = computed(() => data.value?.circulaire_1_label || 'Circulaire 1')
const label2 = computed(() => data.value?.circulaire_2_label || 'Circulaire 2')
const clusters = computed(() => data.value?.clusters ?? [])
const totaal = computed(() => {
  const row = data.value?.totaal
  if (!row || row.totaal_1 === null || row.totaal_2 === null) {
    return null
  }
  return row
})

useSeoMeta({
  title: 'AU-vergelijking',
  description: 'Vergelijk de algemene uitkering per cluster tussen twee circulaires.'
})
</script>

<template>
  <UPage>
    <UPageHeader
      title="AU-vergelijking"
      description="Vergelijk de algemene uitkering per cluster tussen twee circulaires. De rechterkolom is de latere circulaire. Een clustertotaal is de som van gewicht × volumen × uitkeringsfactor. Het verschil is de latere circulaire min de eerdere."
    />

    <UPageBody>
      <div class="w-full space-y-4">
        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          title="Vergelijking laden mislukt"
          :description="error.message"
        />

        <div
          v-if="pending && !data"
          class="flex items-center justify-center py-16 text-muted"
        >
          <UIcon
            name="i-lucide-loader-circle"
            class="size-6 animate-spin"
          />
        </div>

        <template v-else-if="data">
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
                v-model="selectorValues[selector.field as keyof Filters]"
                :items="selector.field === 'circulaire_1' || selector.field === 'circulaire_2'
                  ? circulaireSelectItems(selector.field, selector.options)
                  : buildSelectorItems(selector.options, selector.field)"
                value-key="value"
                label-key="label"
                :class="selector.field === 'gemeente' || selector.field === 'prijzen_type' ? 'w-full min-w-72' : undefined"
                :ui="selector.field === 'gemeente' || selector.field === 'prijzen_type' ? { content: 'min-w-fit' } : undefined"
              />
            </UFormField>
          </div>

          <UEmpty
            v-if="!filtersComplete"
            icon="i-lucide-filter"
            title="Kies filters"
            description="Kies een gemeente, twee circulaires, een jaar en een prijzentype."
          />

          <div
            v-else-if="pending && clusters.length === 0"
            class="flex items-center justify-center py-16 text-muted"
          >
            <UIcon
              name="i-lucide-loader-circle"
              class="size-6 animate-spin"
            />
          </div>

          <UEmpty
            v-else-if="clusters.length === 0"
            icon="i-lucide-git-compare"
            title="Geen clusters"
            description="Geen algemene uitkering per cluster voor deze selectie."
          />

          <div
            v-else
            class="overflow-x-auto rounded-xl border border-default"
          >
            <table class="w-full min-w-[42rem] border-collapse text-sm">
              <thead class="bg-elevated/60 text-left text-muted">
                <tr>
                  <th class="px-4 py-3 font-medium">
                    Cluster
                  </th>
                  <th class="px-4 py-3 text-right font-medium">
                    {{ label1 }}
                  </th>
                  <th class="px-4 py-3 text-right font-medium">
                    {{ label2 }}
                  </th>
                  <th class="px-4 py-3 text-right font-medium">
                    Verschil
                  </th>
                  <th class="px-4 py-3 text-right font-medium">
                    Percentage
                  </th>
                </tr>
              </thead>
              <tbody>
                <template
                  v-for="cluster in clusters"
                  :key="cluster.cluster"
                >
                  <tr class="border-t border-default">
                    <th
                      scope="row"
                      class="px-4 py-3 text-left font-medium text-highlighted"
                    >
                      <button
                        type="button"
                        class="inline-flex items-center gap-2"
                        :aria-expanded="Boolean(expanded[cluster.cluster])"
                        @click="toggleCluster(cluster.cluster)"
                      >
                        <UIcon
                          :name="expanded[cluster.cluster] ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
                          class="size-4 text-muted"
                        />
                        {{ cluster.cluster }}
                      </button>
                    </th>
                    <td class="px-4 py-3 text-right tabular-nums">
                      {{ formatAmount(cluster.totaal_1) }}
                    </td>
                    <td class="px-4 py-3 text-right tabular-nums">
                      {{ formatAmount(cluster.totaal_2) }}
                    </td>
                    <td class="px-4 py-3 text-right tabular-nums">
                      {{ formatAmount(cluster.verschil) }}
                    </td>
                    <td class="px-4 py-3 text-right tabular-nums">
                      {{ formatPercent(cluster.percentage) }}
                    </td>
                  </tr>
                  <tr v-if="expanded[cluster.cluster]">
                    <td
                      colspan="5"
                      class="bg-elevated/30 px-4 py-3"
                    >
                      <div class="overflow-x-auto">
                        <table class="w-full min-w-[64rem] border-collapse text-sm">
                          <thead class="text-left text-muted">
                            <tr>
                              <th
                                rowspan="2"
                                class="px-3 py-2 font-medium"
                              >
                                Maatstaf
                              </th>
                              <th
                                colspan="3"
                                class="px-3 py-2 text-center font-medium"
                              >
                                Gewicht
                              </th>
                              <th
                                colspan="3"
                                class="px-3 py-2 text-center font-medium"
                              >
                                Volumen
                              </th>
                              <th
                                colspan="3"
                                class="px-3 py-2 text-center font-medium"
                              >
                                Uitkeringsfactor
                              </th>
                              <th
                                colspan="3"
                                class="px-3 py-2 text-center font-medium"
                              >
                                Product
                              </th>
                            </tr>
                            <tr>
                              <template
                                v-for="group in 4"
                                :key="group"
                              >
                                <th class="px-3 py-2 text-right font-medium">
                                  {{ label1 }}
                                </th>
                                <th class="px-3 py-2 text-right font-medium">
                                  {{ label2 }}
                                </th>
                                <th class="px-3 py-2 text-right font-medium">
                                  {{ group === 4 ? 'Verschil' : '%' }}
                                </th>
                              </template>
                            </tr>
                          </thead>
                          <tbody>
                            <tr
                              v-for="row in cluster.maatstaven"
                              :key="row.volumen"
                              class="border-t border-default"
                            >
                              <th
                                scope="row"
                                class="px-3 py-2 text-left font-normal text-highlighted"
                              >
                                {{ row.volumen }}
                              </th>
                              <td class="px-3 py-2 text-right tabular-nums">
                                {{ formatDecimal(row.gewicht_1) }}
                              </td>
                              <td class="px-3 py-2 text-right tabular-nums">
                                {{ formatDecimal(row.gewicht_2) }}
                              </td>
                              <td class="px-3 py-2 text-right tabular-nums">
                                {{ formatPercent(row.gewicht_percentage) }}
                              </td>
                              <td class="px-3 py-2 text-right tabular-nums">
                                {{ formatDecimal(row.volumen_1) }}
                              </td>
                              <td class="px-3 py-2 text-right tabular-nums">
                                {{ formatDecimal(row.volumen_2) }}
                              </td>
                              <td class="px-3 py-2 text-right tabular-nums">
                                {{ formatPercent(row.volumen_percentage) }}
                              </td>
                              <td class="px-3 py-2 text-right tabular-nums">
                                {{ formatDecimal(row.uitkeringsfactor_1) }}
                              </td>
                              <td class="px-3 py-2 text-right tabular-nums">
                                {{ formatDecimal(row.uitkeringsfactor_2) }}
                              </td>
                              <td class="px-3 py-2 text-right tabular-nums">
                                {{ formatPercent(row.uitkeringsfactor_percentage) }}
                              </td>
                              <td class="px-3 py-2 text-right tabular-nums">
                                {{ formatAmount(row.product_1) }}
                              </td>
                              <td class="px-3 py-2 text-right tabular-nums">
                                {{ formatAmount(row.product_2) }}
                              </td>
                              <td class="px-3 py-2 text-right tabular-nums">
                                {{ formatAmount(row.product_verschil) }}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </td>
                  </tr>
                </template>
              </tbody>
              <tfoot v-if="totaal">
                <tr class="border-t border-default bg-elevated/60 font-medium">
                  <th
                    scope="row"
                    class="px-4 py-3 text-left"
                  >
                    Totaal
                  </th>
                  <td class="px-4 py-3 text-right tabular-nums">
                    {{ formatAmount(totaal.totaal_1) }}
                  </td>
                  <td class="px-4 py-3 text-right tabular-nums">
                    {{ formatAmount(totaal.totaal_2) }}
                  </td>
                  <td class="px-4 py-3 text-right tabular-nums">
                    {{ formatAmount(totaal.verschil) }}
                  </td>
                  <td class="px-4 py-3 text-right tabular-nums">
                    {{ formatPercent(totaal.percentage) }}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <p
            v-if="filtersComplete && clusters.length > 0"
            class="text-sm text-muted"
          >
            Percentages zijn leeg wanneer de waarde in circulaire 1 nul is. Bedragen zijn afgerond op hele euro's.
          </p>
        </template>
      </div>
    </UPageBody>
  </UPage>
</template>
