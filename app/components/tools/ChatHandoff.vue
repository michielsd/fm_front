<script setup lang="ts">
const props = defineProps<{
  tool: 'begrotingsanalyse' | 'kengetallen' | 'au-per-maatstaf' | 'clustertotalen' | 'uitkeringen'
  conversationId?: string
  ready: boolean
  params: Record<string, string>
  title: string
}>()

const emit = defineEmits<{
  error: [message: string]
}>()

const router = useRouter()
const config = useRuntimeConfig()
const { apiFetch } = useAuth()
const creating = ref(false)
const leaving = ref(false)

const canSend = computed(() => props.ready && !creating.value && !leaving.value)

function handoffQuery() {
  return {
    tool: props.tool,
    ...props.params
  }
}

function isChatChunkLoadError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err)
  return message.includes('Failed to fetch dynamically imported module')
    || message.includes('Importing a module script failed')
    || message.includes('error loading dynamically imported module')
}

async function analyseInChat() {
  if (!canSend.value) {
    return
  }
  creating.value = true
  try {
    const response = await apiFetch(`${config.public.apiBase}/api/conversations/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ title: props.title.slice(0, 120) })
    })
    const payload = await response.json().catch(() => null) as { id?: string, error?: string } | null
    if (!response.ok || !payload?.id) {
      throw new Error(payload?.error ?? `Request failed (${response.status})`)
    }
    const location = {
      path: `/chat/${payload.id}`,
      query: handoffQuery()
    }
    try {
      await router.push(location)
    } catch (err) {
      if (!isChatChunkLoadError(err)) {
        throw err
      }
      window.location.assign(router.resolve(location).href)
    }
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'Nieuw gesprek starten mislukt')
  } finally {
    creating.value = false
  }
}

function terugNaarChat() {
  if (!props.conversationId || !canSend.value) {
    return
  }
  leaving.value = true
  void router.push({
    path: `/chat/${props.conversationId}`,
    query: handoffQuery()
  })
}
</script>

<template>
  <UButton
    v-if="conversationId"
    label="Terug naar chat"
    color="neutral"
    variant="outline"
    icon="i-lucide-arrow-left"
    :disabled="!canSend"
    @click="terugNaarChat"
  />
  <UButton
    label="Analyseer in chat"
    icon="i-lucide-message-square"
    :loading="creating"
    :disabled="!canSend"
    @click="analyseInChat"
  />
</template>
