<script setup lang="ts">
import type { Source } from '~/types'

/**
 * Source library + citation manager (right panel).
 *
 * Citation counts come from the editor's document walk, so this list stays in
 * sync with the document without ever reading the ProseMirror state itself.
 *
 * Reordering here is what exercises the "index changes" requirement: it mutates
 * only `Source.index`, and every badge in the document repaints because the node
 * views resolve their label from this store. The document is then touched once,
 * by `syncCitationLabels`, purely to refresh the cached export labels.
 */
const emit = defineEmits<{
  (e: 'insert', sourceId: string): void
  (e: 'add-source'): void
}>()

const {
  sources,
  usage,
  total,
  citedCount,
  usageFor,
  removeSource,
  restoreSource,
  moveSource,
  reorderByAppearance,
  resetSources,
} = useSources()

const toast = useToast()

const query = ref('')
const filter = ref<'all' | 'cited' | 'uncited'>('all')
const revealedId = ref<string | null>(null)

const filtered = computed<Source[]>(() => {
  const q = query.value.trim().toLowerCase()

  return sources.value.filter((source) => {
    if (filter.value === 'cited' && usageFor(source.id) === 0) return false
    if (filter.value === 'uncited' && usageFor(source.id) > 0) return false
    if (!q) return true

    const haystack
      = `${source.index} ${source.title} ${source.authors} ${source.year} ${source.journal ?? ''}`
        .toLowerCase()
    return q.split(/\s+/).every(term => haystack.includes(term))
  })
})

const filterItems = computed(() => [
  { label: `All ${total.value}`, value: 'all' as const },
  { label: `Cited ${citedCount.value}`, value: 'cited' as const },
  { label: `Unused ${total.value - citedCount.value}`, value: 'uncited' as const },
])

function onRemove(source: Source): void {
  const uses = usageFor(source.id)
  const removed = removeSource(source.id)
  if (!removed) return

  toast.add({
    title: `Removed “${source.title.slice(0, 42)}${source.title.length > 42 ? '…' : ''}”`,
    description: uses > 0
      ? `${uses} citation${uses === 1 ? '' : 's'} in the document now render as [?]. Later sources have been renumbered.`
      : 'The bibliography has been renumbered.',
    color: uses > 0 ? 'warning' : 'neutral',
    icon: 'i-lucide-trash-2',
    duration: 8000,
    actions: [{
      label: 'Undo',
      color: 'neutral',
      variant: 'outline',
      onClick: () => restoreSource(removed.source, removed.position),
    }],
  })
}

function onRenumber(): void {
  const count = reorderByAppearance()
  toast.add({
    title: 'Bibliography renumbered',
    description: count > 0
      ? `${count} cited source${count === 1 ? '' : 's'} reordered by first appearance; every badge in the document updated.`
      : 'No citations found in the document yet.',
    icon: 'i-lucide-arrow-down-up',
    color: 'primary',
  })
}

function onReset(): void {
  resetSources()
  toast.add({ title: 'Library reset to the 10 seed sources', icon: 'i-lucide-rotate-ccw' })
}

/* Scroll + flash an entry when a citation popover asks to reveal it. */
const listEl = useTemplateRef<HTMLElement>('listEl')
let revealTimer: ReturnType<typeof setTimeout> | null = null

function reveal(event: Event): void {
  const sourceId = (event as CustomEvent<string>).detail
  filter.value = 'all'
  query.value = ''
  revealedId.value = sourceId

  nextTick(() => {
    listEl.value
      ?.querySelector(`[data-source-id="${CSS.escape(sourceId)}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  })

  if (revealTimer) clearTimeout(revealTimer)
  revealTimer = setTimeout(() => { revealedId.value = null }, 2200)
}

onMounted(() => window.addEventListener('citation:reveal', reveal))
onBeforeUnmount(() => {
  window.removeEventListener('citation:reveal', reveal)
  if (revealTimer) clearTimeout(revealTimer)
})
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div class="border-b border-default px-4 py-3">
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-semibold text-highlighted">
          Source library
        </h2>
        <div class="flex items-center gap-1">
          <UTooltip text="Renumber sources by first appearance in the document">
            <UButton
              icon="i-lucide-arrow-down-up"
              size="xs"
              color="neutral"
              variant="ghost"
              square
              aria-label="Renumber by appearance"
              @click="onRenumber"
            />
          </UTooltip>
          <UTooltip text="Reset the library">
            <UButton
              icon="i-lucide-rotate-ccw"
              size="xs"
              color="neutral"
              variant="ghost"
              square
              aria-label="Reset library"
              @click="onReset"
            />
          </UTooltip>
          <UButton
            icon="i-lucide-plus"
            size="xs"
            color="primary"
            variant="soft"
            label="Add"
            @click="emit('add-source')"
          />
        </div>
      </div>

      <UInput
        v-model="query"
        icon="i-lucide-search"
        size="sm"
        placeholder="Search title, author, year…"
        class="mt-2 w-full"
      />

      <div class="mt-2 flex gap-1">
        <UButton
          v-for="item in filterItems"
          :key="item.value"
          size="xs"
          :color="filter === item.value ? 'primary' : 'neutral'"
          :variant="filter === item.value ? 'soft' : 'ghost'"
          :label="item.label"
          @click="filter = item.value"
        />
      </div>
    </div>

    <div ref="listEl" class="min-h-0 flex-1 overflow-y-auto p-2">
      <p v-if="!filtered.length" class="px-2 py-6 text-center text-xs text-muted">
        No source matches this filter.
      </p>

      <ul class="space-y-1.5">
        <li
          v-for="source in filtered"
          :key="source.id"
          :data-source-id="source.id"
          class="group rounded-lg border p-2.5 transition-colors"
          :class="revealedId === source.id
            ? 'border-primary bg-primary/5'
            : 'border-default bg-default hover:border-accented'"
        >
          <div class="flex items-start gap-2">
            <span
              class="mt-0.5 shrink-0 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-xs font-medium text-primary"
            >[{{ source.index }}]</span>

            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium leading-snug text-highlighted">
                {{ source.title }}
              </p>
              <p class="mt-0.5 truncate text-xs text-muted">
                {{ source.authors }} · {{ source.year }}
              </p>
              <p v-if="source.journal" class="truncate text-xs italic text-dimmed">
                {{ source.journal }}
              </p>
            </div>

            <UBadge
              :label="String(usage[source.id] ?? 0)"
              :color="(usage[source.id] ?? 0) > 0 ? 'success' : 'neutral'"
              :variant="(usage[source.id] ?? 0) > 0 ? 'subtle' : 'outline'"
              size="sm"
              class="shrink-0 font-mono"
            />
          </div>

          <div
            class="mt-2 flex items-center gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100"
          >
            <UButton
              icon="i-lucide-quote"
              size="xs"
              color="primary"
              variant="ghost"
              label="Cite here"
              @click="emit('insert', source.id)"
            />
            <div class="flex-1" />
            <UButton
              icon="i-lucide-chevron-up"
              size="xs"
              color="neutral"
              variant="ghost"
              square
              :disabled="source.index === 1"
              aria-label="Move up"
              @click="moveSource(source.id, -1)"
            />
            <UButton
              icon="i-lucide-chevron-down"
              size="xs"
              color="neutral"
              variant="ghost"
              square
              :disabled="source.index === total"
              aria-label="Move down"
              @click="moveSource(source.id, 1)"
            />
            <UButton
              icon="i-lucide-trash-2"
              size="xs"
              color="error"
              variant="ghost"
              square
              aria-label="Remove source"
              @click="onRemove(source)"
            />
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>
