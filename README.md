# TipTap Long-Doc Citation PoC

A Nuxt 4 proof of concept for editing a **20-page (~8,000-word) research paper** with
**dynamic inline citations** in TipTap — built to answer two questions:

1. Does TipTap stay responsive on a document this size?
2. Can citation numbering stay reactive (`[1]`, `[2]`, …) when the bibliography is
   reordered or a source is deleted, without rewriting the document?

```bash
npm install
npm run dev      # http://localhost:3000
```

Then press **Generate mock paper** in the header.

## Stack

| | |
|---|---|
| Nuxt | 4.5 (`app/` directory, SSR on) |
| Nuxt UI | 4.10 (Tailwind CSS v4, Lucide icons) |
| TipTap | 3.30 (`@tiptap/vue-3`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/suggestion`, `@tiptap/extensions`) |
| TypeScript | 5.9, `strict: true` — `npm run typecheck` passes clean |

## What it does

- **Citation extension** — inline atomic node, triggered by typing `[` (a suggestion
  dropdown with keyboard navigation) or from the toolbar / source library.
- **Clickable badges** — a popover shows title, authors, year, venue, DOI and usage
  count, with actions to reveal the entry in the library or delete the citation.
- **Reactive numbering** — reorder or delete a source and every badge in the document
  updates. Deleting leaves citations intact and degrades them to a red `[?]` rather
  than corrupting the document; the toast offers undo.
- **Renumber by appearance** (⇅ in the library header) — reorders the bibliography by
  first citation position in the document, the convention most journals require.
- **Mock generator** — deterministic ~8,000-word paper, 21 sections, 22 headings,
  163 citations, built as ProseMirror JSON and committed in one transaction.
- **Live panels** — outline with scroll-spy on the left; word/character/page/reading-time
  stats and the searchable source library on the right.
- **Export** — HTML or JSON, previewed in a modal before download.

## Serialization contract

Citations serialize exactly as specified and round-trip:

```html
<cite data-citation="" data-source-id="src_devlin19">[2]</cite>
```

`parseHTML` matches `cite[data-source-id]` and recovers the label from the element's
text content, so exported HTML fed back through `setContent()` becomes real citation
nodes again — verified at 163/163 nodes.

## The one deviation from the brief

The brief asked for `immediatelyRender: false` on `useEditor`. **That option does not
exist in TipTap v3** — it was a v2 / `@tiptap/react` flag, and passing it is a type
error against `Partial<EditorOptions>`.

The intent (never build a ProseMirror view during SSR) is satisfied structurally
instead: `@tiptap/vue-3`'s `useEditor` returns an empty `shallowRef` and constructs the
`Editor` inside `onMounted`, which never runs on the server. The template guards on
`v-if="editor"` and renders a skeleton that hydrates identically on both sides. See the
comment block in `app/components/Editor/TiptapEditor.vue`.

## Architecture

```
app/
├── app.vue                            three-pane shell, owns modals + editor ref
├── assets/css/main.css                Tailwind v4 + typography, page & badge styles
├── composables/
│   ├── useSources.ts                  bibliography store (10 seed papers, CRUD, reorder)
│   ├── useMockPaper.ts                deterministic 8,000-word generator → PM JSON
│   └── useDocumentState.ts            stats / outline / active heading (editor writes, panels read)
├── tiptap/
│   └── citation.ts                    the Citation node + suggestion wiring
├── components/
│   ├── Editor/
│   │   ├── TiptapEditor.vue           editor host; the only ProseMirror consumer
│   │   ├── EditorToolbar.vue          formatting + Insert citation
│   │   ├── CitationNode.vue           Vue node view for the badge + popover
│   │   └── CitationSuggestionList.vue `[` dropdown
│   ├── Sidebar/
│   │   ├── DocumentOutline.vue        left panel, scroll-spy navigator
│   │   ├── DocumentStats.vue          right panel, live metrics
│   │   └── SourceLibrary.vue          right panel, citation manager
│   └── Modal/
│       ├── AddSourceModal.vue         single entry + bulk bibliography paste
│       └── ExportModal.vue            HTML/JSON preview, copy, download
└── types/index.ts                     shared domain types
```

Four files are additions to the structure in the brief: `useDocumentState.ts`,
`DocumentStats.vue`, `CitationSuggestionList.vue`, and `ExportModal.vue`. The citation
extension lives in `app/tiptap/citation.ts` (a `.ts` module) with its node view in
`components/Editor/CitationNode.vue`, rather than putting extension code inside a
`.vue` file.

Data flows one way: **editor → `useDocumentState` → panels → events → editor**. Only
`TiptapEditor.vue` touches ProseMirror; panels reach it through the exposed API on a
template ref.

## Performance notes

The measured shape of the generated document is the opposite of what "20 pages"
suggests:

```
8,075 words | 163 citations | 56,343 doc positions
  102 top-level blocks
  542 ProseMirror nodes total (130 block, 249 text, 163 citation atoms)
  full doc.descendants() walk: ~0.02 ms
```

ProseMirror stores an unbroken run of unstyled text as **one** text node, so the whole
paper is ~540 nodes. Consequences, all implemented:

- **The traversal is free; the fan-out is not.** Stats, outline and citation counts come
  from one `descendants()` pass, debounced 250 ms — not because the walk is slow, but
  because `CharacterCount.words()` allocates the entire ~50 kB document as a string and
  regex-scans it, and because writing the results re-renders three panels.
- **Load, not editing, is the cost.** `setContent(JSON)` skips DOM parsing entirely and
  commits in a single transaction. The header reports the measured milliseconds.
- **Toolbar state is a snapshot.** `useEditor` has no transaction-level reactivity, so
  active marks are recomputed once per animation frame instead of via 15 `isActive()`
  probes per render.
- **Numbering costs zero transactions.** Badges resolve their label from the reactive
  store at render time. The document is touched only by `syncCitationLabels`, which
  batches every stale cached label into one transaction marked `addToHistory: false`,
  purely so exported HTML carries the new numbers.
- **Spellcheck is off by default** — a toggle under the page lets you measure it.

## Verification

`npm run typecheck` and `npm run build` both pass. The citation extension, generator and
store were additionally exercised headlessly (schema validity, word-count parity,
HTML round-trip, renumbering) — 22/22 checks, including 163/163 citations surviving a
full HTML export → re-import cycle.

## Known limitations

- The source store is a module-scoped singleton rather than `useState()`, deliberately:
  ProseMirror plugin callbacks and node views run outside Nuxt's context, where
  `useState()` throws. For per-user data, hydrate this singleton from `useState()` in a
  plugin. Documented in `useSources.ts`.
- Outline positions are up to 250 ms stale; clicking a stale entry refreshes instead of
  scrolling to the wrong place.
- No persistence — reloading resets the document and library.
