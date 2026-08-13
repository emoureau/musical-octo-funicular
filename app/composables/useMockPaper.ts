import type { JSONContent } from '@tiptap/vue-3'
import type { GeneratedPaper, Source } from '~/types'

/**
 * Deterministic generator for a ~8,000-word, 20-page academic paper with
 * inline citation nodes.
 *
 * ## Why it emits ProseMirror JSON rather than an HTML string
 *
 * `setContent(html)` has to run the DOM parser over ~8,000 words: it builds a
 * detached DOM tree, walks it against the schema's parse rules, and only then
 * produces a document. Handing TipTap a JSON doc skips that entirely —
 * `Node.fromJSON` is a direct structural map, roughly an order of magnitude
 * cheaper on a document this size, and it happens inside **one** transaction so
 * ProseMirror re-renders the editor view exactly once.
 */

/* ------------------------------------------------------ deterministic RNG */

/** mulberry32 — tiny, fast, and seedable so every run produces the same paper. */
function createRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)] as T
}

function range(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

/* ----------------------------------------------------------------- corpus */

const LANGUAGES = [
  'Amharic', 'Yoruba', 'Quechua', 'Tagalog', 'Swahili', 'Nepali',
  'Sinhala', 'Uyghur', 'Wolof', 'Telugu', 'Khmer', 'Basque',
] as const

const TASKS = [
  'named entity recognition', 'dependency parsing', 'machine translation',
  'extractive question answering', 'part-of-speech tagging',
  'cross-lingual retrieval', 'abstractive summarisation', 'intent classification',
] as const

const METRICS = ['F1', 'BLEU', 'chrF++', 'exact-match accuracy', 'macro-averaged recall'] as const

const COMPONENTS = [
  'the sparse attention block', 'the adapter bottleneck', 'the shared subword vocabulary',
  'the rotary position encoding', 'the low-rank projection', 'the gated feed-forward layer',
  'the distillation objective',
] as const

const QUALIFIERS = [
  'consistently', 'in the majority of settings', 'under a fixed compute budget',
  'across all three random seeds', 'even in the extreme low-resource regime',
  'after controlling for tokenizer fertility',
] as const

/**
 * Sentence templates. Slots are filled from the vocabularies above, which keeps
 * the prose varied enough to be a realistic scrolling/rendering workload without
 * shipping 8,000 words of literal text in the bundle.
 */
const SENTENCES = [
  'We evaluate {component} on {task} across {n} typologically diverse languages, including {lang} and {lang2}',
  'Earlier approaches to {task} assume a training corpus several orders of magnitude larger than what is available for {lang}',
  'Our results show a gain of {pct} {metric} over the strongest published baseline {qualifier}',
  'Replacing {component} with a dense equivalent degrades {metric} by {pct} while increasing peak memory by {pct2}',
  'The attention pattern learned during pre-training transfers to {lang} with no additional supervision',
  'We attribute this behaviour to the interaction between {component} and the morphological richness of {lang}',
  'To isolate this effect we ablate {component} and retrain from the same initialisation',
  'Table 3 reports {metric} for each configuration, averaged over five folds',
  'A qualitative inspection of the errors reveals systematic confusion between derivational and inflectional affixes in {lang}',
  'Following standard practice, we report the mean and standard deviation over three seeds',
  'The scaling behaviour we observe is broadly consistent with the compute-optimal regime described in the literature',
  'Crucially, this gain does not come at the cost of performance on high-resource languages',
  'We fine-tune for {n} epochs with a linearly decayed learning rate and a warm-up of five hundred steps',
  'Human evaluation on a sample of two hundred outputs confirms the automatic metrics {qualifier}',
  'This finding complicates the common assumption that additional pre-training data monotonically improves downstream {task}',
  'The proposed pipeline reduces annotation cost by {pct2} relative to the fully supervised setting',
  'We release the trained checkpoints and the preprocessing scripts to support reproduction',
  'Note that {metric} is only weakly correlated with downstream utility for {task} in this regime',
  'Our analysis suggests that {component} acts primarily as a regulariser rather than as additional capacity',
  'We observe the same trend when the evaluation set is restricted to sentences longer than forty tokens',
  'The gap between the two variants narrows as the number of in-language examples exceeds one thousand',
  'Prior work established that transfer is strongest between languages sharing a script and a syntactic head direction',
  'We therefore treat the multilingual encoder as a fixed feature extractor and train only {component}',
  'Throughput measured on a single accelerator improves by {pct2} without any change to the decoding algorithm',
  'These observations motivate the architectural changes described in the following section',
  'A controlled comparison under an equal parameter budget removes the confound introduced by vocabulary size',
  'The variance across seeds is small enough that the ordering of the systems is stable {qualifier}',
  'We additionally verify that the improvement holds when the tokenizer is retrained on in-language text',
] as const

function fillSentence(rng: () => number): string {
  const lang: string = pick(rng, LANGUAGES)
  let lang2: string = pick(rng, LANGUAGES)
  if (lang2 === lang) {
    lang2 = LANGUAGES[(LANGUAGES.indexOf(lang as typeof LANGUAGES[number]) + 1) % LANGUAGES.length] as string
  }

  return pick(rng, SENTENCES)
    .replace('{component}', pick(rng, COMPONENTS))
    .replace('{task}', pick(rng, TASKS))
    .replace('{metric}', pick(rng, METRICS))
    .replace('{qualifier}', pick(rng, QUALIFIERS))
    .replace('{lang2}', lang2)
    .replace(/\{lang\}/g, lang)
    .replace('{pct2}', `${range(rng, 4, 38)}%`)
    .replace('{pct}', `${range(rng, 1, 9)}.${range(rng, 0, 9)} points`)
    .replace('{n}', String(range(rng, 3, 24)))
}

/* --------------------------------------------------------------- sections */

interface SectionSpec {
  level: 2 | 3
  title: string
  /** Paragraphs to emit under this heading. */
  paragraphs: number
  /** Optional extra block to make the document structurally varied. */
  extra?: 'list' | 'quote'
}

const SECTIONS: readonly SectionSpec[] = [
  { level: 2, title: 'Abstract', paragraphs: 1 },
  { level: 2, title: '1. Introduction', paragraphs: 5, extra: 'list' },
  { level: 2, title: '2. Related Work', paragraphs: 2 },
  { level: 3, title: '2.1 Sparse and Long-Context Attention', paragraphs: 3 },
  { level: 3, title: '2.2 Parameter-Efficient Transfer', paragraphs: 3 },
  { level: 3, title: '2.3 Multilingual Pre-training', paragraphs: 3 },
  { level: 2, title: '3. Background and Notation', paragraphs: 4, extra: 'quote' },
  { level: 2, title: '4. Methodology', paragraphs: 2 },
  { level: 3, title: '4.1 Model Architecture', paragraphs: 4 },
  { level: 3, title: '4.2 Training Objective', paragraphs: 3 },
  { level: 3, title: '4.3 Data Pipeline and Filtering', paragraphs: 3, extra: 'list' },
  { level: 2, title: '5. Experimental Setup', paragraphs: 4 },
  { level: 2, title: '6. Results', paragraphs: 2 },
  { level: 3, title: '6.1 Main Results', paragraphs: 4 },
  { level: 3, title: '6.2 Ablation Studies', paragraphs: 4 },
  { level: 3, title: '6.3 Scaling Behaviour', paragraphs: 3 },
  { level: 2, title: '7. Analysis', paragraphs: 4, extra: 'quote' },
  { level: 2, title: '8. Discussion', paragraphs: 4 },
  { level: 2, title: '9. Limitations', paragraphs: 3, extra: 'list' },
  { level: 2, title: '10. Ethical Considerations', paragraphs: 3 },
  { level: 2, title: '11. Conclusion', paragraphs: 2 },
]

/* ------------------------------------------------------------- generation */

function text(value: string): JSONContent {
  return { type: 'text', text: value }
}

function citation(source: Source): JSONContent {
  return {
    type: 'citation',
    attrs: { sourceId: source.id, label: `[${source.index}]` },
  }
}

function countWords(value: string): number {
  return value.split(/\s+/).filter(Boolean).length
}

export function useMockPaper() {
  /**
   * Builds the paper. Citations are placed at the end of roughly one sentence in
   * four, drawn from the *live* source library so custom sources are cited too.
   */
  function generate(
    sources: readonly Source[],
    options: { seed?: number, targetWords?: number } = {},
  ): GeneratedPaper {
    const { seed = 20_250_812, targetWords = 8000 } = options
    const rng = createRng(seed)
    const pool = sources.length > 0 ? sources : []

    let words = 0
    let citations = 0

    /** Builds one paragraph's inline content, interleaving text and citation atoms. */
    function paragraph(sentenceCount: number): JSONContent {
      const inline: JSONContent[] = []
      let buffer = ''

      for (let i = 0; i < sentenceCount; i += 1) {
        const sentence = fillSentence(rng)
        words += countWords(sentence)
        buffer += buffer ? ` ${sentence}` : sentence

        // ~28% of sentences carry a citation, and 1 in 6 of those cites two
        // sources — the "[3][7]" pattern that stresses inline atom rendering.
        if (pool.length > 0 && rng() < 0.28) {
          inline.push(text(`${buffer} `))
          buffer = ''

          const cited = new Set<string>()
          const count = rng() < 0.17 ? 2 : 1
          for (let c = 0; c < count; c += 1) {
            const source = pick(rng, pool)
            if (cited.has(source.id)) continue
            cited.add(source.id)
            inline.push(citation(source))
            citations += 1
          }
        }
        buffer += '.'
      }

      if (buffer) inline.push(text(buffer))
      return { type: 'paragraph', content: inline }
    }

    function bulletList(items: number): JSONContent {
      return {
        type: 'bulletList',
        content: Array.from({ length: items }, () => {
          const sentence = fillSentence(rng)
          words += countWords(sentence)
          return {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [text(`${sentence}.`)] }],
          }
        }),
      }
    }

    function blockquote(): JSONContent {
      const sentence = fillSentence(rng)
      words += countWords(sentence)
      return {
        type: 'blockquote',
        content: [{ type: 'paragraph', content: [text(`${sentence}.`)] }],
      }
    }

    const content: JSONContent[] = [
      {
        type: 'heading',
        attrs: { level: 1 },
        content: [text('Efficient Transformer Architectures for Low-Resource Languages')],
      },
      {
        type: 'paragraph',
        content: [
          text('A. Researcher, B. Collaborator, C. Advisor — Institute for Computational Linguistics'),
        ],
      },
    ]

    for (const section of SECTIONS) {
      content.push({
        type: 'heading',
        attrs: { level: section.level },
        content: [text(section.title)],
      })

      for (let p = 0; p < section.paragraphs; p += 1) {
        content.push(paragraph(range(rng, 5, 8)))
      }

      if (section.extra === 'list') content.push(bulletList(range(rng, 3, 5)))
      if (section.extra === 'quote') content.push(blockquote())
    }

    // Top up the last section until the word target is met, so the document is
    // reliably ~20 pages regardless of how the random sentence lengths fell.
    let guard = 0
    while (words < targetWords && guard < 200) {
      content.push(paragraph(range(rng, 5, 8)))
      guard += 1
    }

    return {
      doc: { type: 'doc', content },
      words,
      citations,
      sections: SECTIONS.length,
    }
  }

  return { generate }
}
