import type { Source, SourceDraft } from '~/types'

/**
 * Global source library / citation manager.
 *
 * ## Why module-scoped state instead of `useState()`
 *
 * The store is read from three places, and only one of them is a Vue `setup()`
 * with a live Nuxt context:
 *
 *  1. Vue components (fine either way);
 *  2. TipTap **node views**, which Vue mounts through a renderer that does not
 *     always carry the Nuxt app context;
 *  3. **ProseMirror plugin callbacks** — the suggestion `items()` handler runs
 *     from a raw DOM event, entirely outside Nuxt.
 *
 * `useState()` calls `useNuxtApp()` under the hood and throws with
 * "nuxt instance unavailable" in cases 2 and 3. A module-scoped singleton is
 * reachable from all of them.
 *
 * The trade-off is that on the server this state is shared between requests. It
 * is safe here because the library is static seed data and every mutation is
 * client-side. For per-user data in a real app, keep this singleton as the
 * client-side cache and hydrate it once from `useState()` in a Nuxt plugin.
 */

let idCounter = 0

function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `src_${crypto.randomUUID().slice(0, 8)}`
  }
  idCounter += 1
  return `src_${idCounter}`
}

/** Ten real papers so the PoC reads like an actual bibliography. */
const SEED_SOURCES: readonly Omit<Source, 'index'>[] = [
  {
    id: 'src_vaswani17',
    title: 'Attention Is All You Need',
    authors: 'Vaswani, A., Shazeer, N., Parmar, N., et al.',
    year: 2017,
    journal: 'Advances in Neural Information Processing Systems (NeurIPS)',
    doi: '10.48550/arXiv.1706.03762',
  },
  {
    id: 'src_devlin19',
    title: 'BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding',
    authors: 'Devlin, J., Chang, M.-W., Lee, K., Toutanova, K.',
    year: 2019,
    journal: 'Proceedings of NAACL-HLT',
    doi: '10.18653/v1/N19-1423',
  },
  {
    id: 'src_brown20',
    title: 'Language Models are Few-Shot Learners',
    authors: 'Brown, T. B., Mann, B., Ryder, N., et al.',
    year: 2020,
    journal: 'Advances in Neural Information Processing Systems (NeurIPS)',
    doi: '10.48550/arXiv.2005.14165',
  },
  {
    id: 'src_raffel20',
    title: 'Exploring the Limits of Transfer Learning with a Unified Text-to-Text Transformer',
    authors: 'Raffel, C., Shazeer, N., Roberts, A., et al.',
    year: 2020,
    journal: 'Journal of Machine Learning Research',
    doi: '10.48550/arXiv.1910.10683',
  },
  {
    id: 'src_conneau20',
    title: 'Unsupervised Cross-lingual Representation Learning at Scale',
    authors: 'Conneau, A., Khandelwal, K., Goyal, N., et al.',
    year: 2020,
    journal: 'Proceedings of ACL',
    doi: '10.18653/v1/2020.acl-main.747',
  },
  {
    id: 'src_beltagy20',
    title: 'Longformer: The Long-Document Transformer',
    authors: 'Beltagy, I., Peters, M. E., Cohan, A.',
    year: 2020,
    journal: 'arXiv preprint',
    doi: '10.48550/arXiv.2004.05150',
  },
  {
    id: 'src_hu22',
    title: 'LoRA: Low-Rank Adaptation of Large Language Models',
    authors: 'Hu, E. J., Shen, Y., Wallis, P., et al.',
    year: 2022,
    journal: 'International Conference on Learning Representations (ICLR)',
    doi: '10.48550/arXiv.2106.09685',
  },
  {
    id: 'src_dao22',
    title: 'FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness',
    authors: 'Dao, T., Fu, D. Y., Ermon, S., Rudra, A., Ré, C.',
    year: 2022,
    journal: 'Advances in Neural Information Processing Systems (NeurIPS)',
    doi: '10.48550/arXiv.2205.14135',
  },
  {
    id: 'src_hoffmann22',
    title: 'Training Compute-Optimal Large Language Models',
    authors: 'Hoffmann, J., Borgeaud, S., Mensch, A., et al.',
    year: 2022,
    journal: 'Advances in Neural Information Processing Systems (NeurIPS)',
    doi: '10.48550/arXiv.2203.15556',
  },
  {
    id: 'src_touvron23',
    title: 'LLaMA: Open and Efficient Foundation Language Models',
    authors: 'Touvron, H., Lavril, T., Izacard, G., et al.',
    year: 2023,
    journal: 'arXiv preprint',
    doi: '10.48550/arXiv.2302.13971',
  },
]

function seed(): Source[] {
  return SEED_SOURCES.map((source, i) => ({ ...source, index: i + 1 }))
}

/* ------------------------------------------------------------------ state */

const sources = ref<Source[]>(seed())

/** `sourceId -> number of citation nodes in the document`. Written by the editor. */
const usage = ref<Record<string, number>>({})

/** `sourceId -> ProseMirror position of its first citation`. Written by the editor. */
const firstAppearance = ref<Record<string, number>>({})

/** Bumped whenever indices change, so the editor knows to re-sync cached labels. */
const indexRevision = ref(0)

/** Re-number every source 1..n after any structural mutation. */
function reindex(): void {
  sources.value.forEach((source, i) => {
    source.index = i + 1
  })
  indexRevision.value += 1
}

export function useSources() {
  const byId = computed(() => new Map(sources.value.map(source => [source.id, source])))

  const total = computed(() => sources.value.length)

  const citedCount = computed(
    () => sources.value.filter(source => (usage.value[source.id] ?? 0) > 0).length,
  )

  const uncitedCount = computed(() => total.value - citedCount.value)

  function getSource(id: string | null | undefined): Source | undefined {
    return id ? byId.value.get(id) : undefined
  }

  /**
   * The label a citation node should display. Returns `[?]` for a source that
   * has been removed from the library — the node stays in the document and
   * degrades visibly rather than corrupting the doc.
   */
  function labelFor(id: string | null | undefined): string {
    const source = getSource(id)
    return source ? `[${source.index}]` : '[?]'
  }

  function usageFor(id: string): number {
    return usage.value[id] ?? 0
  }

  function addSource(draft: SourceDraft): Source {
    const source: Source = { ...draft, id: createId(), index: sources.value.length + 1 }
    sources.value.push(source)
    reindex()
    return source
  }

  /** Removes a source and returns it plus its position, so the caller can offer undo. */
  function removeSource(id: string): { source: Source, position: number } | null {
    const position = sources.value.findIndex(source => source.id === id)
    if (position === -1) return null

    const [source] = sources.value.splice(position, 1)
    reindex()
    return { source: source as Source, position }
  }

  /** Re-inserts a previously removed source at its original position. */
  function restoreSource(source: Source, position: number): void {
    sources.value.splice(Math.min(position, sources.value.length), 0, { ...source })
    reindex()
  }

  function updateSource(id: string, patch: Partial<SourceDraft>): void {
    const source = getSource(id)
    if (source) Object.assign(source, patch)
  }

  /** Moves a source up (`-1`) or down (`+1`) in the bibliography. */
  function moveSource(id: string, delta: -1 | 1): void {
    const from = sources.value.findIndex(source => source.id === id)
    const to = from + delta
    if (from === -1 || to < 0 || to >= sources.value.length) return

    const [moved] = sources.value.splice(from, 1)
    sources.value.splice(to, 0, moved as Source)
    reindex()
  }

  /**
   * Renumbers the bibliography in order of first appearance in the document —
   * the numbering convention most journals require. Uncited sources keep their
   * relative order and are pushed to the end.
   */
  function reorderByAppearance(): number {
    const positions = firstAppearance.value
    const cited = sources.value
      .filter(source => positions[source.id] !== undefined)
      .sort((a, b) => (positions[a.id] as number) - (positions[b.id] as number))
    const uncited = sources.value.filter(source => positions[source.id] === undefined)

    sources.value = [...cited, ...uncited]
    reindex()
    return cited.length
  }

  /** Fuzzy-ish search used by both the suggestion dropdown and the library filter. */
  function searchSources(query: string, limit = 8): Source[] {
    const q = query.trim().toLowerCase()
    if (!q) return sources.value.slice(0, limit)

    return sources.value
      .filter((source) => {
        const haystack
          = `${source.index} ${source.title} ${source.authors} ${source.year} ${source.journal ?? ''}`.toLowerCase()
        return q.split(/\s+/).every(term => haystack.includes(term))
      })
      .slice(0, limit)
  }

  /** Called by the editor after each (debounced) document scan. */
  function setUsage(counts: Record<string, number>, positions: Record<string, number>): void {
    usage.value = counts
    firstAppearance.value = positions
  }

  function resetSources(): void {
    sources.value = seed()
    reindex()
  }

  return {
    // Exposed as computeds: consumers can read and iterate, but cannot swap the
    // underlying ref out from under the store. (`readonly()` would work too but
    // its `DeepReadonly<Source[]>` return type is awkward at every call site.)
    sources: computed(() => sources.value),
    usage: computed(() => usage.value),
    indexRevision: computed(() => indexRevision.value),
    total,
    citedCount,
    uncitedCount,
    getSource,
    labelFor,
    usageFor,
    addSource,
    removeSource,
    restoreSource,
    updateSource,
    moveSource,
    reorderByAppearance,
    searchSources,
    setUsage,
    resetSources,
  }
}
