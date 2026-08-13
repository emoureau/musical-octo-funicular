<script setup lang="ts">
import type { CitationSuggestionPayload } from '~/tiptap/citation'
import type { Source } from '~/types'

/**
 * Dropdown shown while the user types the `[` citation trigger.
 *
 * Mounted by TipTap's `VueRenderer` and positioned by the suggestion plugin's
 * managed `mount()` (Floating UI under the hood), so it is *not* part of the
 * editor's DOM tree — nothing here can end up inside the contenteditable.
 *
 * The root must stay a single, unconditionally rendered element: `VueRenderer`
 * hands `el.firstElementChild` to the positioner.
 */
const props = defineProps<{
  items: Source[]
  query: string
  loading?: boolean
  command: (payload: CitationSuggestionPayload) => void
}>()

const selectedIndex = ref(0)

watch(() => props.items, () => {
  selectedIndex.value = 0
})

function select(index: number): void {
  const source = props.items[index]
  if (!source) return
  props.command({ id: source.id, label: `[${source.index}]` })
}

function move(delta: number): void {
  const count = props.items.length
  if (count === 0) return
  selectedIndex.value = (selectedIndex.value + delta + count) % count
}

function requestNewSource(): void {
  window.dispatchEvent(new CustomEvent('sources:add-request', { detail: props.query }))
}

/**
 * Called by the suggestion plugin before ProseMirror sees the key.
 * Returning `true` swallows the event.
 */
function onKeyDown({ event }: { event: KeyboardEvent }): boolean {
  if (event.key === 'ArrowUp') {
    move(-1)
    return true
  }
  if (event.key === 'ArrowDown') {
    move(1)
    return true
  }
  if (event.key === 'Enter' || event.key === 'Tab') {
    if (props.items.length === 0) return false
    select(selectedIndex.value)
    return true
  }
  return false
}

defineExpose({ onKeyDown })
</script>

<template>
  <div
    class="w-96 overflow-hidden rounded-lg border border-default bg-default shadow-lg ring-1 ring-default/5"
  >
    <div class="flex items-center justify-between border-b border-default px-3 py-2">
      <span class="text-xs font-medium text-muted">
        {{ props.query ? `Sources matching “${props.query}”` : 'Insert citation' }}
      </span>
      <span class="flex items-center gap-1 text-[10px] text-dimmed">
        <UKbd value="↑" /><UKbd value="↓" /> navigate <UKbd value="↵" /> insert
      </span>
    </div>

    <ul v-if="props.items.length" class="max-h-72 overflow-y-auto py-1">
      <li v-for="(source, index) in props.items" :key="source.id">
        <button
          type="button"
          class="flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors"
          :class="index === selectedIndex ? 'bg-elevated' : 'hover:bg-elevated/50'"
          @click="select(index)"
          @mouseenter="selectedIndex = index"
        >
          <span
            class="mt-0.5 shrink-0 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-xs text-primary"
          >[{{ source.index }}]</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-highlighted">
              {{ source.title }}
            </span>
            <span class="block truncate text-xs text-muted">
              {{ source.authors }} · {{ source.year }}
            </span>
          </span>
        </button>
      </li>
    </ul>

    <div v-else class="px-3 py-6 text-center">
      <p class="text-sm text-muted">
        No source matches <span class="font-medium">“{{ props.query }}”</span>
      </p>
      <UButton
        class="mt-2"
        icon="i-lucide-plus"
        size="xs"
        variant="soft"
        label="Add it to the library"
        @click="requestNewSource"
      />
    </div>
  </div>
</template>
