<template>
  <div class="flex h-full flex-col">
    <p class="px-3 py-2 text-sm text-muted">
      {{ t('inbox.graphReadOnly') }}
    </p>
    <div
      v-if="failed"
      role="alert"
      class="p-4"
    >
      <p>{{ t('inbox.loadFailed') }}</p>
      <UButton
        :label="t('inbox.refresh')"
        @click="loadEdges"
      />
    </div>
    <p
      v-else-if="loading"
      class="p-4"
    >
      {{ t('common.loading') }}
    </p>
    <ProjectGraph
      v-else
      :inbox-tasks="graphTasks"
      :inbox-edges="edges"
      class="min-h-0 flex-1"
      data-testid="inbox-graph"
      @toggle="emit('toggle', $event)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GraphResponseAddEdge, Task } from 'taskview-api'
import ProjectGraph from '@/components/features/graph/ProjectGraph.vue'
import { goalHasPermission } from '@/composables/useGoalPermissions'
import { $tvApi } from '@/plugins/axios'
import { useGoalsStore } from '@/stores/goals.store'

const props = defineProps<{ tasks: Task[] }>()
const emit = defineEmits<{ toggle: [task: Task] }>()
const { t } = useI18n()
const goals = useGoalsStore()
const edges = ref<GraphResponseAddEdge[]>([])
const loading = ref(false)
const failed = ref(false)
let request = 0

const graphTasks = computed(() => props.tasks.filter((task) =>
  goalHasPermission(goals.anyGoalMap.get(task.goalId), 'GRAPH_CAN_VIEW')))
const projectIds = computed(() => [...new Set(graphTasks.value.map((task) => task.goalId))].sort((a, b) => a - b))

async function loadEdges() {
  const current = ++request
  loading.value = true
  failed.value = false
  try {
    const results: GraphResponseAddEdge[][] = []
    for (let index = 0; index < projectIds.value.length; index += 5) {
      const batch = await Promise.all(projectIds.value.slice(index, index + 5).map((id) => $tvApi.graph.fetchAllEdges(id)))
      if (batch.some((result) => !Array.isArray(result))) throw new Error('Invalid graph response')
      results.push(...batch)
    }
    if (current === request) edges.value = results.flat()
  } catch (error) {
    if (current !== request) return
    console.error('Unable to load inbox graph', error)
    failed.value = true
  } finally {
    if (current === request) loading.value = false
  }
}

watch(() => projectIds.value.join(','), loadEdges, { immediate: true })
onScopeDispose(() => { request++ })
</script>
