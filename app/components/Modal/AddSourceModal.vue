<script setup lang="ts">
import type { Source, SourceDraft } from '~/types'

/**
 * "Add source" dialog.
 *
 * Supports two entry paths: a normal form, and a bulk paste box that accepts one
 * BibTeX-ish reference per line — enough to demonstrate importing a real
 * bibliography without pulling in a citation-parsing dependency.
 */
const open = defineModel<boolean>('open', { required: true })

const props = withDefaults(defineProps<{
  /** Pre-fills the title, e.g. from an unmatched citation search. */
  initialTitle?: string
}>(), {
  initialTitle: '',
})

const emit = defineEmits<{
  (e: 'created', sources: Source[]): void
}>()

const { addSource } = useSources()
const toast = useToast()

const mode = ref<'single' | 'bulk'>('single')
const bulk = ref('')

const currentYear = new Date().getFullYear()

function emptyDraft(): SourceDraft {
  return { title: '', authors: '', year: currentYear, journal: '', doi: '' }
}

const draft = ref<SourceDraft>(emptyDraft())

watch(open, (isOpen) => {
  if (!isOpen) return
  draft.value = { ...emptyDraft(), title: props.initialTitle }
  bulk.value = ''
  mode.value = 'single'
})

const errors = computed(() => ({
  title: draft.value.title.trim() ? undefined : 'A title is required',
  authors: draft.value.authors.trim() ? undefined : 'At least one author is required',
  year: draft.value.year >= 1500 && draft.value.year <= currentYear + 2
    ? undefined
    : `Enter a year between 1500 and ${currentYear + 2}`,
}))

const isValid = computed(() => Object.values(errors.value).every(error => !error))
const showErrors = ref(false)

/**
 * Parses lines shaped like:
 *   `Authors (Year). Title. Journal. doi:10.xxxx/yyy`
 * Anything unparseable is kept as a title-only entry rather than dropped.
 */
function parseBulk(input: string): SourceDraft[] {
  return input
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map((line) => {
      const yearMatch = line.match(/\((\d{4})\)/)
      const doiMatch = line.match(/(10\.\d{4,9}\/[^\s,;]+)/i)
      const [head, ...rest] = line.split(/\(\d{4}\)\.?\s*/)
      const tail = rest.join(' ')
      const [title, journal] = tail.split(/\.\s+/)

      return {
        authors: (head ?? '').replace(/[.,\s]+$/, '').trim() || 'Unknown author',
        year: yearMatch ? Number(yearMatch[1]) : currentYear,
        title: (title ?? line).replace(/\.$/, '').trim(),
        journal: journal?.replace(/\s*doi:.*$/i, '').replace(/\.$/, '').trim() || undefined,
        doi: doiMatch?.[1],
      }
    })
}

function submit(): void {
  if (mode.value === 'bulk') {
    const drafts = parseBulk(bulk.value)
    if (!drafts.length) {
      toast.add({ title: 'Nothing to import', color: 'warning', icon: 'i-lucide-circle-alert' })
      return
    }

    const created = drafts.map(addSource)
    emit('created', created)
    toast.add({
      title: `Imported ${created.length} source${created.length === 1 ? '' : 's'}`,
      description: `Numbered [${created[0]?.index}]–[${created[created.length - 1]?.index}].`,
      icon: 'i-lucide-library-big',
      color: 'success',
    })
    open.value = false
    return
  }

  showErrors.value = true
  if (!isValid.value) return

  const created = addSource({
    ...draft.value,
    title: draft.value.title.trim(),
    authors: draft.value.authors.trim(),
    journal: draft.value.journal?.trim() || undefined,
    doi: draft.value.doi?.trim() || undefined,
  })

  emit('created', [created])
  toast.add({
    title: `Added as [${created.index}]`,
    description: created.title,
    icon: 'i-lucide-check',
    color: 'success',
  })

  showErrors.value = false
  open.value = false
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="Add a source"
    description="New entries are appended to the bibliography and numbered automatically."
  >
    <template #body>
      <div class="space-y-4">
        <div class="flex gap-1">
          <UButton
            size="xs"
            :color="mode === 'single' ? 'primary' : 'neutral'"
            :variant="mode === 'single' ? 'soft' : 'ghost'"
            label="Single entry"
            icon="i-lucide-file-plus"
            @click="mode = 'single'"
          />
          <UButton
            size="xs"
            :color="mode === 'bulk' ? 'primary' : 'neutral'"
            :variant="mode === 'bulk' ? 'soft' : 'ghost'"
            label="Paste a bibliography"
            icon="i-lucide-clipboard-list"
            @click="mode = 'bulk'"
          />
        </div>

        <form v-if="mode === 'single'" class="space-y-3" @submit.prevent="submit">
          <UFormField
            label="Title"
            required
            :error="showErrors ? errors.title : undefined"
          >
            <UInput
              v-model="draft.title"
              placeholder="Attention Is All You Need"
              class="w-full"
              autofocus
            />
          </UFormField>

          <UFormField
            label="Authors"
            required
            hint="Comma separated"
            :error="showErrors ? errors.authors : undefined"
          >
            <UInput
              v-model="draft.authors"
              placeholder="Vaswani, A., Shazeer, N., Parmar, N."
              class="w-full"
            />
          </UFormField>

          <div class="grid grid-cols-2 gap-3">
            <UFormField
              label="Year"
              required
              :error="showErrors ? errors.year : undefined"
            >
              <UInput v-model.number="draft.year" type="number" class="w-full" />
            </UFormField>

            <UFormField label="Journal or venue">
              <UInput v-model="draft.journal" placeholder="NeurIPS" class="w-full" />
            </UFormField>
          </div>

          <UFormField label="DOI">
            <UInput v-model="draft.doi" placeholder="10.48550/arXiv.1706.03762" class="w-full" />
          </UFormField>
        </form>

        <div v-else class="space-y-2">
          <UTextarea
            v-model="bulk"
            :rows="8"
            class="w-full font-mono text-xs"
            placeholder="Devlin, J., Chang, M.-W. (2019). BERT: Pre-training of Deep Bidirectional Transformers. NAACL. doi:10.18653/v1/N19-1423"
          />
          <p class="text-xs text-muted">
            One reference per line, roughly
            <code class="text-xs">Authors (Year). Title. Venue. doi:…</code> — unrecognised lines
            are imported as title-only entries.
          </p>
        </div>
      </div>
    </template>

    <template #footer="{ close }">
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" label="Cancel" @click="close" />
        <UButton
          color="primary"
          icon="i-lucide-plus"
          :label="mode === 'bulk' ? 'Import all' : 'Add source'"
          @click="submit"
        />
      </div>
    </template>
  </UModal>
</template>
