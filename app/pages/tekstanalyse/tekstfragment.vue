<script setup lang="ts">
interface TextDocument {
  document_type: string
  fiscal_year: number
  label: string
  value: string
}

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

interface HitRow {
  code: string
  naam: string
  channel: 'website' | 'pdf'
  snippet_count: number
}

interface NamedGemeente {
  code: string
  naam: string
  channel?: 'website' | 'pdf'
}

interface QueryDetail extends QueryBrief {
  documents: TextDocument[]
  hits: HitRow[]
  misses: NamedGemeente[]
  missing: NamedGemeente[]
  counts: {
    hits: number
    misses: number
    missing: number
    snippets: number
  }
  error?: string
}

interface ListPayload {
  documents: TextDocument[]
  queries: QueryBrief[]
  error?: string
}

interface Snippet {
  title: string
  locator: string
  kind: string
  text: string
  terms: string[]
  from_image: boolean
  channel: string
}

interface SnippetPayload {
  snippets: Snippet[]
  error?: string
}

interface SearchStreamEvent {
  type: 'progress' | 'result' | 'error'
  done?: number
  total?: number
  detail?: QueryDetail
  error?: string
}

const CHANNEL_LABELS = {
  website: 'Website',
  pdf: 'PDF'
}

const route = useRoute()
const router = useRouter()
const config = useRuntimeConfig()
const { apiFetch } = useAuth()

const pending = ref(true)
const saving = ref(false)
const searching = ref(false)
const progressDone = ref(0)
const progressTotal = ref(0)
const error = ref<string | null>(null)
const documents = ref<TextDocument[]>([])
const selectedId = ref<number | null>(null)
const detail = ref<QueryDetail | null>(null)
const name = ref('')
const documentValue = ref('')
const phrases = ref('')
const gemeenteFilter = ref('')
const openCode = ref('')
const snippets = ref<Record<string, Snippet[]>>({})
const snippetPending = ref<Record<string, boolean>>({})

const documentItems = computed(() =>
  documents.value.map(document => ({
    label: document.label,
    value: document.value
  }))
)

const filteredHits = computed(() => {
  const query = gemeenteFilter.value.trim().toLocaleLowerCase('nl')
  const rows = detail.value?.hits ?? []
  if (!query) {
    return rows
  }
  return rows.filter(row =>
    row.naam.toLocaleLowerCase('nl').includes(query)
    || row.code.toLocaleLowerCase('nl').includes(query)
  )
})

const pageTitle = computed(() => detail.value?.name || 'Tekstfragment')

function phraseList(text: string) {
  return text.split('\n').map(term => term.trim()).filter(Boolean)
}

function documentKey(documentType: string, fiscalYear: number) {
  return `${documentType}:${fiscalYear}`
}

function selectedDocument() {
  return documents.value.find(document => document.value === documentValue.value) ?? documents.value[0] ?? null
}

function requestedId() {
  const value = Number(route.query.id)
  return Number.isInteger(value) && value > 0 ? value : null
}

function applyDetail(payload: QueryDetail) {
  detail.value = payload
  selectedId.value = payload.id
  name.value = payload.name
  phrases.value = payload.terms.join('\n')
  documentValue.value = documentKey(payload.document_type, payload.fiscal_year)
  documents.value = payload.documents ?? documents.value
  openCode.value = ''
  snippets.value = {}
}

function startNew() {
  selectedId.value = null
  detail.value = null
  name.value = ''
  phrases.value = ''
  openCode.value = ''
  snippets.value = {}
  if (documents.value[0]) {
    documentValue.value = documents.value[0].value
  }
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok || !payload || payload.error) {
    throw new Error(payload?.error ?? `Request failed (${response.status})`)
  }
  return payload
}

function parseSearchEvents(buffer: string, flush = false): { events: SearchStreamEvent[], remainder: string } {
  const events: SearchStreamEvent[] = []
  const chunks = buffer.split('\n\n')
  const remainder = flush ? '' : (chunks.pop() ?? '')
  for (const chunk of chunks) {
    const line = chunk.split('\n').find(item => item.startsWith('data: '))
    if (!line) {
      continue
    }
    try {
      events.push(JSON.parse(line.slice(6)) as SearchStreamEvent)
    } catch {
      continue
    }
  }
  return { events, remainder }
}

async function readSearchStream(response: Response): Promise<QueryDetail> {
  const contentType = response.headers.get('content-type') ?? ''
  if (!response.ok || !contentType.includes('text/event-stream')) {
    return readJson<QueryDetail>(response)
  }
  if (!response.body) {
    throw new Error('Zoeken mislukt')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let detailPayload: QueryDetail | null = null

  const applyEvents = (events: SearchStreamEvent[]) => {
    for (const event of events) {
      if (event.type === 'progress') {
        progressDone.value = event.done ?? progressDone.value
        progressTotal.value = event.total ?? progressTotal.value
      } else if (event.type === 'result' && event.detail) {
        detailPayload = event.detail
      } else if (event.type === 'error') {
        throw new Error(event.error ?? 'Zoeken mislukt')
      }
    }
  }

  while (true) {
    const { done, value } = await reader.read()
    if (value) {
      buffer += decoder.decode(value, { stream: !done })
    }
    const parsed = parseSearchEvents(buffer, done)
    buffer = parsed.remainder
    applyEvents(parsed.events)
    if (done) {
      break
    }
  }

  if (!detailPayload) {
    throw new Error('Zoeken mislukt')
  }
  return detailPayload
}

async function loadDocuments() {
  const response = await apiFetch(`${config.public.apiBase}/api/tekstfragmenten/`)
  const payload = await readJson<ListPayload>(response)
  documents.value = payload.documents ?? []
  if (!documentValue.value && documents.value[0]) {
    documentValue.value = documents.value[0].value
  }
}

async function loadDetail(queryId: number) {
  const response = await apiFetch(`${config.public.apiBase}/api/tekstfragmenten/${queryId}/`)
  const payload = await readJson<QueryDetail>(response)
  applyDetail(payload)
}

async function loadPage() {
  pending.value = true
  error.value = null
  try {
    const queryId = requestedId()
    if (queryId) {
      await loadDetail(queryId)
    } else {
      startNew()
      await loadDocuments()
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Tekstfragment laden mislukt'
  } finally {
    pending.value = false
  }
}

async function saveQuery() {
  const document = selectedDocument()
  if (!document) {
    return
  }
  saving.value = true
  error.value = null
  try {
    const body = {
      name: name.value,
      document_type: document.document_type,
      fiscal_year: document.fiscal_year,
      terms: phraseList(phrases.value)
    }
    const url = selectedId.value
      ? `${config.public.apiBase}/api/tekstfragmenten/${selectedId.value}/`
      : `${config.public.apiBase}/api/tekstfragmenten/`
    const response = await apiFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    const payload = await readJson<QueryDetail>(response)
    applyDetail(payload)
    if (String(route.query.id ?? '') !== String(payload.id)) {
      await router.replace({ query: { id: String(payload.id) } })
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Zoekopdracht opslaan mislukt'
  } finally {
    saving.value = false
  }
}

async function runSearch() {
  if (!selectedId.value) {
    await saveQuery()
  }
  if (!selectedId.value) {
    return
  }
  searching.value = true
  progressDone.value = 0
  progressTotal.value = 0
  error.value = null
  try {
    if (detail.value && (
      name.value.trim() !== detail.value.name
      || phrases.value.trim() !== detail.value.terms.join('\n')
      || documentValue.value !== documentKey(detail.value.document_type, detail.value.fiscal_year)
    )) {
      await saveQuery()
    }
    const response = await apiFetch(
      `${config.public.apiBase}/api/tekstfragmenten/${selectedId.value}/zoek/`,
      { method: 'POST' }
    )
    const payload = await readSearchStream(response)
    applyDetail(payload)
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Zoeken mislukt'
  } finally {
    searching.value = false
  }
}

async function removeQuery() {
  if (!selectedId.value || !window.confirm('Deze zoekopdracht en de gevonden fragmenten verwijderen?')) {
    return
  }
  saving.value = true
  error.value = null
  try {
    const response = await apiFetch(
      `${config.public.apiBase}/api/tekstfragmenten/${selectedId.value}/delete/`,
      { method: 'POST' }
    )
    await readJson<ListPayload>(response)
    await router.push('/tekstanalyse/tekstfragmenten')
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Verwijderen mislukt'
  } finally {
    saving.value = false
  }
}

async function toggleSnippets(code: string) {
  if (openCode.value === code) {
    openCode.value = ''
    return
  }
  openCode.value = code
  if (snippets.value[code] || !selectedId.value) {
    return
  }
  snippetPending.value = { ...snippetPending.value, [code]: true }
  try {
    const response = await apiFetch(
      `${config.public.apiBase}/api/tekstfragmenten/${selectedId.value}/gemeenten/${encodeURIComponent(code)}/`
    )
    const payload = await readJson<SnippetPayload>(response)
    snippets.value = { ...snippets.value, [code]: payload.snippets ?? [] }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Fragmenten laden mislukt'
  } finally {
    snippetPending.value = { ...snippetPending.value, [code]: false }
  }
}

watch(() => route.query.id, (nextId) => {
  const queryId = Number(nextId)
  if (Number.isInteger(queryId) && queryId > 0 && queryId === selectedId.value) {
    return
  }
  if (!nextId && selectedId.value === null && !pending.value) {
    return
  }
  void loadPage()
})

onMounted(() => {
  void loadPage()
})

useSeoMeta({
  title: pageTitle,
  description: 'Zoek op zinnen en bekijk de passages in de bron uit Tekstselectie. De zoekopdracht is niet hoofdlettergevoelig.'
})
</script>

<template>
  <UPage>
    <UPageHeader
      :title="pageTitle"
      description="Zoek op zinnen in de bron die per gemeente in Tekstselectie is gekozen. Een zin telt alleen als heel woord. De zoekopdracht is niet hoofdlettergevoelig."
    >
      <template #links>
        <UButton
          to="/tekstanalyse/tekstfragmenten"
          label="Tekstfragmenten"
          color="neutral"
          variant="ghost"
          icon="i-lucide-arrow-left"
        />
        <UButton
          to="/tekstanalyse/tekstfragment"
          label="Nieuw"
          color="neutral"
          variant="outline"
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
          title="Tekstfragment mislukt"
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

        <template v-else>
          <div class="flex flex-col gap-3 rounded-xl border border-default bg-elevated/40 px-4 py-4">
            <div class="flex flex-wrap items-end gap-3">
              <UFormField
                label="Naam"
                class="min-w-64 flex-1"
              >
                <UInput
                  v-model="name"
                  class="w-full"
                  maxlength="160"
                />
              </UFormField>
              <UFormField
                label="Document"
                class="min-w-56 flex-1"
              >
                <USelect
                  v-model="documentValue"
                  :items="documentItems"
                  value-key="value"
                  label-key="label"
                  class="w-full"
                />
              </UFormField>
            </div>
            <UFormField label="Zinnen">
              <UTextarea
                v-model="phrases"
                :rows="4"
                class="w-full"
                placeholder="Eén zin per regel"
              />
            </UFormField>
            <p class="text-sm text-muted">
              Een pagina telt mee als één van deze zinnen er als heel woord in staat. De zoekopdracht is niet hoofdlettergevoelig en gebruikt de website of PDF uit Tekstselectie.
            </p>
            <div class="flex flex-wrap gap-2">
              <UButton
                label="Opslaan"
                icon="i-lucide-save"
                :loading="saving"
                :disabled="searching"
                @click="saveQuery"
              />
              <UButton
                label="Zoeken"
                icon="i-lucide-search"
                :loading="searching"
                :disabled="saving"
                @click="runSearch"
              />
              <UButton
                v-if="selectedId"
                label="Verwijderen"
                color="neutral"
                variant="outline"
                :disabled="saving || searching"
                @click="removeQuery"
              />
            </div>
          </div>

          <div
            v-if="searching"
            class="flex flex-col gap-2"
          >
            <UProgress
              :model-value="progressDone"
              :max="Math.max(progressTotal, 1)"
            />
            <p class="text-sm text-muted">
              {{ progressDone }} van {{ progressTotal || '…' }} verwerkt
            </p>
          </div>

          <template v-if="detail?.searched_at">
            <p class="text-sm text-muted">
              {{ detail.counts.hits }} gemeenten met een treffer,
              {{ detail.counts.snippets }} fragmenten,
              {{ detail.counts.misses }} met tekst zonder treffer,
              {{ detail.counts.missing }} zonder opgeslagen tekst.
            </p>

            <UFormField
              label="Gemeente zoeken"
              class="min-w-64 max-w-sm"
            >
              <UInput
                v-model="gemeenteFilter"
                icon="i-lucide-search"
                placeholder="Naam of code"
                class="w-full"
              />
            </UFormField>

            <UEmpty
              v-if="detail.hits.length === 0"
              icon="i-lucide-search"
              title="Geen treffers"
              description="Geen gemeente heeft deze zinnen in de gekozen bron."
            />

            <div
              v-for="row in filteredHits"
              :key="row.code"
              class="rounded-xl border border-default px-4 py-3"
            >
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p class="font-medium text-highlighted">
                    {{ row.naam }}
                    <span class="ml-2 text-sm font-normal text-muted">{{ row.code }}</span>
                  </p>
                  <p class="text-sm text-muted">
                    {{ row.snippet_count }} {{ row.snippet_count === 1 ? 'fragment' : 'fragmenten' }}
                    · {{ CHANNEL_LABELS[row.channel] }}
                  </p>
                </div>
                <UButton
                  :label="openCode === row.code ? 'Verberg fragmenten' : 'Toon fragmenten'"
                  color="neutral"
                  variant="outline"
                  size="sm"
                  @click="toggleSnippets(row.code)"
                />
              </div>
              <div
                v-if="openCode === row.code"
                class="mt-3 flex flex-col gap-3"
              >
                <p
                  v-if="snippetPending[row.code]"
                  class="text-sm text-muted"
                >
                  Fragmenten laden…
                </p>
                <article
                  v-for="(snippet, index) in snippets[row.code] ?? []"
                  :key="`${row.code}-${index}`"
                  class="rounded-lg border border-default bg-elevated/40 px-3 py-3"
                >
                  <p class="text-sm">
                    <TextSource
                      class="font-medium"
                      :locator="snippet.locator"
                      :channel="snippet.channel || row.channel"
                      :document-label="detail.label"
                    />
                    <span class="ml-2 text-muted">{{ snippet.terms.join(', ') }}</span>
                  </p>
                  <pre
                    v-if="snippet.kind === 'table'"
                    class="mt-2 whitespace-pre-wrap font-sans text-sm"
                  >{{ snippet.text }}</pre>
                  <p
                    v-else
                    class="mt-2 whitespace-pre-wrap text-sm"
                  >
                    {{ snippet.text }}
                  </p>
                </article>
              </div>
            </div>

            <details
              v-if="detail.misses.length > 0"
              class="rounded-xl border border-default px-4 py-3"
            >
              <summary class="cursor-pointer text-sm font-medium">
                {{ detail.misses.length }} gemeenten met tekst zonder treffer
              </summary>
              <ul class="mt-2 text-sm text-muted">
                <li
                  v-for="item in detail.misses"
                  :key="item.code"
                >
                  {{ item.naam }} {{ item.code }}
                </li>
              </ul>
            </details>

            <details
              v-if="detail.missing.length > 0"
              class="rounded-xl border border-default px-4 py-3"
            >
              <summary class="cursor-pointer text-sm font-medium">
                {{ detail.missing.length }} gemeenten zonder opgeslagen tekst
              </summary>
              <ul class="mt-2 text-sm text-muted">
                <li
                  v-for="item in detail.missing"
                  :key="item.code"
                >
                  {{ item.naam }} {{ item.code }}
                </li>
              </ul>
            </details>
          </template>

          <UEmpty
            v-else-if="detail"
            icon="i-lucide-text-search"
            title="Nog niet gezocht"
            description="Sla de zinnen op en kies Zoeken om de fragmenten te bewaren."
          />
        </template>
      </div>
    </UPageBody>
  </UPage>
</template>
