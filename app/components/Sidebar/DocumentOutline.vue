<script setup lang="ts">
import type { OutlineItem } from '~/types'

/**
 * Section navigator for the left panel.
 *
 * The outline is *not* computed here — it is produced by the editor's single
 * debounced document walk and read from shared state, so this component costs
 * nothing while the user types. Each entry carries the ProseMirror position of
 * its heading, which the editor turns into a DOM element with `view.nodeDOM()`
 * (an O(1) map lookup) rather than a document-wide query.
 */
const emit = defineEmits<{
  (e: 'navigate', pos: number): void
}>()

const { outline, activeHeadingId } = useDocumentState()

const query = ref('')

const filtered = computed<OutlineItem[]>(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return outline.value
  return outline.value.filter(item => item.text.toLowerCase().includes(q))
})

/** h1 flush left, h2 indented once, h3 twice. */
const INDENT: Record<number, string> = {
  1: 'pl-2 font-semibold',
  2: 'pl-4',
  3: 'pl-8 text-xs',
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div class="border-b border-default px-4 py-3">
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-semibold text-highlighted">
          Outline
        </h2>
        <UBadge :label="String(outline.length)" color="neutral" variant="subtle" size="sm" />
      </div>
      <UInput
        v-model="query"
        icon="i-lucide-search"
        size="sm"
        placeholder="Filter sections"
        class="mt-2 w-full"
      />
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto py-2">
      <p v-if="!outline.length" class="px-4 py-6 text-xs leading-relaxed text-muted">
        No headings yet. Generate the mock paper, or add a heading from the toolbar, and the
        outline will build itself from the document.
      </p>

      <nav v-else class="space-y-0.5 px-2">
        <button
          v-for="item in filtered"
          :key="item.id"
          type="button"
          class="flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-sm transition-colors"
          :class="[
            INDENT[item.level] ?? 'pl-8',
            item.id === activeHeadingId
              ? 'bg-primary/10 text-primary'
              : 'text-muted hover:bg-elevated hover:text-highlighted',
          ]"
          @click="emit('navigate', item.pos)"
        >
          <span
            class="h-4 w-0.5 shrink-0 rounded-full"
            :class="item.id === activeHeadingId ? 'bg-primary' : 'bg-transparent'"
          />
          <span class="truncate">{{ item.text || 'Untitled section' }}</span>
        </button>
      </nav>
    </div>
  </div>
</template>
