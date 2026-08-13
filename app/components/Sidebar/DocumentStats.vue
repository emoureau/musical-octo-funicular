<script setup lang="ts">
/**
 * Live document metrics.
 *
 * Reads the snapshot produced by the editor's debounced walk — it never touches
 * the ProseMirror document itself, so it re-renders at most four times a second
 * no matter how fast the user types.
 */
const { stats, lastGenerateMs } = useDocumentState()
const { total, citedCount, uncitedCount } = useSources()

const formatter = new Intl.NumberFormat('en-US')

const tiles = computed(() => [
  { label: 'Words', value: formatter.format(stats.value.words), icon: 'i-lucide-type' },
  { label: 'Characters', value: formatter.format(stats.value.characters), icon: 'i-lucide-baseline' },
  { label: 'Pages', value: `~${stats.value.pages}`, icon: 'i-lucide-file-text' },
  { label: 'Read time', value: `${stats.value.readingMinutes} min`, icon: 'i-lucide-clock' },
])
</script>

<template>
  <div class="border-b border-default px-4 py-3">
    <h2 class="mb-2.5 text-sm font-semibold text-highlighted">
      Document
    </h2>

    <div class="grid grid-cols-2 gap-2">
      <div
        v-for="tile in tiles"
        :key="tile.label"
        class="rounded-lg border border-default bg-elevated/50 px-2.5 py-2"
      >
        <div class="flex items-center gap-1.5 text-dimmed">
          <UIcon :name="tile.icon" class="size-3" />
          <span class="text-[10px] font-medium uppercase tracking-wide">{{ tile.label }}</span>
        </div>
        <p class="mt-0.5 font-mono text-base font-semibold tabular-nums text-highlighted">
          {{ tile.value }}
        </p>
      </div>
    </div>

    <dl class="mt-3 space-y-1.5 text-xs">
      <div class="flex items-center justify-between">
        <dt class="text-muted">
          Citations placed
        </dt>
        <dd class="font-mono font-medium text-highlighted">
          {{ stats.citations }}
        </dd>
      </div>
      <div class="flex items-center justify-between">
        <dt class="text-muted">
          Sources referenced
        </dt>
        <dd class="font-mono font-medium text-highlighted">
          {{ stats.uniqueSources }} / {{ total }}
        </dd>
      </div>
      <div v-if="uncitedCount" class="flex items-center justify-between">
        <dt class="text-muted">
          Uncited in library
        </dt>
        <dd class="font-mono font-medium text-warning">
          {{ uncitedCount }}
        </dd>
      </div>
      <div v-if="lastGenerateMs !== null" class="flex items-center justify-between">
        <dt class="text-muted">
          Last load
          <UTooltip text="Time for setContent() to commit the whole 20-page document">
            <UIcon name="i-lucide-info" class="size-3 align-text-top" />
          </UTooltip>
        </dt>
        <dd class="font-mono font-medium text-success">
          {{ lastGenerateMs }} ms
        </dd>
      </div>
    </dl>

    <UProgress
      v-if="citedCount"
      :model-value="Math.round((citedCount / Math.max(total, 1)) * 100)"
      size="sm"
      class="mt-3"
      color="primary"
    />
  </div>
</template>
