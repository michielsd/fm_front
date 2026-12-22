<script setup lang="ts">
type TextChannel = 'website' | 'pdf'
type TextPreference = 'website_then_pdf' | 'pdf_then_website' | 'manual'

interface TextDocument {
  document_type: string
  fiscal_year: number
  label: string
  value: string
}

interface GemeenteSourceRow {
  code: string
  naam: string
  pages: Record<TextChannel, number>
  channel: TextChannel | null
}

interface TekstselectiePayload {
  documents: TextDocument[]
  document_type: string | null
  fiscal_year: number | null
  label: string | null
  preference: TextPreference
  saved: boolean
  channels: TextChannel[]
  gemeenten: GemeenteSourceRow[]
  error?: string
}

const CHANNEL_LABELS: Record<TextChannel, string> = {
  website: 'Website',
  pdf: 'PDF'
}

const config = useRuntimeConfig()
const { apiFetch } = useAuth()

const pending = ref(true)
const saving = ref(false)
const error = ref<string | null>(null)
const savedNotice = ref<string | null>(null)
const documents = ref<TextDocument[]>([])
const documentValue = ref('')
const preference = ref<TextPreference>('website_then_pdf')
const saved = ref(false)
const dirty = ref(false)
const channels = ref<TextChannel[]>(['website', 'pdf'])
const gemeenten = ref<GemeenteSourceRow[]>([])
const gemeenteFilter = ref('')

const documentItems = computed(() =>
  documents.value.map(document => ({
    label: document.label,
    value: document.value
  }))
)

const selectedDocument = computed(() =>
  documents.value.find(document => document.value === documentValue.value) ?? null
)

const filteredGemeenten = computed(() => {
  const query = gemeenteFilter.value.trim().toLocaleLowerCase('nl')
  if (!query) {
    return gemeenten.value
  }
  return gemeenten.value.filter(row =>
    row.naam.toLocaleLowerCase('nl').includes(query)
    || row.code.toLocaleLowerCase('nl').includes(query)
  )
})

const websiteThenPdf = computed({
  get: () => preference.value === 'website_then_pdf',
  set: (checked: boolean) => {
    if (checked) {
      applyPreference('website_then_pdf')
    } else if (preference.value === 'website_then_pdf') {
      preference.value = 'manual'
      markDirty()
    }
  }
})

const pdfThenWebsite = computed({
  get: () => preference.value === 'pdf_then_website',
  set: (checked: boolean) => {
    if (checked) {
      applyPreference('pdf_then_website')
    } else if (preference.value === 'pdf_then_website') {
      preference.value = 'manual'
      markDirty()
    }
  }
})

function markDirty() {
  dirty.value = true
  savedNotice.value = null
}

function channelForPreference(next: TextPreference, pages: Record<TextChannel, number>): TextChannel | null {
  if (next === 'pdf_then_website') {
    if (pages.pdf > 0) {
      return 'pdf'
    }
    if (pages.website > 0) {
      return 'website'
    }
    return null
  }
  if (pages.website > 0) {
    return 'website'
  }
  if (pages.pdf > 0) {
    return 'pdf'
  }
  return null
}

function applyPreference(next: Exclude<TextPreference, 'manual'>) {
  preference.value = next
  gemeenten.value = gemeenten.value.map(row => ({
    ...row,
    channel: channelForPreference(next, row.pages)
  }))
  markDirty()
}

function selectChannel(code: string, channel: TextChannel) {
  gemeenten.value = gemeenten.value.map((row) => {
    if (row.code !== code || row.pages[channel] <= 0) {
      return row
    }
    return { ...row, channel }
  })
  preference.value = 'manual'
  markDirty()
}

function applyPayload(payload: TekstselectiePayload) {
  documents.value = payload.documents ?? []
  channels.value = payload.channels?.length ? payload.channels : ['website', 'pdf']
  preference.value = payload.preference || 'website_then_pdf'
  saved.value = Boolean(payload.saved)
  dirty.value = false
  gemeenten.value = payload.gemeenten ?? []
  if (payload.document_type && payload.fiscal_year) {
    documentValue.value = `${payload.document_type}:${payload.fiscal_year}`
  } else if (documents.value[0]) {
    documentValue.value = documents.value[0].value
  }
}

async function loadSelection(document?: TextDocument | null) {
  pending.value = true
  error.value = null
  savedNotice.value = null
  try {
    const params = new URLSearchParams()
    if (document) {
      params.set('document_type', document.document_type)
      params.set('fiscal_year', String(document.fiscal_year))
    }
    const query = params.toString()
    const url = query
      ? `${config.public.apiBase}/api/tekstselectie/?${query}`
      : `${config.public.apiBase}/api/tekstselectie/`
    const response = await apiFetch(url)
    const payload = await response.json().catch(() => null) as TekstselectiePayload | null
    if (!response.ok || !payload || payload.error) {
      throw new Error(payload?.error ?? `Request failed (${response.status})`)
    }
    applyPayload(payload)
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Tekstselectie laden mislukt'
  } finally {
    pending.value = false
  }
}

async function onDocumentChange(value: string | undefined) {
  if (!value || value === documentValue.value) {
    return
  }
  const document = documents.value.find(item => item.value === value)
  if (!document) {
    return
  }
  documentValue.value = value
  await loadSelection(document)
}

async function saveSelection() {
  const document = selectedDocument.value
  if (!document) {
    return
  }
  saving.value = true
  error.value = null
  savedNotice.value = null
  try {
    const response = await apiFetch(`${config.public.apiBase}/api/tekstselectie/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        document_type: document.document_type,
        fiscal_year: document.fiscal_year,
        preference: preference.value,
        gemeenten: gemeenten.value
          .filter(row => row.channel)
          .map(row => ({
            code: row.code,
            channel: row.channel
          }))
      })
    })
    const payload = await response.json().catch(() => null) as TekstselectiePayload | null
    if (!response.ok || !payload || payload.error) {
      throw new Error(payload?.error ?? `Request failed (${response.status})`)
    }
    applyPayload(payload)
    savedNotice.value = 'Selectie opgeslagen voor tekstzoekopdrachten.'
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Tekstselectie opslaan mislukt'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void loadSelection()
})

useSeoMeta({
  title: 'Tekstselectie',
  description: 'Kies per gemeente de bron voor tekstzoekopdrachten in financiële documenten.'
})
</script>

<template>
  <UPage>
    <UPageHeader
      title="Tekstselectie"
      description="Kies het document en daarna per gemeente de website of de PDF. Deze selectie geldt voor de financiële documenten-zoekopdracht en andere tekstzoekopdrachten."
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
          label="Opslaan"
          icon="i-lucide-save"
          :loading="saving"
          :disabled="pending || gemeenten.length === 0"
          @click="saveSelection"
        />
      </template>
    </UPageHeader>

    <UPageBody>
      <div class="flex w-full flex-col gap-4">
        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          title="Tekstselectie mislukt"
          :description="error"
        />

        <UAlert
          v-else-if="savedNotice"
          color="success"
          variant="subtle"
          title="Opgeslagen"
          :description="savedNotice"
        />

        <div
          v-if="pending && documents.length === 0"
          class="flex items-center justify-center py-16 text-muted"
        >
          <UIcon
            name="i-lucide-loader-circle"
            class="size-6 animate-spin"
          />
        </div>

        <UEmpty
          v-else-if="!pending && documents.length === 0"
          icon="i-lucide-file-search"
          title="Geen documenten"
          description="Er zijn nog geen financiële documenten met tekst beschikbaar."
        />

        <template v-else>
          <div class="flex flex-wrap items-end gap-3">
            <UFormField
              label="Document"
              class="min-w-64 max-w-sm flex-1"
            >
              <USelect
                :model-value="documentValue"
                :items="documentItems"
                value-key="value"
                label-key="label"
                class="w-full"
                :loading="pending"
                @update:model-value="onDocumentChange"
              />
            </UFormField>

            <UFormField
              label="Gemeente zoeken"
              class="min-w-64 max-w-sm flex-1"
            >
              <UInput
                v-model="gemeenteFilter"
                icon="i-lucide-search"
                placeholder="Naam of code"
                class="w-full"
              />
            </UFormField>
          </div>

          <div class="flex flex-col gap-2 rounded-xl border border-default bg-elevated/40 px-4 py-3">
            <p class="text-sm font-medium text-highlighted">
              Bron voor alle gemeenten
            </p>
            <UCheckbox
              v-model="websiteThenPdf"
              label="Website indien beschikbaar, anders PDF"
            />
            <UCheckbox
              v-model="pdfThenWebsite"
              label="PDF indien beschikbaar, anders website"
            />
            <p class="text-sm text-muted">
              Daarna kun je per gemeente de bron nog handmatig aanpassen.
            </p>
          </div>

          <p class="text-sm text-muted">
            <span v-if="dirty">Wijzigingen zijn nog niet opgeslagen.</span>
            <span v-else-if="saved">Deze selectie is opgeslagen voor de zoekopdrachten.</span>
            <span v-else>Nog niet opgeslagen. Zoekopdrachten gebruiken tot die tijd website indien beschikbaar, anders PDF.</span>
            <span> {{ filteredGemeenten.length }} van {{ gemeenten.length }} gemeenten.</span>
          </p>

          <div class="overflow-x-auto rounded-xl border border-default">
            <table class="w-full table-fixed text-sm">
              <thead class="sticky top-0 bg-elevated">
                <tr class="border-b border-default text-left">
                  <th class="px-3 py-2 font-medium">
                    Gemeente
                  </th>
                  <th
                    v-for="channel in channels"
                    :key="channel"
                    class="w-36 px-3 py-2 text-center font-medium"
                  >
                    {{ CHANNEL_LABELS[channel] }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in filteredGemeenten"
                  :key="row.code"
                  class="border-b border-default last:border-b-0"
                >
                  <td class="px-3 py-2">
                    <span class="font-medium text-highlighted">{{ row.naam }}</span>
                    <span class="ml-2 text-muted">{{ row.code }}</span>
                  </td>
                  <td
                    v-for="channel in channels"
                    :key="`${row.code}-${channel}`"
                    class="px-3 py-2"
                  >
                    <label
                      class="flex items-center justify-center gap-2"
                      :class="row.pages[channel] ? 'cursor-pointer' : 'cursor-not-allowed text-muted'"
                    >
                      <input
                        type="radio"
                        :name="`channel-${row.code}`"
                        :checked="row.channel === channel"
                        :disabled="!row.pages[channel]"
                        :aria-label="`${CHANNEL_LABELS[channel]} voor ${row.naam}`"
                        class="size-4 accent-primary"
                        @change="selectChannel(row.code, channel)"
                      >
                      <span class="tabular-nums">
                        {{ row.pages[channel] ? `${row.pages[channel]} pag.` : '—' }}
                      </span>
                    </label>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </UPageBody>
  </UPage>
</template>
