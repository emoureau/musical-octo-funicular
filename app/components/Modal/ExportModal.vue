<script setup lang="ts">
import type { ExportFormat } from '~/types'

/**
 * Export preview.
 *
 * Exists mostly to make the serialization contract visible: every citation
 * round-trips as `<cite data-source-id="…">[n]</cite>`, and the numbers you see
 * here are the ones `syncCitationLabels` wrote back into the document after the
 * last renumbering.
 */
const open = defineModel<boolean>('open', { required: true })

const props = defineProps<{
  format: ExportFormat
  content: string
  filename: string
}>()

const toast = useToast()

const citationCount = computed(() => {
  const matches = props.content.match(/data-source-id=/g)
  return matches?.length ?? 0
})

const sizeKb = computed(() => (new Blob([props.content]).size / 1024).toFixed(1))

async function copy(): Promise<void> {
  await navigator.clipboard.writeText(props.content)
  toast.add({ title: 'Copied to clipboard', icon: 'i-lucide-clipboard-check', color: 'success' })
}

function download(): void {
  const blob = new Blob([props.content], {
    type: props.format === 'json' ? 'application/json' : 'text/html',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = props.filename
  anchor.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="`Export as ${props.format.toUpperCase()}`"
    :description="`${sizeKb} kB · ${citationCount} citation node${citationCount === 1 ? '' : 's'} serialized`"
    :ui="{ content: 'max-w-4xl' }"
  >
    <template #body>
      <div class="max-h-[60vh] overflow-auto rounded-lg bg-elevated p-3">
        <pre class="whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-toned">{{ props.content }}</pre>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full items-center justify-between gap-2">
        <p class="text-xs text-muted">
          Re-import with <code class="text-xs">editor.commands.setContent(…)</code> — the
          <code class="text-xs">&lt;cite&gt;</code> elements parse straight back into citation nodes.
        </p>
        <div class="flex shrink-0 gap-2">
          <UButton
            icon="i-lucide-copy"
            color="neutral"
            variant="soft"
            label="Copy"
            @click="copy"
          />
          <UButton
            icon="i-lucide-download"
            color="primary"
            label="Download"
            @click="download"
          />
        </div>
      </div>
    </template>
  </UModal>
</template>
