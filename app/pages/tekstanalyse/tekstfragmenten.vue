<script setup lang="ts">
interface QueryBrief {
  id: number
  name: string
  fiscal_year: number
  document_type: string
  label: string
  terms: string[]
  searched_at: string | null
  hit_count: number
}

interface ListPayload {
  queries: QueryBrief[]
  error?: string
}

const route = useRoute()
const router = useRouter()
const config = useRuntimeConfig()
const { apiFetch } = useAuth()

const pending = ref(true)
const error = ref<string | null>(null)
const queries = ref<QueryBrief[]>([])

function termsLabel(terms: string[]) {
  return terms.join(', ')
}

function searchedLabel(value: string | null) {
  if (!value) {
    return 'Nog niet gezocht'
  }
  return `Gezocht op ${new Date(value).toLocaleString('nl-NL')}`
}

function hitLabel(item: QueryBrief) {
  if (!item.searched_at) {
    return 'Nog geen fragmenten'
  }
  return `${item.hit_count} ${item.hit_count === 1 ? 'gemeente' : 'gemeenten'} met een treffer`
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
    const response = await apiFetch(`${config.public.apiBase}/api/tekstfragmenten/`)
    const payload = await readJson<ListPayload>(response)
    queries.value = payload.queries ?? []
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Tekstfragmenten laden mislukt'
  } finally {
    pending.value = false
  }
}

onMounted(() => {
  const requested = Number(route.query.id)
  if (requested) {
    void router.replace({
      path: '/tekstanalyse/tekstfragment',
      query: { id: String(requested) }
    })
    return
  }
  void loadList()
})

useSeoMeta({
  title: 'Tekstfragmenten',
  description: 'Bekijk je opgeslagen zoekopdrachten naar zinnen in financiële documenten.'
})
</script>

<template>
  <UPage>
    <UPageHeader
      title="Tekstfragmenten"
      description="Je opgeslagen zoekopdrachten. Open een zoekopdracht om de fragmenten te bekijken of opnieuw te zoeken."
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
          to="/tekstanalyse/tekstfragment"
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
          title="Tekstfragmenten mislukt"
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
          v-else-if="queries.length === 0"
          icon="i-lucide-text-search"
          title="Nog geen zoekopdrachten"
          description="Maak een zoekopdracht om fragmenten in de gekozen bronnen te bewaren."
        >
          <UButton
            to="/tekstanalyse/tekstfragment"
            label="Nieuw"
            icon="i-lucide-plus"
          />
        </UEmpty>

        <div
          v-else
          class="flex w-full flex-col gap-3"
        >
          <NuxtLink
            v-for="item in queries"
            :key="item.id"
            :to="{ path: '/tekstanalyse/tekstfragment', query: { id: String(item.id) } }"
            class="flex items-start gap-4 rounded-xl border border-default bg-elevated/40 px-4 py-4 transition-colors hover:bg-elevated"
          >
            <UIcon
              name="i-lucide-text-search"
              class="mt-0.5 size-5 shrink-0 text-primary"
            />
            <span class="min-w-0 flex-1">
              <span class="block font-medium text-highlighted">
                {{ item.name }}
              </span>
              <span class="mt-1 block text-sm text-muted">
                {{ item.label }}
                <span v-if="item.terms.length > 0">
                  · {{ termsLabel(item.terms) }}
                </span>
              </span>
              <span class="mt-1 block text-sm text-muted">
                {{ hitLabel(item) }}
                · {{ searchedLabel(item.searched_at) }}
              </span>
            </span>
          </NuxtLink>
        </div>
      </div>
    </UPageBody>
  </UPage>
</template>
