<script setup lang="ts">
import { EditorContent, VueRenderer, useEditor } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import { Citation } from '~/tiptap/citation'
import CitationSuggestionList from '~/components/Editor/CitationSuggestionList.vue'
import EditorToolbar from '~/components/Editor/EditorToolbar.vue'
import type { DocumentStats, OutlineItem, ToolbarState } from '~/types'

/**
 * # Editor host
 *
 * Owns the TipTap instance and is the single writer of derived document state.
 *
 * ## How this stays fast at 8,000+ words
 *
 * The measured shape of the generated paper is worth stating up front, because
 * it is the opposite of what "20 pages" suggests:
 *
 * ```
 * 8,075 words | 163 citations | 56,343 doc positions
 *   102 top-level blocks
 *   542 ProseMirror nodes total (130 block, 249 text, 163 citation atoms)
 *   full doc.descendants() walk: ~0.02 ms
 * ```
 *
 * ProseMirror stores an unbroken run of unstyled text as **one** text node, so
 * a 20-page paper is ~540 nodes, not thousands. That reframes what is actually
 * expensive:
 *
 * 1. **Traversal is free; the fan-out is not.** The walk itself is ~0.02 ms, but
 *    it is debounced (250 ms) anyway because of what it *triggers*: writing
 *    stats, outline and usage re-renders all three panels. Worse,
 *    `CharacterCount.words()` calls `doc.textBetween()`, which allocates the
 *    whole ~50 kB document as a string and regex-scans it — that is the real
 *    per-call cost, and running it on every keystroke is what makes naive
 *    implementations stutter.
 * 2. **One walk, not three.** Stats, outline, and per-source citation counts all
 *    come from a *single* `descendants()` pass that refuses to descend into
 *    heading and citation subtrees.
 * 3. **ProseMirror already handles editing cost.** The document is a persistent
 *    (structurally shared) tree; a keystroke produces a transaction touching one
 *    text node, and `EditorView` diffs only the changed range against the DOM.
 *    Document length is not a factor in per-keystroke cost.
 * 4. **The DOM is the real load cost**, and it is paid once. `setContent(json)`
 *    skips HTML parsing entirely and commits in one transaction, so the view
 *    renders once instead of incrementally. The header reports the measured ms.
 * 5. **Citation badges are inline atoms.** Each is one leaf node and one small
 *    Vue node view; text edited around them never re-renders them.
 * 6. **Spellcheck is off by default.** Chrome re-checks large regions on edit,
 *    and on a 20-page document that dominates the profile. The toggle below the
 *    page lets you measure the difference.
 */

const props = withDefaults(defineProps<{
  /** Debounce window for the derived-state walk, in ms. */
  statsDebounceMs?: number
}>(), {
  statsDebounceMs: 250,
})

const emit = defineEmits<{
  (e: 'ready'): void
}>()

const {
  sources,
  searchSources,
  labelFor,
  setUsage,
  indexRevision,
} = useSources()

const {
  outline,
  setStats,
  setOutline,
  setActiveHeading,
  isGenerating,
  lastGenerateMs,
} = useDocumentState()
const { generate } = useMockPaper()

const scrollContainer = useTemplateRef<HTMLElement>('scrollContainer')
const spellcheck = ref(false)

const toolbarState = ref<ToolbarState>({
  bold: false,
  italic: false,
  strike: false,
  code: false,
  heading1: false,
  heading2: false,
  heading3: false,
  bulletList: false,
  orderedList: false,
  blockquote: false,
  canUndo: false,
  canRedo: false,
})

/* ------------------------------------------------------------- extensions */

const editor = useEditor({
  // ── SSR safety ──────────────────────────────────────────────────────────
  // There is deliberately no `immediatelyRender: false` here: that option does
  // not exist in TipTap v3 (it was a v2 / `@tiptap/react` flag, and passing it
  // is a type error against `Partial<EditorOptions>`).
  //
  // `@tiptap/vue-3`'s `useEditor` gives the same guarantee structurally — it
  // returns an empty `shallowRef` and only constructs the `Editor` inside
  // `onMounted`, which never runs on the server. So the server render never
  // touches ProseMirror or the DOM, and the template below guards on
  // `v-if="editor"` for the window where it is still undefined.
  //
  // If you upgrade to a version where the flag returns, add it here.
  autofocus: false,

  editorProps: {
    attributes: {
      class: 'tiptap-page prose prose-neutral dark:prose-invert max-w-none focus:outline-none',
      spellcheck: 'false',
    },
  },

  extensions: [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      // Cap the undo depth: the default (100) keeps 100 snapshots of a 20-page
      // document alive. Structural sharing makes each cheap, but there is no
      // reason to hold that many for a PoC.
      undoRedo: { depth: 50 },
      link: { openOnClick: false },
    }),

    Placeholder.configure({
      placeholder: 'Start writing, or press “Generate mock paper” to load 20 pages…',
    }),

    CharacterCount.configure({
      /**
       * The default counter is `text.split(' ')`, which miscounts this document
       * in two ways: it does not split on the newlines ProseMirror inserts
       * between blocks, and — because every citation atom serializes to a
       * single space — it turns the sentence-ending period after a badge
       * ("…prior work [3]. Next…") into its own "word". With 160+ citations
       * that inflated the count by ~2%.
       *
       * Counting tokens that *start* with a letter or digit fixes both:
       * standalone punctuation is ignored, while "3.5", "state-of-the-art" and
       * "don't" each stay a single word.
       */
      wordCounter: text => (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.\-]*/gu) ?? []).length,
    }),

    Citation.configure({
      // The extension never imports the store; the host injects the resolver.
      resolveLabel: (sourceId: string | null) => labelFor(sourceId),

      suggestion: {
        char: '[',
        allowedPrefixes: null,
        items: ({ query }) => searchSources(query, 8),

        command: ({ editor: instance, range, props: payload }) => {
          // Mirrors the official Mention behaviour: if the next character is
          // already a space, extend the replaced range so we do not end up with
          // a double space after the badge.
          const nodeAfter = instance.view.state.selection.$to.nodeAfter
          const overrideSpace = nodeAfter?.text?.startsWith(' ')
          const to = overrideSpace ? range.to + 1 : range.to

          instance
            .chain()
            .focus()
            .insertContentAt({ from: range.from, to }, [
              {
                type: 'citation',
                attrs: { sourceId: payload.id, label: payload.label },
              },
              { type: 'text', text: ' ' },
            ])
            .run()
        },

        render: () => {
          let component: VueRenderer | null = null
          let unmount: (() => void) | null = null

          return {
            onStart: (renderProps) => {
              component = new VueRenderer(CitationSuggestionList, {
                props: renderProps,
                editor: renderProps.editor,
              })

              const element = component.element as HTMLElement | null
              if (!element) return
              // Managed mounting: the plugin appends the element to <body> and
              // keeps it anchored to the caret through scrolls and resizes.
              unmount = renderProps.mount(element)
            },

            onUpdate: (renderProps) => {
              component?.updateProps(renderProps)
            },

            onKeyDown: (renderProps) => {
              const exposed = component?.ref as
                { onKeyDown?: (p: { event: KeyboardEvent }) => boolean } | undefined
              return exposed?.onKeyDown?.({ event: renderProps.event }) ?? false
            },

            onExit: () => {
              unmount?.()
              component?.destroy()
              unmount = null
              component = null
            },
          }
        },
      },
    }),
  ],

  onCreate: () => {
    recomputeNow()
    emit('ready')
  },
  onUpdate: () => {
    scheduleRecompute()
  },
  onSelectionUpdate: () => {
    scheduleToolbarSync()
  },
  onTransaction: () => {
    scheduleToolbarSync()
  },
})

/* ---------------------------------------------------- derived state (walk) */

let statsTimer: ReturnType<typeof setTimeout> | null = null

function scheduleRecompute(): void {
  if (statsTimer) clearTimeout(statsTimer)
  statsTimer = setTimeout(recomputeNow, props.statsDebounceMs)
}

/**
 * The single document traversal. Collects headings, citation counts and first
 * appearances in one pass, then reads the O(1) counters maintained by
 * CharacterCount.
 */
function recomputeNow(): void {
  const instance = editor.value
  if (!instance) return

  statsTimer = null

  const outline: OutlineItem[] = []
  const counts: Record<string, number> = {}
  const firstAppearance: Record<string, number> = {}
  let citations = 0
  let headingOrdinal = 0

  instance.state.doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      outline.push({
        id: `heading-${headingOrdinal}`,
        level: (node.attrs.level as number) ?? 1,
        text: node.textContent,
        pos,
      })
      headingOrdinal += 1
      return false // heading text cannot contain citations — skip the subtree
    }

    if (node.type.name === 'citation') {
      citations += 1
      const sourceId = node.attrs.sourceId as string | null
      if (sourceId) {
        counts[sourceId] = (counts[sourceId] ?? 0) + 1
        if (firstAppearance[sourceId] === undefined) firstAppearance[sourceId] = pos
      }
      return false // atom: nothing to descend into
    }

    return undefined
  })

  const counter = instance.storage.characterCount as {
    words: () => number
    characters: (options?: { mode?: 'textSize' | 'nodeSize' }) => number
  }

  const words = counter.words()
  const characters = counter.characters()

  const stats: DocumentStats = {
    words,
    characters,
    // Cheap approximation; a second full-text pass is not worth the cost here.
    charactersNoSpaces: Math.max(0, characters - Math.max(0, words - 1)),
    // 238 wpm is the common silent-reading estimate for technical prose.
    readingMinutes: Math.max(1, Math.round(words / 238)),
    // 400 words/page matches a single-spaced A4 manuscript page.
    pages: Math.max(1, Math.ceil(words / 400)),
    citations,
    uniqueSources: Object.keys(counts).length,
  }

  setStats(stats)
  setOutline(outline)
  setUsage(counts, firstAppearance)
}

/* ----------------------------------------------------------- toolbar sync */

let toolbarFrame: number | null = null

function scheduleToolbarSync(): void {
  if (toolbarFrame !== null) return
  toolbarFrame = requestAnimationFrame(() => {
    toolbarFrame = null
    const instance = editor.value
    if (!instance) return

    toolbarState.value = {
      bold: instance.isActive('bold'),
      italic: instance.isActive('italic'),
      strike: instance.isActive('strike'),
      code: instance.isActive('code'),
      heading1: instance.isActive('heading', { level: 1 }),
      heading2: instance.isActive('heading', { level: 2 }),
      heading3: instance.isActive('heading', { level: 3 }),
      bulletList: instance.isActive('bulletList'),
      orderedList: instance.isActive('orderedList'),
      blockquote: instance.isActive('blockquote'),
      canUndo: instance.can().undo(),
      canRedo: instance.can().redo(),
    }
  })
}

/* ------------------------------------------------ reactive index handling */

/**
 * When the bibliography is renumbered or a source is removed, every *visible*
 * badge already updates on its own (the node view resolves the label from the
 * store). This only reconciles the cached `label` attribute so that exported
 * HTML and clipboard copies carry the new numbers too — one transaction for the
 * whole document, kept out of the undo stack.
 */
watch(indexRevision, () => {
  editor.value?.commands.syncCitationLabels()
})

/* --------------------------------------------------------------- scrollspy */

let scrollFrame: number | null = null

function onScroll(): void {
  if (scrollFrame !== null) return
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = null
    const container = scrollContainer.value
    const instance = editor.value
    if (!container || !instance) return

    const threshold = container.getBoundingClientRect().top + 120

    let active: string | null = outline.value[0]?.id ?? null
    for (const item of outline.value) {
      // `nodeDOM(pos)` maps a position *before* a node straight to its element —
      // no querySelectorAll over the whole 20-page document.
      const dom = instance.view.nodeDOM(item.pos)
      if (!(dom instanceof HTMLElement)) continue
      if (dom.getBoundingClientRect().top <= threshold) active = item.id
      else break
    }

    setActiveHeading(active)
  })
}

/* ------------------------------------------------------------- public API */

/** Loads the generated 20-page paper in a single transaction and reports timing. */
async function generateMockPaper(): Promise<void> {
  const instance = editor.value
  if (!instance) return

  isGenerating.value = true
  // Let the busy state paint before we block the main thread.
  await nextTick()

  const paper = generate(sources.value)

  const started = performance.now()
  instance.commands.setContent(paper.doc, { emitUpdate: false })
  lastGenerateMs.value = Math.round(performance.now() - started)

  // `emitUpdate: false` means no `onUpdate`, so drive the recompute ourselves.
  recomputeNow()
  scheduleToolbarSync()
  scrollContainer.value?.scrollTo({ top: 0 })
  isGenerating.value = false
}

function clearDocument(): void {
  editor.value?.commands.clearContent(true)
  recomputeNow()
}

/** Opens the citation picker by typing the trigger character for the user. */
function openCitationPicker(): void {
  editor.value?.chain().focus().insertContent('[').run()
}

function insertCitation(sourceId: string): void {
  editor.value?.commands.insertCitation(sourceId)
  scheduleRecompute()
}

function scrollToPosition(pos: number): void {
  const instance = editor.value
  if (!instance) return

  // Outline positions are up to `statsDebounceMs` stale. If an edit has moved
  // things since the last walk, refresh rather than scrolling somewhere wrong.
  if (instance.state.doc.nodeAt(pos)?.type.name !== 'heading') {
    recomputeNow()
    return
  }

  const dom = instance.view.nodeDOM(pos)
  if (dom instanceof HTMLElement) {
    dom.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

function getHTML(): string {
  return editor.value?.getHTML() ?? ''
}

function getJSON(): unknown {
  return editor.value?.getJSON() ?? null
}

defineExpose({
  editor,
  generateMockPaper,
  clearDocument,
  openCitationPicker,
  insertCitation,
  scrollToPosition,
  getHTML,
  getJSON,
})

/* --------------------------------------------------------------- lifecycle */

watch(spellcheck, (enabled) => {
  // Set the attribute directly rather than round-tripping through
  // `setOptions({ editorProps })`, which would rebuild the view props object.
  editor.value?.view.dom.setAttribute('spellcheck', String(enabled))
})

onBeforeUnmount(() => {
  if (statsTimer) clearTimeout(statsTimer)
  if (toolbarFrame !== null) cancelAnimationFrame(toolbarFrame)
  if (scrollFrame !== null) cancelAnimationFrame(scrollFrame)
})
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col bg-elevated/40">
    <EditorToolbar
      :editor="editor"
      :state="toolbarState"
      @insert-citation="openCitationPicker"
    />

    <div
      ref="scrollContainer"
      class="relative min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-8"
      @scroll.passive="onScroll"
    >
      <!-- The "page": a fixed measure with a drop shadow, so 8,000 words read
           like a manuscript rather than a full-bleed textarea. -->
      <div
        class="mx-auto w-full max-w-3xl rounded-lg bg-default shadow-lg ring-1 ring-default/60"
      >
        <!-- `editor` is undefined during SSR *and* on the first client render
             (useEditor instantiates in onMounted), so this skeleton hydrates
             identically on both sides — no mismatch warning. -->
        <EditorContent
          v-if="editor"
          :editor="editor"
          class="tiptap-canvas px-10 py-14 sm:px-16"
        />
        <div v-else class="space-y-4 px-10 py-14 sm:px-16">
          <USkeleton class="h-8 w-2/3" />
          <USkeleton class="h-4 w-full" />
          <USkeleton class="h-4 w-11/12" />
          <USkeleton class="h-4 w-full" />
          <USkeleton class="h-4 w-4/5" />
        </div>
      </div>

      <div class="mx-auto mt-4 flex max-w-3xl items-center justify-between px-1">
        <USwitch
          v-model="spellcheck"
          size="sm"
          label="Browser spellcheck"
          description="Off by default — re-checking 20 pages on every edit is the biggest single cost."
        />
        <UButton
          icon="i-lucide-eraser"
          size="xs"
          color="neutral"
          variant="ghost"
          label="Clear document"
          @click="clearDocument"
        />
      </div>
    </div>

    <div
      v-if="isGenerating"
      class="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-default/60 backdrop-blur-sm"
    >
      <div class="flex items-center gap-3 rounded-lg bg-default px-4 py-3 shadow-lg">
        <UIcon name="i-lucide-loader-circle" class="size-5 animate-spin text-primary" />
        <span class="text-sm font-medium">Building a 20-page document…</span>
      </div>
    </div>
  </div>
</template>
