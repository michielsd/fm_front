<script setup lang="ts">
interface FragmentChoice {
  id: number
  name: string
  label: string
  searched_at: string | null
  hit_count: number
}

interface SummaryBrief {
  id: number
  name: string
  kind: 'summary' | 'check'
  reviews_id: number | null
  instruction: string
  source: 'snippets' | 'document'
  summary_model: string
  position: number
}

interface FindingRow {
  code: string
  naam: string
  channel: 'website' | 'pdf'
  snippet_count: number
  state: 'ready' | 'stale' | 'failed' | 'pending'
  mentioned: boolean | null
  facts: string
  quote: string
  locator: string
  model: string
  error: string
  corrected: boolean
}

interface CheckRow {
  code: string
  naam: string
  channel: 'website' | 'pdf'
  snippet_count: number
  state: 'ready' | 'stale' | 'failed' | 'pending'
  facts: string
  locator: string
  reason: string
  proposed_facts: string
  model: string
  error: string
  corrected: boolean
  reviews_id: number | null
}

interface NamedGemeente {
  code: string
  naam: string
}

interface FirstRecord {
  code: string
  naam: string
  channel: 'website' | 'pdf'
  pages: number
  chars: number
}

interface SummaryDetail extends SummaryBrief {
  counts: {
    hits: number
    ready: number
    stale: number
    failed: number
    pending: number
    misses: number
    missing: number
    remaining: number
    wrong?: number
  }
  rows: Array<FindingRow | CheckRow>
  misses: NamedGemeente[]
  missing: NamedGemeente[]
  first_record: FirstRecord | null
  prompt_chars: number
}

interface SetDetail {
  id: number
  name: string
  fragment_query_id: number
  fragment_query: {
    id: number
    name: string
    label: string
    terms: string[]
    searched_at: string | null
    hit_count: number
  }
  fragment_queries: FragmentChoice[]
  models: {
    summary: string
    choices: string[]
  }
  summaries: SummaryBrief[]
  summary: SummaryDetail
  error?: string
}

interface ListPayload {
  sets: unknown[]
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

interface MaterialPayload {
  snippets: Snippet[]
  error?: string
}

interface SearchStreamEvent {
  type: 'progress' | 'result' | 'error'
  done?: number
  total?: number
  detail?: SetDetail
  error?: string
}

interface ChildDraft {
  name: string
  instruction: string
  source: 'snippets' | 'document'
  summary_model: string
  reviews_id: number | null
  limit: string
}

const CHANNEL_LABELS = {
  website: 'Website',
  pdf: 'PDF'
}

const SOURCE_ITEMS = [
  { label: 'Tekstfragmenten', value: 'snippets' },
  { label: 'Hele tekst', value: 'document' }
]

const route = useRoute()
const router = useRouter()
const config = useRuntimeConfig()
const { apiFetch } = useAuth()

const pending = ref(true)
const saving = ref(false)
const runningId = ref<number | null>(null)
const progressDone = ref(0)
const progressTotal = ref(0)
const error = ref<string | null>(null)
const detail = ref<SetDetail | null>(null)
const name = ref('')
const fragmentQueryId = ref<number | null>(null)
const newSummaryName = ref('')
const newCheckName = ref('')
const newCheckReviewsId = ref<number | null>(null)
const openIds = ref<number[]>([])
const childDetails = ref<Record<number, SummaryDetail>>({})
const drafts = ref<Record<number, ChildDraft>>({})
const filters = ref<Record<number, string>>({})
const openMaterial = ref('')
const snippets = ref<Record<string, Snippet[]>>({})
const snippetPending = ref<Record<string, boolean>>({})
const corrections = ref<Record<string, string>>({})

const pageTitle = computed(() => detail.value?.name || 'Samenvatting')
const running = computed(() => runningId.value !== null)
const fragmentItems = computed(() =>
  (detail.value?.fragment_queries ?? []).map(item => ({
    label: `${item.name} · ${item.label}`,
    value: item.id
  }))
)
const modelItems = computed(() =>
  (detail.value?.models.choices ?? []).map(item => ({
    label: item,
    value: item
  }))
)
const summaryChoices = computed(() =>
  (detail.value?.summaries ?? [])
    .filter(item => item.kind === 'summary')
    .map(item => ({
      label: item.name,
      value: item.id
    }))
)

function requestedId() {
  const value = Number(route.query.id)
  return Number.isInteger(value) && value > 0 ? value : null
}

function requestedSummaryId() {
  const value = Number(route.query.samenvatting)
  return Number.isInteger(value) && value > 0 ? value : null
}

function latestId(payload: SetDetail) {
  return payload.summaries[payload.summaries.length - 1]?.id ?? payload.summary.id
}

function emptyDraft(): ChildDraft {
  return {
    name: '',
    instruction: '',
    source: 'snippets',
    summary_model: '',
    reviews_id: null,
    limit: ''
  }
}

function draftFrom(child: SummaryDetail | SummaryBrief): ChildDraft {
  return {
    name: child.name,
    instruction: child.instruction,
    source: child.source,
    summary_model: child.summary_model,
    reviews_id: child.reviews_id,
    limit: drafts.value[child.id]?.limit ?? ''
  }
}

function draftOf(id: number): ChildDraft {
  return drafts.value[id] ?? emptyDraft()
}

function childOf(id: number): SummaryDetail {
  return childDetails.value[id] ?? emptySummary()
}

function applySet(payload: SetDetail, openId?: number | null) {
  detail.value = payload
  name.value = payload.name
  fragmentQueryId.value = payload.fragment_query_id
  childDetails.value = {
    ...childDetails.value,
    [payload.summary.id]: payload.summary
  }
  drafts.value = {
    ...drafts.value,
    [payload.summary.id]: draftFrom(payload.summary)
  }
  if (!newCheckReviewsId.value) {
    newCheckReviewsId.value = payload.summaries.find(item => item.kind === 'summary')?.id ?? null
  }
  const target = openId ?? requestedSummaryId() ?? latestId(payload)
  openIds.value = target ? [target] : []
  openMaterial.value = ''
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

async function readSearchStream(response: Response): Promise<SetDetail> {
  const contentType = response.headers.get('content-type') ?? ''
  if (!response.ok || !contentType.includes('text/event-stream')) {
    return readJson<SetDetail>(response)
  }
  if (!response.body) {
    throw new Error('Uitvoeren mislukt')
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let detailPayload: SetDetail | null = null
  const applyEvents = (events: SearchStreamEvent[]) => {
    for (const event of events) {
      if (event.type === 'progress') {
        progressDone.value = event.done ?? progressDone.value
        progressTotal.value = event.total ?? progressTotal.value
      } else if (event.type === 'result' && event.detail) {
        detailPayload = event.detail
      } else if (event.type === 'error') {
        throw new Error(event.error ?? 'Uitvoeren mislukt')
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
    throw new Error('Uitvoeren mislukt')
  }
  return detailPayload
}

async function loadPage() {
  pending.value = true
  error.value = null
  try {
    const setId = requestedId()
    if (!setId) {
      const response = await apiFetch(`${config.public.apiBase}/api/samenvattingen/`)
      const payload = await readJson<SetDetail & { fragment_queries: FragmentChoice[] }>(response)
      detail.value = {
        id: 0,
        name: '',
        fragment_query_id: payload.fragment_queries?.[0]?.id ?? 0,
        fragment_query: {
          id: 0,
          name: '',
          label: '',
          terms: [],
          searched_at: null,
          hit_count: 0
        },
        fragment_queries: payload.fragment_queries ?? [],
        models: { summary: '', choices: [] },
        summaries: [],
        summary: emptySummary()
      }
      name.value = ''
      fragmentQueryId.value = payload.fragment_queries?.[0]?.id ?? null
      openIds.value = []
      childDetails.value = {}
      drafts.value = {}
      return
    }
    const params = new URLSearchParams()
    const summaryId = requestedSummaryId()
    if (summaryId) {
      params.set('samenvatting', String(summaryId))
    }
    const response = await apiFetch(`${config.public.apiBase}/api/samenvattingen/${setId}/?${params}`)
    const payload = await readJson<SetDetail>(response)
    applySet(payload)
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Samenvatting laden mislukt'
  } finally {
    pending.value = false
  }
}

function emptySummary(): SummaryDetail {
  return {
    id: 0,
    name: '',
    kind: 'summary',
    reviews_id: null,
    instruction: '',
    source: 'snippets',
    summary_model: '',
    position: 0,
    counts: {
      hits: 0,
      ready: 0,
      stale: 0,
      failed: 0,
      pending: 0,
      misses: 0,
      missing: 0,
      remaining: 0,
      wrong: 0
    },
    rows: [],
    misses: [],
    missing: [],
    first_record: null,
    prompt_chars: 24000
  }
}

async function loadChild(childId: number) {
  if (!detail.value?.id || childDetails.value[childId]) {
    return
  }
  const response = await apiFetch(
    `${config.public.apiBase}/api/samenvattingen/${detail.value.id}/onderdelen/${childId}/`
  )
  const payload = await readJson<SetDetail>(response)
  detail.value = payload
  childDetails.value = {
    ...childDetails.value,
    [payload.summary.id]: payload.summary
  }
  drafts.value = {
    ...drafts.value,
    [payload.summary.id]: draftFrom(payload.summary)
  }
}

async function toggleChild(childId: number) {
  if (running.value) {
    return
  }
  if (openIds.value.includes(childId)) {
    openIds.value = openIds.value.filter(id => id !== childId)
    return
  }
  error.value = null
  try {
    await loadChild(childId)
    openIds.value = [...openIds.value, childId]
    await router.replace({
      query: { id: String(detail.value?.id), samenvatting: String(childId) }
    })
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Onderdeel laden mislukt'
  }
}

async function saveSet() {
  if (!fragmentQueryId.value) {
    error.value = 'Kies een tekstfragmentzoekopdracht.'
    return
  }
  saving.value = true
  error.value = null
  try {
    const body = {
      name: name.value,
      fragment_query_id: fragmentQueryId.value,
      summary_id: requestedSummaryId() || undefined
    }
    const setId = requestedId()
    const url = setId
      ? `${config.public.apiBase}/api/samenvattingen/${setId}/`
      : `${config.public.apiBase}/api/samenvattingen/`
    const response = await apiFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    const payload = await readJson<SetDetail>(response)
    applySet(payload, latestId(payload))
    await router.replace({
      query: { id: String(payload.id), samenvatting: String(latestId(payload)) }
    })
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Samenvatting opslaan mislukt'
  } finally {
    saving.value = false
  }
}

function childDirty(childId: number) {
  const current = childDetails.value[childId]
  const draft = drafts.value[childId]
  if (!current || !draft) {
    return false
  }
  if (current.kind === 'check') {
    return (
      draft.name.trim() !== current.name
      || draft.reviews_id !== current.reviews_id
      || draft.summary_model !== current.summary_model
    )
  }
  return (
    draft.name.trim() !== current.name
    || draft.instruction !== current.instruction
    || draft.source !== current.source
    || draft.summary_model !== current.summary_model
  )
}

async function saveChild(childId: number) {
  const draft = drafts.value[childId]
  if (!detail.value?.id || !draft) {
    return
  }
  saving.value = true
  error.value = null
  try {
    const current = childDetails.value[childId]
    const body = current?.kind === 'check'
      ? {
          name: draft.name,
          reviews_id: draft.reviews_id,
          summary_model: draft.summary_model
        }
      : {
          name: draft.name,
          instruction: draft.instruction,
          source: draft.source,
          summary_model: draft.summary_model
        }
    const response = await apiFetch(
      `${config.public.apiBase}/api/samenvattingen/${detail.value.id}/onderdelen/${childId}/`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }
    )
    const payload = await readJson<SetDetail>(response)
    applySet(payload, childId)
    openIds.value = [...new Set([...openIds.value, childId])]
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Opslaan mislukt'
  } finally {
    saving.value = false
  }
}

async function addChild(kind: 'summary' | 'check') {
  if (!detail.value?.id) {
    return
  }
  if (kind === 'check' && !newCheckReviewsId.value) {
    error.value = 'Kies de samenvatting die deze controle nakijkt.'
    return
  }
  saving.value = true
  error.value = null
  try {
    const response = await apiFetch(
      `${config.public.apiBase}/api/samenvattingen/${detail.value.id}/onderdelen/`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          name: kind === 'check'
            ? (newCheckName.value || 'Controle')
            : (newSummaryName.value || 'Nieuwe samenvatting'),
          reviews_id: kind === 'check' ? newCheckReviewsId.value : undefined
        })
      }
    )
    const payload = await readJson<SetDetail>(response)
    applySet(payload, payload.summary.id)
    newSummaryName.value = ''
    newCheckName.value = ''
    await router.replace({
      query: { id: String(payload.id), samenvatting: String(payload.summary.id) }
    })
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Toevoegen mislukt'
  } finally {
    saving.value = false
  }
}

async function removeChild(childId: number) {
  const child = childDetails.value[childId] ?? detail.value?.summaries.find(item => item.id === childId)
  if (!detail.value?.id || !child) {
    return
  }
  const label = child.kind === 'check' ? 'controle' : 'samenvatting'
  if (!window.confirm(`Deze ${label} verwijderen?`)) {
    return
  }
  saving.value = true
  error.value = null
  try {
    const response = await apiFetch(
      `${config.public.apiBase}/api/samenvattingen/${detail.value.id}/onderdelen/${childId}/delete/`,
      { method: 'POST' }
    )
    const payload = await readJson<SetDetail>(response)
    const nextOpen = latestId(payload)
    applySet(payload, nextOpen)
    await router.replace({
      query: { id: String(payload.id), samenvatting: String(nextOpen) }
    })
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Verwijderen mislukt'
  } finally {
    saving.value = false
  }
}

async function removeSet() {
  if (!detail.value?.id || !window.confirm('Dit object en alle onderdelen verwijderen?')) {
    return
  }
  saving.value = true
  error.value = null
  try {
    const response = await apiFetch(
      `${config.public.apiBase}/api/samenvattingen/${detail.value.id}/delete/`,
      { method: 'POST' }
    )
    await readJson<ListPayload>(response)
    await router.push('/tekstanalyse/samenvattingen')
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Verwijderen mislukt'
  } finally {
    saving.value = false
  }
}

function parsedLimit(childId: number) {
  const raw = drafts.value[childId]?.limit.trim() ?? ''
  if (!raw) {
    return null
  }
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
    throw new Error('Kies een aantal van 1 tot 500, of laat het veld leeg.')
  }
  return parsed
}

async function runChild(childId: number) {
  if (!detail.value?.id) {
    return
  }
  if (childDirty(childId)) {
    error.value = 'Sla dit onderdeel op voordat je het laat uitvoeren.'
    return
  }
  let limit: number | null = null
  try {
    limit = parsedLimit(childId)
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Kies een aantal van 1 tot 500, of laat het veld leeg.'
    return
  }
  runningId.value = childId
  progressDone.value = 0
  progressTotal.value = 0
  error.value = null
  try {
    const response = await apiFetch(
      `${config.public.apiBase}/api/samenvattingen/${detail.value.id}/onderdelen/${childId}/maken/`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit })
      }
    )
    const payload = await readSearchStream(response)
    applySet(payload, childId)
    openIds.value = [...new Set([...openIds.value, childId])]
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Uitvoeren mislukt'
  } finally {
    runningId.value = null
  }
}

function materialKey(childId: number, code: string) {
  return `${childId}:${code}`
}

async function toggleMaterial(childId: number, code: string) {
  const key = materialKey(childId, code)
  if (openMaterial.value === key) {
    openMaterial.value = ''
    return
  }
  openMaterial.value = key
  if (snippets.value[key] || !detail.value?.id) {
    return
  }
  snippetPending.value = { ...snippetPending.value, [key]: true }
  try {
    const response = await apiFetch(
      `${config.public.apiBase}/api/samenvattingen/${detail.value.id}/onderdelen/${childId}/gemeenten/${encodeURIComponent(code)}/`
    )
    const payload = await readJson<MaterialPayload>(response)
    snippets.value = { ...snippets.value, [key]: payload.snippets ?? [] }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Tekst laden mislukt'
  } finally {
    snippetPending.value = { ...snippetPending.value, [key]: false }
  }
}

function correctionKey(childId: number, code: string) {
  return `${childId}:${code}`
}

function correctionValue(childId: number, row: CheckRow) {
  return corrections.value[correctionKey(childId, row.code)] ?? row.proposed_facts
}

async function saveCorrection(checkId: number, row: CheckRow) {
  if (!detail.value?.id || !row.reviews_id) {
    return
  }
  const facts = correctionValue(checkId, row).trim()
  if (!facts) {
    error.value = 'Schrijf eerst de verbeterde samenvatting.'
    return
  }
  saving.value = true
  error.value = null
  try {
    const response = await apiFetch(
      `${config.public.apiBase}/api/samenvattingen/${detail.value.id}/onderdelen/${row.reviews_id}/gemeenten/${encodeURIComponent(row.code)}/corrigeren/`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ facts, check_id: checkId })
      }
    )
    const payload = await readJson<SetDetail>(response)
    applySet(payload, checkId)
    openIds.value = [...new Set([...openIds.value, checkId])]
    const nextCorrections = { ...corrections.value }
    const { [correctionKey(checkId, row.code)]: _removedCorrection, ...remainingCorrections } = nextCorrections
    corrections.value = remainingCorrections
    const { [row.reviews_id]: _removedSummary, ...remainingDetails } = childDetails.value
    childDetails.value = remainingDetails
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Samenvatting aanpassen mislukt'
  } finally {
    saving.value = false
  }
}

function filteredRows(childId: number) {
  const query = (filters.value[childId] ?? '').trim().toLocaleLowerCase('nl')
  const rows = childDetails.value[childId]?.rows ?? []
  if (!query) {
    return rows
  }
  return rows.filter(row =>
    row.naam.toLocaleLowerCase('nl').includes(query)
    || row.code.toLocaleLowerCase('nl').includes(query)
  )
}

function wholeTextWarning(childId: number) {
  const child = childDetails.value[childId]
  const draft = drafts.value[childId]
  const record = child?.first_record
  if (!child || !draft || !record || draft.source !== 'document' || child.kind === 'check') {
    return ''
  }
  const chars = record.chars.toLocaleString('nl-NL')
  const limitChars = (child.prompt_chars ?? 0).toLocaleString('nl-NL')
  const pages = record.pages === 1 ? '1 pagina' : `${record.pages} pagina's`
  return `De hele tekst van ${record.naam} telt ${chars} tekens over ${pages}. Het model leest per gemeente hoogstens ${limitChars} tekens.`
}

function stateLabel(row: FindingRow) {
  if (row.state === 'ready') {
    const mentioned = row.mentioned ? 'Genoemd' : 'Niet genoemd'
    return row.corrected ? `${mentioned} · aangepast` : mentioned
  }
  if (row.state === 'stale') {
    return 'Verouderd'
  }
  if (row.state === 'failed') {
    return 'Mislukt'
  }
  return 'Nog niet samengevat'
}

function materialLabel(child: SummaryDetail, row: FindingRow | CheckRow) {
  if (child.source === 'document') {
    return row.snippet_count === 1 ? '1 pagina' : `${row.snippet_count} pagina's`
  }
  return row.snippet_count === 1 ? '1 fragment' : `${row.snippet_count} fragmenten`
}

function childTitle(item: SummaryBrief) {
  return item.kind === 'check' ? `Controle · ${item.name}` : item.name
}

function asFinding(row: FindingRow | CheckRow) {
  return row as FindingRow
}

function asCheck(row: FindingRow | CheckRow) {
  return row as CheckRow
}

watch(() => route.query.id, () => {
  if (running.value) {
    return
  }
  void loadPage()
})

onMounted(() => {
  void loadPage()
})

useSeoMeta({
  title: pageTitle,
  description: 'Vat per gemeente de tekstfragmenten of de hele gekozen tekst samen, en controleer die samenvattingen.'
})
</script>

<template>
  <UPage>
    <UPageHeader
      :title="pageTitle"
      description="Een set hoort bij één tekstfragmentzoekopdracht en kan samenvattingen en controles bevatten."
    >
      <template #links>
        <UButton
          to="/tekstanalyse/samenvattingen"
          label="Samenvattingen"
          color="neutral"
          variant="ghost"
          icon="i-lucide-arrow-left"
        />
        <UButton
          to="/tekstanalyse/samenvatting"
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
          title="Samenvatting mislukt"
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

        <template v-else-if="detail">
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
                label="Tekstfragmenten"
                class="min-w-72 flex-1"
              >
                <USelect
                  v-model.nullable="fragmentQueryId"
                  :items="fragmentItems"
                  value-key="value"
                  label-key="label"
                  class="w-full"
                  placeholder="Kies een zoekopdracht"
                />
              </UFormField>
            </div>
            <p
              v-if="fragmentItems.length === 0"
              class="text-sm text-muted"
            >
              Maak eerst een zoekopdracht onder Tekstfragmenten.
            </p>
            <div class="flex flex-wrap gap-2">
              <UButton
                label="Opslaan"
                icon="i-lucide-save"
                :loading="saving"
                :disabled="running"
                @click="saveSet"
              />
              <UButton
                v-if="detail.id"
                label="Verwijderen"
                color="neutral"
                variant="outline"
                :disabled="saving || running"
                @click="removeSet"
              />
            </div>
          </div>

          <template v-if="detail.id">
            <div
              v-for="item in detail.summaries"
              :key="item.id"
              class="rounded-xl border border-default"
            >
              <button
                type="button"
                class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                :disabled="running"
                @click="toggleChild(item.id)"
              >
                <span class="font-medium text-highlighted">
                  {{ childTitle(item) }}
                </span>
                <span class="text-sm text-muted">
                  {{ openIds.includes(item.id) ? 'Verberg' : 'Toon' }}
                </span>
              </button>

              <div
                v-if="openIds.includes(item.id) && childDetails[item.id] && drafts[item.id]"
                class="flex flex-col gap-3 border-t border-default px-4 py-4"
              >
                <UFormField :label="item.kind === 'check' ? 'Naam van deze controle' : 'Naam van deze samenvatting'">
                  <UInput
                    v-model="draftOf(item.id).name"
                    class="w-full"
                    maxlength="160"
                  />
                </UFormField>

                <template v-if="item.kind === 'summary'">
                  <UFormField label="Instructie">
                    <UTextarea
                      v-model="draftOf(item.id).instruction"
                      :rows="5"
                      class="w-full"
                      placeholder="Wat moet er per gemeente uit de tekst worden gehaald?"
                    />
                  </UFormField>
                  <div class="flex flex-wrap items-end gap-3">
                    <UFormField
                      label="Lees uit"
                      class="min-w-56 flex-1"
                    >
                      <USelect
                        v-model="draftOf(item.id).source"
                        :items="SOURCE_ITEMS"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>
                    <UFormField
                      label="Model"
                      class="min-w-56 flex-1"
                    >
                      <USelect
                        v-model="draftOf(item.id).summary_model"
                        :items="modelItems"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>
                  </div>
                  <p class="text-sm text-muted">
                    Tekstfragmenten gebruikt de opgeslagen treffers van de gekozen zoekopdracht. Hele tekst gebruikt de website of PDF uit Tekstselectie. Een gewijzigde instructie, bron of model maakt eerdere resultaten verouderd.
                  </p>
                  <UAlert
                    v-if="wholeTextWarning(item.id)"
                    color="warning"
                    variant="subtle"
                    title="Hele tekst"
                    :description="wholeTextWarning(item.id)"
                  />
                </template>

                <template v-else>
                  <div class="flex flex-wrap items-end gap-3">
                    <UFormField
                      label="Samenvatting"
                      class="min-w-56 flex-1"
                    >
                      <USelect
                        v-model.nullable="draftOf(item.id).reviews_id"
                        :items="summaryChoices"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                        placeholder="Kies een samenvatting"
                      />
                    </UFormField>
                    <UFormField
                      label="Model"
                      class="min-w-56 flex-1"
                    >
                      <USelect
                        v-model="draftOf(item.id).summary_model"
                        :items="modelItems"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>
                  </div>
                  <p class="text-sm text-muted">
                    De controle gebruikt dezelfde bron als de gekozen samenvatting en toont alleen samenvattingen die niet kloppen.
                  </p>
                </template>

                <div class="flex flex-wrap gap-2">
                  <UButton
                    label="Opslaan"
                    icon="i-lucide-save"
                    :loading="saving"
                    :disabled="running"
                    @click="saveChild(item.id)"
                  />
                  <UButton
                    v-if="item.kind === 'check' || detail.summaries.filter(row => row.kind === 'summary').length > 1"
                    :label="item.kind === 'check' ? 'Deze controle verwijderen' : 'Deze samenvatting verwijderen'"
                    color="neutral"
                    variant="outline"
                    :disabled="saving || running"
                    @click="removeChild(item.id)"
                  />
                </div>

                <p
                  v-if="item.kind === 'summary'"
                  class="text-sm text-muted"
                >
                  {{ childOf(item.id).counts.hits }} gemeenten,
                  {{ childOf(item.id).counts.ready }} samengevat,
                  {{ childOf(item.id).counts.stale }} verouderd,
                  {{ childOf(item.id).counts.failed }} mislukt,
                  {{ childOf(item.id).counts.pending }} nog niet samengevat
                  <template v-if="childOf(item.id).source === 'snippets'">
                    , {{ childOf(item.id).counts.misses }} met tekst zonder treffer
                  </template>
                  , {{ childOf(item.id).counts.missing }} zonder opgeslagen tekst.
                </p>
                <p
                  v-else
                  class="text-sm text-muted"
                >
                  {{ childOf(item.id).counts.hits }} samenvattingen om na te kijken,
                  {{ childOf(item.id).counts.ready }} gecontroleerd,
                  {{ childOf(item.id).counts.wrong ?? 0 }} onjuist,
                  {{ childOf(item.id).counts.stale }} verouderd,
                  {{ childOf(item.id).counts.failed }} mislukt,
                  {{ childOf(item.id).counts.pending }} nog niet gecontroleerd.
                </p>

                <div class="flex flex-wrap items-end gap-3">
                  <UFormField
                    label="Aantal"
                    class="w-40"
                  >
                    <UInput
                      v-model="draftOf(item.id).limit"
                      class="w-full"
                      inputmode="numeric"
                      placeholder="Alle resterende"
                    />
                  </UFormField>
                  <UButton
                    :label="item.kind === 'check' ? 'Controle uitvoeren' : 'Samenvatting maken'"
                    icon="i-lucide-sparkles"
                    :loading="runningId === item.id"
                    :disabled="saving || running || childOf(item.id).counts.hits === 0"
                    @click="runChild(item.id)"
                  />
                </div>
                <p class="text-sm text-muted">
                  Laat leeg om alle resterende gemeenten te doen, of vul een aantal van 1 tot 500 in.
                </p>

                <div
                  v-if="runningId === item.id"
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

                <UFormField
                  label="Gemeente zoeken"
                  class="min-w-64 max-w-sm"
                >
                  <UInput
                    v-model="filters[item.id]"
                    icon="i-lucide-search"
                    placeholder="Naam of code"
                    class="w-full"
                  />
                </UFormField>

                <UEmpty
                  v-if="childOf(item.id).rows.length === 0"
                  icon="i-lucide-search"
                  :title="item.kind === 'check' ? 'Geen onjuiste samenvattingen' : (childOf(item.id).source === 'document' ? 'Geen opgeslagen tekst' : 'Geen fragmenten')"
                  :description="item.kind === 'check' ? 'Voer de controle uit om onjuiste samenvattingen te zien.' : (childOf(item.id).source === 'document' ? 'Er is nog geen tekst voor dit document.' : 'Zoek eerst de gekozen tekstfragmenten.')"
                />

                <div
                  v-for="row in filteredRows(item.id)"
                  :key="`${item.id}-${row.code}`"
                  class="rounded-xl border border-default px-4 py-3"
                >
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p class="font-medium text-highlighted">
                        {{ row.naam }}
                        <span class="ml-2 text-sm font-normal text-muted">{{ row.code }}</span>
                        <span
                          v-if="item.kind === 'summary'"
                          class="ml-2 text-sm font-normal text-muted"
                        >{{ stateLabel(asFinding(row)) }}</span>
                      </p>
                      <p class="text-sm text-muted">
                        {{ materialLabel(childOf(item.id), row) }} · {{ CHANNEL_LABELS[row.channel] }}
                        <span v-if="row.model"> · {{ row.model }}</span>
                      </p>
                    </div>
                    <UButton
                      :label="openMaterial === materialKey(item.id, row.code) ? 'Verberg tekst' : 'Toon tekst'"
                      color="neutral"
                      variant="outline"
                      size="sm"
                      @click="toggleMaterial(item.id, row.code)"
                    />
                  </div>

                  <template v-if="item.kind === 'summary'">
                    <p
                      v-if="asFinding(row).facts"
                      class="mt-2 whitespace-pre-wrap text-sm"
                    >
                      {{ asFinding(row).facts }}
                    </p>
                    <p
                      v-if="asFinding(row).quote"
                      class="mt-2 whitespace-pre-wrap text-sm text-muted"
                    >
                      “{{ asFinding(row).quote }}”
                    </p>
                  </template>
                  <template v-else>
                    <p class="mt-2 whitespace-pre-wrap text-sm">
                      {{ asCheck(row).facts }}
                    </p>
                    <p
                      v-if="asCheck(row).reason"
                      class="mt-2 whitespace-pre-wrap text-sm text-muted"
                    >
                      {{ asCheck(row).reason }}
                    </p>
                    <UFormField
                      label="Verbeterde samenvatting"
                      class="mt-3"
                    >
                      <UTextarea
                        :model-value="correctionValue(item.id, asCheck(row))"
                        :rows="4"
                        class="w-full"
                        @update:model-value="corrections[correctionKey(item.id, row.code)] = String($event ?? '')"
                      />
                    </UFormField>
                    <UButton
                      class="mt-2"
                      label="Samenvatting aanpassen"
                      icon="i-lucide-save"
                      :loading="saving"
                      :disabled="running"
                      @click="saveCorrection(item.id, asCheck(row))"
                    />
                  </template>

                  <p
                    v-if="row.locator"
                    class="mt-1 text-sm"
                  >
                    <TextSource
                      :locator="row.locator"
                      :channel="row.channel"
                      :document-label="detail.fragment_query.label"
                    />
                  </p>
                  <p
                    v-if="row.error"
                    class="mt-2 text-sm text-error"
                  >
                    {{ row.error }}
                  </p>
                  <div
                    v-if="openMaterial === materialKey(item.id, row.code)"
                    class="mt-3 flex flex-col gap-3"
                  >
                    <p
                      v-if="snippetPending[materialKey(item.id, row.code)]"
                      class="text-sm text-muted"
                    >
                      Tekst laden…
                    </p>
                    <article
                      v-for="(snippet, index) in snippets[materialKey(item.id, row.code)] ?? []"
                      :key="`${item.id}-${row.code}-${index}`"
                      class="rounded-lg border border-default bg-elevated/40 px-3 py-3"
                    >
                      <p class="text-sm">
                        <TextSource
                          class="font-medium"
                          :locator="snippet.locator"
                          :channel="snippet.channel || row.channel"
                          :document-label="detail.fragment_query.label"
                        />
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
              </div>
            </div>

            <div class="flex flex-col gap-4 rounded-xl border border-default px-4 py-4">
              <div class="flex flex-wrap items-end gap-2">
                <UFormField
                  label="Nieuwe samenvatting"
                  class="min-w-64"
                >
                  <UInput
                    v-model="newSummaryName"
                    class="w-full"
                    maxlength="160"
                  />
                </UFormField>
                <UButton
                  label="Samenvatting toevoegen"
                  color="neutral"
                  variant="outline"
                  :disabled="saving || running"
                  @click="addChild('summary')"
                />
              </div>
              <div class="flex flex-wrap items-end gap-2">
                <UFormField
                  label="Nieuwe controle"
                  class="min-w-64"
                >
                  <UInput
                    v-model="newCheckName"
                    class="w-full"
                    maxlength="160"
                  />
                </UFormField>
                <UFormField
                  label="Samenvatting"
                  class="min-w-56"
                >
                  <USelect
                    v-model.nullable="newCheckReviewsId"
                    :items="summaryChoices"
                    value-key="value"
                    label-key="label"
                    class="w-full"
                    placeholder="Kies een samenvatting"
                  />
                </UFormField>
                <UButton
                  label="Controle toevoegen"
                  color="neutral"
                  variant="outline"
                  :disabled="saving || running || summaryChoices.length === 0"
                  @click="addChild('check')"
                />
              </div>
            </div>
          </template>
        </template>
      </div>
    </UPageBody>
  </UPage>
</template>
