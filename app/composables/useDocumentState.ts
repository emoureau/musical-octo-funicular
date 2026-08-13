import type { DocumentStats, OutlineItem } from '~/types'

/**
 * Document-derived state shared between the editor (writer) and the two side
 * panels (readers): stats, outline, and the active heading for scroll-spy.
 *
 * Kept in one place — and recomputed by a *single* debounced document walk in
 * `TiptapEditor.vue` — so that typing in an 8,000-word document does not fan out
 * into three independent traversals per keystroke. See the perf notes there.
 */

const EMPTY_STATS: DocumentStats = {
  words: 0,
  characters: 0,
  charactersNoSpaces: 0,
  readingMinutes: 0,
  pages: 0,
  citations: 0,
  uniqueSources: 0,
}

const stats = ref<DocumentStats>({ ...EMPTY_STATS })
const outline = ref<OutlineItem[]>([])
const activeHeadingId = ref<string | null>(null)
const documentTitle = ref('Efficient Transformer Architectures for Low-Resource Languages')

/** Set while the mock generator is inserting ~8,000 words, to show a busy state. */
const isGenerating = ref(false)

/** Milliseconds the last `setContent` of the mock paper took — the headline PoC metric. */
const lastGenerateMs = ref<number | null>(null)

export function useDocumentState() {
  return {
    stats,
    outline,
    activeHeadingId,
    documentTitle,
    isGenerating,
    lastGenerateMs,
    setStats: (next: DocumentStats) => { stats.value = next },
    setOutline: (next: OutlineItem[]) => { outline.value = next },
    setActiveHeading: (id: string | null) => { activeHeadingId.value = id },
    resetDocumentState: () => {
      stats.value = { ...EMPTY_STATS }
      outline.value = []
      activeHeadingId.value = null
    },
  }
}
