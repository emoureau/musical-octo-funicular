<script setup lang="ts">
import type { Editor } from '@tiptap/vue-3'
import type { ToolbarState } from '~/types'

/**
 * Formatting toolbar.
 *
 * It renders from a plain `state` object rather than calling `editor.isActive()`
 * inline: `useEditor()` returns a `shallowRef` with no transaction-level
 * reactivity, so the parent recomputes this snapshot once per animation frame
 * and passes it down. Fifteen `isActive()` probes per keystroke on an
 * 8,000-word document is wasted work; one coalesced snapshot is not.
 */
const props = defineProps<{
  editor: Editor | undefined
  state: ToolbarState
}>()

const emit = defineEmits<{
  (e: 'insert-citation'): void
}>()

/** Chained commands always refocus the editor so the toolbar never steals the caret. */
function run(fn: (chain: ReturnType<Editor['chain']>) => void): void {
  if (!props.editor) return
  const chain = props.editor.chain().focus()
  fn(chain)
}
</script>

<template>
  <div
    class="sticky top-0 z-20 flex flex-wrap items-center gap-1 border-b border-default bg-default/85 px-3 py-2 backdrop-blur"
  >
    <UTooltip text="Undo" :kbds="['meta', 'Z']">
      <UButton
        icon="i-lucide-undo-2"
        color="neutral"
        variant="ghost"
        size="sm"
        square
        :disabled="!props.state.canUndo"
        aria-label="Undo"
        @click="run(c => c.undo().run())"
      />
    </UTooltip>
    <UTooltip text="Redo" :kbds="['meta', 'shift', 'Z']">
      <UButton
        icon="i-lucide-redo-2"
        color="neutral"
        variant="ghost"
        size="sm"
        square
        :disabled="!props.state.canRedo"
        aria-label="Redo"
        @click="run(c => c.redo().run())"
      />
    </UTooltip>

    <div class="mx-1 h-5 w-px bg-accented" />

    <UButton
      icon="i-lucide-bold"
      color="neutral"
      variant="ghost"
      size="sm"
      square
      :active="props.state.bold"
      active-variant="soft"
      active-color="primary"
      aria-label="Bold"
      @click="run(c => c.toggleBold().run())"
    />
    <UButton
      icon="i-lucide-italic"
      color="neutral"
      variant="ghost"
      size="sm"
      square
      :active="props.state.italic"
      active-variant="soft"
      active-color="primary"
      aria-label="Italic"
      @click="run(c => c.toggleItalic().run())"
    />
    <UButton
      icon="i-lucide-strikethrough"
      color="neutral"
      variant="ghost"
      size="sm"
      square
      :active="props.state.strike"
      active-variant="soft"
      active-color="primary"
      aria-label="Strikethrough"
      @click="run(c => c.toggleStrike().run())"
    />
    <UButton
      icon="i-lucide-code"
      color="neutral"
      variant="ghost"
      size="sm"
      square
      :active="props.state.code"
      active-variant="soft"
      active-color="primary"
      aria-label="Inline code"
      @click="run(c => c.toggleCode().run())"
    />

    <div class="mx-1 h-5 w-px bg-accented" />

    <UButton
      icon="i-lucide-heading-1"
      color="neutral"
      variant="ghost"
      size="sm"
      square
      :active="props.state.heading1"
      active-variant="soft"
      active-color="primary"
      aria-label="Heading 1"
      @click="run(c => c.toggleHeading({ level: 1 }).run())"
    />
    <UButton
      icon="i-lucide-heading-2"
      color="neutral"
      variant="ghost"
      size="sm"
      square
      :active="props.state.heading2"
      active-variant="soft"
      active-color="primary"
      aria-label="Heading 2"
      @click="run(c => c.toggleHeading({ level: 2 }).run())"
    />
    <UButton
      icon="i-lucide-heading-3"
      color="neutral"
      variant="ghost"
      size="sm"
      square
      :active="props.state.heading3"
      active-variant="soft"
      active-color="primary"
      aria-label="Heading 3"
      @click="run(c => c.toggleHeading({ level: 3 }).run())"
    />

    <div class="mx-1 h-5 w-px bg-accented" />

    <UButton
      icon="i-lucide-list"
      color="neutral"
      variant="ghost"
      size="sm"
      square
      :active="props.state.bulletList"
      active-variant="soft"
      active-color="primary"
      aria-label="Bullet list"
      @click="run(c => c.toggleBulletList().run())"
    />
    <UButton
      icon="i-lucide-list-ordered"
      color="neutral"
      variant="ghost"
      size="sm"
      square
      :active="props.state.orderedList"
      active-variant="soft"
      active-color="primary"
      aria-label="Ordered list"
      @click="run(c => c.toggleOrderedList().run())"
    />
    <UButton
      icon="i-lucide-quote"
      color="neutral"
      variant="ghost"
      size="sm"
      square
      :active="props.state.blockquote"
      active-variant="soft"
      active-color="primary"
      aria-label="Blockquote"
      @click="run(c => c.toggleBlockquote().run())"
    />

    <div class="mx-1 h-5 w-px bg-accented" />

    <UTooltip text="Or type “[” anywhere in the document">
      <UButton
        icon="i-lucide-book-marked"
        color="primary"
        variant="soft"
        size="sm"
        label="Insert citation"
        @click="emit('insert-citation')"
      />
    </UTooltip>
  </div>
</template>
