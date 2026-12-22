<script setup lang="ts">
interface FragmentChoice {
  id: number
  name: string
  label: string
  searched_at: string | null
  hit_count: number
}

interface SummarySetBrief {
  id: number
  name: string
  fragment_query_id: number
  fragment_name: string
  label: string
  summary_count: number
  check_count: number
  updated_at: string
}

interface ListPayload {
  sets: SummarySetBrief[]
  fragment_queries: FragmentChoice[]
  error?: string
}

const route = useRoute()
const router = useRouter()
const config = useRuntimeConfig()
const { apiFetch } = useAuth()

const pending = ref(true)
const error = ref<string | null>(null)
const sets = ref<SummarySetBrief[]>([])

function updatedLabel(value: string) {
  return `Bijgewerkt op ${new Date(value).toLocaleString('nl-NL')}`
}

function summaryLabel(item: SummarySetBrief) {
  const summaries = `${item.summary_count} ${item.summary_count === 1 ? 'samenvatting' : 'samenvattingen'}`
  if (!item.check_count) {
    return summaries
  }
  const checks = `${item.check_count} ${item.check_count === 1 ? 'controle' : 'controles'}`
  return `${summaries} · ${checks}`
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok || !payload || payload.error) {
    throw new Error(payload?.error ?? `Request failed (${response.status})`)
  }
  return payload
}

async function loadList() {
  pending.value = true
  error.value = null
  try {
    const response = await apiFetch(`${config.public.apiBase}/api/samenvattingen/`)
    const payload = await readJson<ListPayload>(response)
    sets.value = payload.sets ?? []
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Samenvattingen laden mislukt'
  } finally {
    pending.value = false
  }
}

onMounted(() => {
  const requested = Number(route.query.id)
  if (requested) {
    void router.replace({
      path: '/tekstanalyse/samenvatting',
      query: { id: String(requested) }
    })
    return
  }
  void loadList()
})

useSeoMeta({
  title: 'Samenvattingen',
  description: 'Bekijk je opgeslagen samenvattingen van tekstfragmenten of de hele gekozen tekst.'
})
</script>

<template>
  <UPage>
    <UPageHeader
      title="Samenvattingen"
      description="Je opgeslagen samenvattingen. Open er een om de instructies te bewerken en gemeenten te laten samenvatten."
    >
      <template #links>
        <UButton
          to="/tekstanalyse"
          label="Tekstanalyse"
          color="neutral"
          variant="ghost"
          icon="i-lucide-arrow-left"
        />
        <UButton
          to="/tekstanalyse/samenvatting"
          label="Nieuw"
          icon="i-lucide-plus"
        />
      </template>
    </UPageHeader>

    <UPageBody>
      <div class="flex w-full flex-col gap-4">
        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          title="Samenvattingen mislukt"
          :description="error"
        />

        <div
          v-if="pending"
          class="flex items-center justify-center py-16 text-muted"
        >
          <UIcon
            name="i-lucide-loader-circle"
            class="size-6 animate-spin"
          />
        </div>

        <UEmpty
          v-else-if="sets.length === 0"
          icon="i-lucide-notebook-pen"
          title="Nog geen samenvattingen"
          description="Maak een samenvatting op basis van een tekstfragmentzoekopdracht."
        >
          <UButton
            to="/tekstanalyse/samenvatting"
            label="Nieuw"
            icon="i-lucide-plus"
          />
        </UEmpty>

        <div
          v-else
          class="flex w-full flex-col gap-3"
        >
          <NuxtLink
            v-for="item in sets"
            :key="item.id"
            :to="{ path: '/tekstanalyse/samenvatting', query: { id: String(item.id) } }"
            class="flex items-start gap-4 rounded-xl border border-default bg-elevated/40 px-4 py-4 transition-colors hover:bg-elevated"
          >
            <UIcon
              name="i-lucide-notebook-pen"
              class="mt-0.5 size-5 shrink-0 text-primary"
            />
            <span class="min-w-0 flex-1">
              <span class="block font-medium text-highlighted">
                {{ item.name }}
              </span>
              <span class="mt-1 block text-sm text-muted">
                {{ item.label }} · {{ item.fragment_name }}
              </span>
              <span class="mt-1 block text-sm text-muted">
                {{ summaryLabel(item) }} · {{ updatedLabel(item.updated_at) }}
              </span>
            </span>
          </NuxtLink>
        </div>
      </div>
    </UPageBody>
  </UPage>
</template>
