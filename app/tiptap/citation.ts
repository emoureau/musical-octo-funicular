import { Node, VueNodeViewRenderer, mergeAttributes } from '@tiptap/vue-3'
import Suggestion, { type SuggestionOptions } from '@tiptap/suggestion'
import { PluginKey } from '@tiptap/pm/state'
import CitationNode from '~/components/Editor/CitationNode.vue'
import type { Source } from '~/types'

/**
 * # Citation node
 *
 * An **inline atom**: it occupies exactly one position in the document, has no
 * child content, and ProseMirror never lets the cursor inside it. That matters
 * for a long document — the whole citation is a single leaf, so editing text
 * around it never re-parses or re-renders it.
 *
 * ## Where the displayed number comes from
 *
 * `sourceId` is the only durable truth. The `[3]` a reader sees is resolved at
 * *render* time by the Vue node view from the reactive source library, so
 * renumbering the bibliography updates every badge in the document without
 * touching the document at all — no transaction, no undo entry, no re-render of
 * the surrounding paragraphs.
 *
 * `label` is a denormalised cache of that string, needed only by render paths
 * that cannot reach Vue reactivity: `editor.getHTML()`, clipboard
 * serialization, and server-side `generateHTML()`. The `syncCitationLabels`
 * command reconciles it in one batched transaction when indices change.
 *
 * ## Serialization contract
 *
 * ```html
 * <cite data-source-id="src_devlin19">[2]</cite>
 * ```
 *
 * `parseHTML` matches `cite[data-source-id]` and recovers `label` from the
 * element's text content, so an exported document round-trips through
 * `setContent()` back into real citation nodes.
 */

export interface CitationOptions {
  /** Extra attributes merged onto the serialized `<cite>` element. */
  HTMLAttributes: Record<string, unknown>
  /**
   * Resolves the current label for a source id. Injected by the host component
   * so the extension itself stays free of any store import.
   */
  resolveLabel: (sourceId: string | null) => string
  /** Suggestion configuration; `editor` is supplied by the extension. */
  suggestion: Omit<SuggestionOptions<Source, CitationSuggestionPayload>, 'editor'>
}

/** What the suggestion dropdown hands back when the user picks an entry. */
export interface CitationSuggestionPayload {
  id: string
  label: string
}

declare module '@tiptap/vue-3' {
  interface Commands<ReturnType> {
    citation: {
      /** Inserts a citation for `sourceId` at the current selection. */
      insertCitation: (sourceId: string) => ReturnType
      /**
       * Rewrites stale cached `label` attributes in a single transaction.
       * Returns `false` (and dispatches nothing) when everything is current.
       */
      syncCitationLabels: () => ReturnType
    }
  }
}

export const citationPluginKey = new PluginKey('citationSuggestion')

export const Citation = Node.create<CitationOptions>({
  name: 'citation',

  group: 'inline',
  inline: true,
  // `atom` + `selectable`: the node is selected as a unit, never entered.
  atom: true,
  selectable: true,
  draggable: false,

  addOptions() {
    return {
      HTMLAttributes: {},
      resolveLabel: () => '[?]',
      suggestion: {
        char: '[',
        // Allow the trigger anywhere, including immediately after a word.
        allowedPrefixes: null,
        pluginKey: citationPluginKey,
      },
    }
  },

  addAttributes() {
    return {
      sourceId: {
        default: null,
        parseHTML: element => element.getAttribute('data-source-id'),
        renderHTML: (attributes) => {
          if (!attributes.sourceId) return {}
          return { 'data-source-id': attributes.sourceId as string }
        },
      },
      label: {
        default: null,
        // Recovered from the element's text — `<cite ...>[2]</cite>`.
        parseHTML: element => element.textContent?.trim() || null,
        // Serialized as the element's *content*, not as an attribute.
        renderHTML: () => ({}),
      },
    }
  },

  parseHTML() {
    return [
      { tag: 'cite[data-source-id]' },
      // Tolerate the generic mention-style markup some editors paste.
      { tag: 'span[data-citation][data-source-id]' },
    ]
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'cite',
      mergeAttributes({ 'data-citation': '' }, this.options.HTMLAttributes, HTMLAttributes),
      (node.attrs.label as string | null) ?? '[?]',
    ]
  },

  /** Used by `getText()`, plain-text copy, and the word counter. */
  renderText({ node }) {
    return (node.attrs.label as string | null) ?? '[?]'
  },

  addNodeView() {
    return VueNodeViewRenderer(CitationNode)
  },

  addCommands() {
    return {
      insertCitation: sourceId => ({ chain }) => {
        return chain()
          .focus()
          .insertContent({
            type: this.name,
            attrs: { sourceId, label: this.options.resolveLabel(sourceId) },
          })
          .run()
      },

      syncCitationLabels: () => ({ tr, state, dispatch }) => {
        let changed = false

        // Attribute-only updates never change node sizes, so positions
        // collected during this walk stay valid for the whole transaction.
        state.doc.descendants((node, pos) => {
          if (node.type.name !== this.name) return
          const next = this.options.resolveLabel(node.attrs.sourceId as string | null)
          if (next !== node.attrs.label) {
            tr.setNodeAttribute(pos, 'label', next)
            changed = true
          }
        })

        if (!changed) return false

        // Label upkeep is bookkeeping, not an edit: keep it out of the undo
        // stack so Ctrl+Z never "un-renumbers" the bibliography.
        if (dispatch) tr.setMeta('addToHistory', false)
        return true
      },
    }
  },

  addKeyboardShortcuts() {
    return {
      // Backspace directly after a citation deletes the whole atom in one press
      // rather than leaving ProseMirror to select it first.
      Backspace: () => this.editor.commands.command(({ tr, state }) => {
        const { empty, anchor } = state.selection
        if (!empty) return false

        const before = state.doc.resolve(anchor).nodeBefore
        if (before?.type.name !== this.name) return false

        tr.delete(anchor - before.nodeSize, anchor)
        return true
      }),
    }
  },

  addProseMirrorPlugins() {
    return [
      Suggestion<Source, CitationSuggestionPayload>({
        editor: this.editor,
        ...this.options.suggestion,
      }),
    ]
  },
})

export default Citation
