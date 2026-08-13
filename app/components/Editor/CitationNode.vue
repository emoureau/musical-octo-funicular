<script setup lang="ts">
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'

/**
 * Vue node view for the `citation` atom.
 *
 * ## Performance note
 *
 * Every citation is a real (tiny) Vue component instance mounted inside the
 * contenteditable. The 8,000-word mock paper contains 163 of them, each
 * rendering a single `<span>`. That is the largest single population of Vue
 * instances in the app, so it is worth being precise: node views are created
 * lazily as their node enters the DOM, and ProseMirror reuses them across every
 * transaction that does not touch that node — typing in section 9 never
 * re-mounts the badges in section 2.
 *
 * If you needed thousands of citations rather than hundreds, the next step
 * would be to drop the Vue node view and render the badge as a ProseMirror
 * decoration instead, trading the popover for a cheaper plain-DOM widget.
 *
 * The badge text is *not* stored in the document. It is derived here from the
 * reactive library, which is why renumbering the bibliography repaints every
 * badge without producing a single ProseMirror transaction.
 */
const props = defineProps(nodeViewProps)

const { getSource, usageFor } = useSources()

const sourceId = computed(() => props.node.attrs.sourceId as string | null)
const source = computed(() => getSource(sourceId.value))
const isOrphan = computed(() => !source.value)

/** Live label — falls back to the cached attribute, then to a broken marker. */
const label = computed(() => {
  if (source.value) return `[${source.value.index}]`
  return (props.node.attrs.label as string | null) ?? '[?]'
})

const open = ref(false)

function removeCitation(): void {
  open.value = false
  props.deleteNode()
}

function focusInLibrary(): void {
  open.value = false
  if (sourceId.value) {
    // Consumed by SourceLibrary.vue to scroll + highlight the entry.
    window.dispatchEvent(new CustomEvent('citation:reveal', { detail: sourceId.value }))
  }
}
</script>

<template>
  <NodeViewWrapper
    as="span"
    class="citation-node"
    :data-selected="props.selected ? '' : undefined"
  >
    <UPopover v-model:open="open" arrow :content="{ side: 'bottom', align: 'start' }">
      <span
        class="citation-badge"
        :class="isOrphan && 'citation-badge--orphan'"
        role="button"
        :aria-label="source ? `Citation ${label}: ${source.title}` : 'Citation with a missing source'"
        :title="source ? source.title : 'Source removed from the library'"
        contenteditable="false"
      >{{ label }}</span>

      <template #content>
        <div class="w-80 p-3">
          <div v-if="source" class="space-y-2">
            <div class="flex items-start justify-between gap-2">
              <UBadge :label="label" color="primary" variant="subtle" size="sm" />
              <UBadge
                :label="`cited ${usageFor(source.id)}×`"
                color="neutral"
                variant="outline"
                size="sm"
              />
            </div>

            <p class="text-sm font-medium leading-snug text-highlighted">
              {{ source.title }}
            </p>
            <p class="text-xs text-muted">
              {{ source.authors }} ({{ source.year }})
            </p>
            <p v-if="source.journal" class="text-xs italic text-dimmed">
              {{ source.journal }}
            </p>
            <p v-if="source.doi" class="truncate text-xs text-dimmed">
              DOI: {{ source.doi }}
            </p>

            <div class="flex gap-2 pt-1">
              <UButton
                icon="i-lucide-library"
                size="xs"
                variant="soft"
                color="neutral"
                label="Show in library"
                @click="focusInLibrary"
              />
              <UButton
                icon="i-lucide-trash-2"
                size="xs"
                variant="ghost"
                color="error"
                label="Remove"
                @click="removeCitation"
              />
            </div>
          </div>

          <div v-else class="space-y-2">
            <div class="flex items-center gap-2 text-error">
              <UIcon name="i-lucide-triangle-alert" class="size-4" />
              <p class="text-sm font-medium">
                Source unavailable
              </p>
            </div>
            <p class="text-xs text-muted">
              This citation points at <code class="text-xs">{{ sourceId }}</code>, which is no
              longer in the library. The document is still valid — the badge degrades to
              <code>[?]</code> until the source is restored.
            </p>
            <UButton
              icon="i-lucide-trash-2"
              size="xs"
              variant="soft"
              color="error"
              label="Delete citation"
              @click="removeCitation"
            />
          </div>
        </div>
      </template>
    </UPopover>
  </NodeViewWrapper>
</template>
