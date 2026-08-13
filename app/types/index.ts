import type { JSONContent } from '@tiptap/vue-3'

/**
 * Shared domain types for the citation PoC.
 */

/** A single bibliography entry. `index` is the 1-based display number (`[3]`). */
export interface Source {
  id: string
  index: number
  title: string
  authors: string
  year: number
  journal?: string
  doi?: string
}

/** Everything the user supplies when adding a source; `id`/`index` are assigned by the store. */
export type SourceDraft = Omit<Source, 'id' | 'index'>

/**
 * Attributes stored on a `citation` node.
 *
 * `sourceId` is the single source of truth. `label` is a *cache* of the
 * rendered `[n]` string: the Vue node view never reads it (it resolves the live
 * index from the store instead), but non-Vue render paths — `getHTML()`,
 * copy/paste serialization, `generateHTML()` on the server — do. It is kept in
 * sync by the `syncCitationLabels` command.
 */
export interface CitationAttributes {
  sourceId: string | null
  label: string | null
}

/** One heading extracted from the document, used by the outline / scroll-spy. */
export interface OutlineItem {
  /** Stable-per-recompute id derived from the heading's ordinal position. */
  id: string
  level: number
  text: string
  /** ProseMirror position *before* the heading node — feeds `view.nodeDOM(pos)`. */
  pos: number
}

/** Live document metrics shown in the right panel. */
export interface DocumentStats {
  words: number
  characters: number
  charactersNoSpaces: number
  readingMinutes: number
  pages: number
  citations: number
  uniqueSources: number
}

/** Result of the mock-paper generator. */
export interface GeneratedPaper {
  /** ProseMirror JSON — handed to `setContent` in a single transaction. */
  doc: JSONContent
  words: number
  citations: number
  sections: number
}

export type ExportFormat = 'html' | 'json'

/**
 * Snapshot of the marks/nodes active at the caret, recomputed once per frame by
 * the editor and passed down to the toolbar. See EditorToolbar.vue for why this
 * is a snapshot rather than live `editor.isActive()` calls.
 */
export interface ToolbarState {
  bold: boolean
  italic: boolean
  strike: boolean
  code: boolean
  heading1: boolean
  heading2: boolean
  heading3: boolean
  bulletList: boolean
  orderedList: boolean
  blockquote: boolean
  canUndo: boolean
  canRedo: boolean
}
