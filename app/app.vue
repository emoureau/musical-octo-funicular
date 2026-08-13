<script setup lang="ts">
import TiptapEditor from '~/components/Editor/TiptapEditor.vue'
import DocumentOutline from '~/components/Sidebar/DocumentOutline.vue'
import DocumentStats from '~/components/Sidebar/DocumentStats.vue'
import SourceLibrary from '~/components/Sidebar/SourceLibrary.vue'
import AddSourceModal from '~/components/Modal/AddSourceModal.vue'
import ExportModal from '~/components/Modal/ExportModal.vue'
import type { ExportFormat } from '~/types'

/**
 * Application shell: three panes, independently scrolled.
 *
 * The editor is the only component that talks to ProseMirror. Panels reach it
 * through a template ref and its exposed API, which keeps the ProseMirror
 * instance out of global state and makes the data flow one-directional:
 * editor → shared document state → panels → events → editor.
 */
useHead({
  title: 'TipTap Long-Doc Citation PoC',
  meta: [{
    name: 'description',
    content: 'Nuxt 4 + TipTap proof of concept for 20-page documents with dynamic inline citations.',
  }],
})

const editorRef = useTemplateRef<InstanceType<typeof TiptapEditor>>('editorRef')

const { documentTitle, stats, isGenerating } = useDocumentState()
const toast = useToast()

/* ------------------------------------------------------------- panel state */

const showOutline = ref(true)
const showLibrary = ref(true)

/* -------------------------------------------------------------- modals */

const addSourceOpen = ref(false)
const addSourceTitle = ref('')

const exportOpen = ref(false)
const exportFormat = ref<ExportFormat>('html')
const exportContent = ref('')

const exportFilename = computed(() => {
  const slug = documentTitle.value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60) || 'document'
  return `${slug}.${exportFormat.value}`
})

const exportItems = computed(() => [[
  {
    label: 'Export HTML',
    icon: 'i-lucide-code-xml',
    onSelect: () => openExport('html'),
  },
  {
    label: 'Export JSON',
    icon: 'i-lucide-braces',
    onSelect: () => openExport('json'),
  },
]])

function openExport(format: ExportFormat): void {
  const editor = editorRef.value
  if (!editor) return

  exportFormat.value = format
  exportContent.value = format === 'html'
    ? formatHtml(editor.getHTML())
    : JSON.stringify(editor.getJSON(), null, 2)
  exportOpen.value = true
}

/** Newline between top-level blocks so the preview is readable. */
function formatHtml(html: string): string {
  return html.replace(/></g, '>\n<')
}

/* ------------------------------------------------------------- editor ops */

async function generate(): Promise<void> {
  await editorRef.value?.generateMockPaper()
  toast.add({
    title: 'Mock paper loaded',
    description: `${stats.value.words.toLocaleString()} words · ${stats.value.pages} pages · ${stats.value.citations} citations.`,
    icon: 'i-lucide-file-text',
    color: 'success',
  })
}

function onInsertCitation(sourceId: string): void {
  editorRef.value?.insertCitation(sourceId)
}

function onNavigate(pos: number): void {
  editorRef.value?.scrollToPosition(pos)
}

/* The suggestion dropdown can ask for the "add source" modal when a query
   matches nothing; it dispatches a window event so the ProseMirror plugin never
   needs a reference to this component. */
function onAddSourceRequest(event: Event): void {
  addSourceTitle.value = (event as CustomEvent<string>).detail ?? ''
  addSourceOpen.value = true
}

function openAddSource(): void {
  addSourceTitle.value = ''
  addSourceOpen.value = true
}

onMounted(() => window.addEventListener('sources:add-request', onAddSourceRequest))
onBeforeUnmount(() => window.removeEventListener('sources:add-request', onAddSourceRequest))
</script>

<template>
  <UApp>
    <div class="flex h-screen flex-col overflow-hidden bg-elevated/30">
      <!-- ------------------------------------------------------- header -->
      <header
        class="flex h-14 shrink-0 items-center gap-3 border-b border-default bg-default px-3 sm:px-4"
      >
        <div class="flex shrink-0 items-center gap-2">
          <span class="flex size-7 items-center justify-center rounded-md bg-primary/10">
            <UIcon name="i-lucide-book-marked" class="size-4 text-primary" />
          </span>
          <span class="hidden text-sm font-semibold text-highlighted lg:block">
            TipTap Long-Doc Citation PoC
          </span>
        </div>

        <div class="mx-1 hidden h-6 w-px bg-accented lg:block" />

        <UInput
          v-model="documentTitle"
          variant="ghost"
          size="sm"
          placeholder="Untitled document"
          class="min-w-0 flex-1"
          :ui="{ base: 'font-medium truncate' }"
          aria-label="Document title"
        />

        <div class="flex shrink-0 items-center gap-1.5">
          <UBadge
            v-if="stats.words > 0"
            :label="`${stats.pages} pages`"
            color="neutral"
            variant="subtle"
            size="sm"
            class="hidden sm:inline-flex"
          />

          <UButton
            icon="i-lucide-wand-sparkles"
            color="primary"
            size="sm"
            label="Generate mock paper"
            :loading="isGenerating"
            @click="generate"
          />

          <UDropdownMenu :items="exportItems">
            <UButton
              icon="i-lucide-download"
              color="neutral"
              variant="ghost"
              size="sm"
              trailing-icon="i-lucide-chevron-down"
              label="Export"
            />
          </UDropdownMenu>

          <div class="mx-0.5 h-6 w-px bg-accented" />

          <UTooltip :text="showOutline ? 'Hide outline' : 'Show outline'">
            <UButton
              icon="i-lucide-panel-left"
              color="neutral"
              :variant="showOutline ? 'soft' : 'ghost'"
              size="sm"
              square
              aria-label="Toggle outline panel"
              @click="showOutline = !showOutline"
            />
          </UTooltip>
          <UTooltip :text="showLibrary ? 'Hide source library' : 'Show source library'">
            <UButton
              icon="i-lucide-panel-right"
              color="neutral"
              :variant="showLibrary ? 'soft' : 'ghost'"
              size="sm"
              square
              aria-label="Toggle library panel"
              @click="showLibrary = !showLibrary"
            />
          </UTooltip>
          <UColorModeButton />
        </div>
      </header>

      <!-- --------------------------------------------------------- body -->
      <div class="flex min-h-0 flex-1">
        <aside
          v-if="showOutline"
          class="hidden w-64 shrink-0 border-r border-default bg-default lg:block"
        >
          <DocumentOutline @navigate="onNavigate" />
        </aside>

        <main class="flex min-w-0 flex-1 flex-col">
          <TiptapEditor ref="editorRef" />
        </main>

        <aside
          v-if="showLibrary"
          class="hidden w-80 shrink-0 border-l border-default bg-default xl:flex xl:flex-col"
        >
          <DocumentStats />
          <SourceLibrary
            class="min-h-0 flex-1"
            @insert="onInsertCitation"
            @add-source="openAddSource"
          />
        </aside>
      </div>
    </div>

    <AddSourceModal v-model:open="addSourceOpen" :initial-title="addSourceTitle" />

    <ExportModal
      v-model:open="exportOpen"
      :format="exportFormat"
      :content="exportContent"
      :filename="exportFilename"
    />
  </UApp>
</template>
