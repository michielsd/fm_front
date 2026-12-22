export interface ChatSourceModel {
  key: string
  label: string
}

export interface ChatSource {
  slug: string
  label: string
  sort_order: number
  models: ChatSourceModel[]
}

export interface ChatSourceKeyword {
  keyword: string
  sources: string[]
}

export interface ChatSamenvatting {
  id: number
  name: string
  kind: 'summary' | 'check'
}

export interface ChatTekstanalyse {
  id: number
  name: string
  fragment_name: string
  label: string
  summary_count: number
  check_count: number
  summaries: ChatSamenvatting[]
}

interface ChatModelCatalog {
  default?: string
  choices?: string[]
}

interface ChatSourceCatalog {
  sources?: ChatSource[]
  keywords?: ChatSourceKeyword[]
  models?: ChatModelCatalog
}

interface ChatTekstanalyseCatalog {
  sets?: ChatTekstanalyse[]
  error?: string
}

export const TEKSTANALYSE_SOURCE = 'tekstanalyse'

export function sourcesForQuestion(question: string, keywords: ChatSourceKeyword[]) {
  const haystack = question.toLocaleLowerCase('nl')
  const slugs: string[] = []
  for (const entry of keywords) {
    if (!haystack.includes(entry.keyword.toLocaleLowerCase('nl'))) {
      continue
    }
    for (const slug of entry.sources) {
      if (!slugs.includes(slug)) {
        slugs.push(slug)
      }
    }
  }
  return slugs
}

export function useChatSources() {
  const config = useRuntimeConfig()
  const { apiFetch } = useAuth()
  const sources = useState<ChatSource[]>('chat-sources', () => [])
  const keywords = useState<ChatSourceKeyword[]>('chat-source-keywords', () => [])
  const selectedSources = useState<string[]>('chat-selected-sources', () => [])
  const sourcesManual = useState('chat-sources-manual', () => false)
  const pending = useState('chat-sources-pending', () => false)
  const error = useState<string | null>('chat-sources-error', () => null)
  const tekstanalyses = useState<ChatTekstanalyse[]>('chat-tekstanalyses', () => [])
  const tekstanalysesPending = useState('chat-tekstanalyses-pending', () => false)
  const tekstanalysesError = useState<string | null>('chat-tekstanalyses-error', () => null)
  const selectedTekstanalyseId = useState<number | null>('chat-selected-tekstanalyse', () => null)
  const selectedSamenvattingId = useState<number | null>('chat-selected-samenvatting', () => null)
  const chatModels = useState<string[]>('chat-models', () => [])
  const defaultChatModel = useState('chat-default-model', () => '')
  const selectedModel = useState('chat-selected-model', () => '')

  const tekstanalyseSelected = computed(() => selectedSources.value.includes(TEKSTANALYSE_SOURCE))
  const selectedTekstanalyse = computed(() =>
    tekstanalyses.value.find(item => item.id === selectedTekstanalyseId.value) ?? null
  )
  const selectedSamenvatting = computed(() =>
    selectedTekstanalyse.value?.summaries.find(item => item.id === selectedSamenvattingId.value) ?? null
  )
  const canSubmitSources = computed(() => {
    if (selectedSources.value.length === 0) {
      return false
    }
    if (
      tekstanalyseSelected.value
      && (selectedTekstanalyseId.value == null || selectedSamenvattingId.value == null)
    ) {
      return false
    }
    return true
  })

  async function loadSources() {
    if ((sources.value.length > 0 && chatModels.value.length > 0) || pending.value) {
      return
    }
    pending.value = true
    error.value = null
    try {
      const response = await apiFetch(`${config.public.apiBase}/api/chat/sources/`)
      const payload = await response.json().catch(() => null) as ChatSourceCatalog | null
      if (!response.ok) {
        throw new Error('Databronnen laden is mislukt')
      }
      sources.value = payload?.sources ?? []
      keywords.value = payload?.keywords ?? []
      chatModels.value = payload?.models?.choices ?? []
      defaultChatModel.value = payload?.models?.default ?? chatModels.value[0] ?? ''
      if (!selectedModel.value || !chatModels.value.includes(selectedModel.value)) {
        selectedModel.value = defaultChatModel.value
      }
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Databronnen laden is mislukt'
      sources.value = []
      keywords.value = []
      chatModels.value = []
    } finally {
      pending.value = false
    }
  }

  async function loadTekstanalyses() {
    if (tekstanalysesPending.value) {
      return
    }
    tekstanalysesPending.value = true
    tekstanalysesError.value = null
    try {
      const response = await apiFetch(`${config.public.apiBase}/api/samenvattingen/`)
      const payload = await response.json().catch(() => null) as ChatTekstanalyseCatalog | null
      if (!response.ok || payload?.error) {
        throw new Error(payload?.error ?? 'Tekstanalyses laden is mislukt')
      }
      tekstanalyses.value = (payload?.sets ?? []).map(item => ({
        ...item,
        summaries: item.summaries ?? []
      }))
      const selectedSet = tekstanalyses.value.find(item => item.id === selectedTekstanalyseId.value)
      if (!selectedSet) {
        selectedTekstanalyseId.value = null
        selectedSamenvattingId.value = null
      } else if (!selectedSet.summaries.some(item => item.id === selectedSamenvattingId.value)) {
        selectedSamenvattingId.value = null
      }
    } catch (err) {
      tekstanalysesError.value = err instanceof Error ? err.message : 'Tekstanalyses laden is mislukt'
      tekstanalyses.value = []
    } finally {
      tekstanalysesPending.value = false
    }
  }

  function applyKeywordSources(question: string) {
    if (sourcesManual.value) {
      return
    }
    selectedSources.value = sourcesForQuestion(question, keywords.value)
  }

  function setSourceSelected(slug: string, selected: boolean) {
    sourcesManual.value = true
    if (selected) {
      if (!selectedSources.value.includes(slug)) {
        selectedSources.value = [...selectedSources.value, slug]
      }
      return
    }
    selectedSources.value = selectedSources.value.filter(item => item !== slug)
  }

  function setSelectedModel(model: string) {
    if (chatModels.value.includes(model)) {
      selectedModel.value = model
    }
  }

  function setTekstanalyseSelected(setId: number, summaryId: number) {
    sourcesManual.value = true
    selectedTekstanalyseId.value = setId
    selectedSamenvattingId.value = summaryId
    if (!selectedSources.value.includes(TEKSTANALYSE_SOURCE)) {
      selectedSources.value = [...selectedSources.value, TEKSTANALYSE_SOURCE]
    }
  }

  function restoreSources(slugs: string[]) {
    const known = new Set(sources.value.map(source => source.slug))
    selectedSources.value = slugs.filter(slug => known.size === 0 || known.has(slug))
    sourcesManual.value = selectedSources.value.length > 0
    selectedTekstanalyseId.value = null
    selectedSamenvattingId.value = null
  }

  function resetSources() {
    selectedSources.value = []
    sourcesManual.value = false
    selectedTekstanalyseId.value = null
    selectedSamenvattingId.value = null
  }

  return {
    sources,
    keywords,
    selectedSources,
    sourcesManual,
    pending,
    error,
    tekstanalyses,
    tekstanalysesPending,
    tekstanalysesError,
    selectedTekstanalyseId,
    selectedSamenvattingId,
    selectedTekstanalyse,
    selectedSamenvatting,
    tekstanalyseSelected,
    chatModels,
    selectedModel,
    canSubmitSources,
    loadSources,
    loadTekstanalyses,
    applyKeywordSources,
    setSourceSelected,
    setSelectedModel,
    setTekstanalyseSelected,
    restoreSources,
    resetSources
  }
}
