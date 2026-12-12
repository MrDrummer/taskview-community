<template>
  <div class="contents">
    <div
      v-for="column in columns"
      :key="column.key"
      :data-testid="`inbox-column-${column.key}`"
      class="h-full max-w-[340px] min-w-[272px] shadow-lg gap-2 flex flex-col w-[91.666667%] rounded-lg"
    >
      <h3 class="bg-elevated rounded-lg p-2 px-3 flex items-center text-base h-10 rounded-b-none">
        {{ column.label }}
      </h3>
      <draggable
        :list="column.tasks"
        :data-column-key="column.key"
        :disabled="disabled"
        item-key="id"
        group="inbox-tasks"
        :animation="150"
        class="flex min-h-20 flex-1 flex-col gap-2 overflow-y-auto p-2"
        @clone="emit('clone', $event)"
        @end="onEnd"
      >
        <template #item="{ element }">
          <div :data-task-id="element.id">
            <TaskItem
              :task="element"
              :ui="{ additionalInfo: 'flex-col items-stretch flex-nowrap' }"
              show-organization
              @toggle="emit('toggle', $event)"
            />
          </div>
        </template>
      </draggable>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import draggable from 'vuedraggable'
import type { KanbanColumnItem, Task } from 'taskview-api'
import TaskItem from '@/components/features/tasks/parts/TaskItem.vue'
import { goalHasPermission } from '@/composables/useGoalPermissions'
import { useGoalsStore } from '@/stores/goals.store'

type Column = { key: string; label: string; tasks: Task[] }
type DragEnd = { item: HTMLElement; from: HTMLElement; to: HTMLElement; newIndex?: number }

const props = defineProps<{ tasks: Task[]; statuses: KanbanColumnItem[]; disabled: boolean }>()
const emit = defineEmits<{
  toggle: [task: Task]
  move: [move: [taskId: number, from: string, to: string, beforeId: number | null, afterId: number | null]]
  clone: [event: { clone: HTMLElement }]
  dragEnd: []
}>()
const { t } = useI18n()
const goals = useGoalsStore()
const columns = ref<Column[]>([])

function rebuild() {
  const result: Column[] = [{ key: 'backlog', label: t('tasks.noStatus'), tasks: [] }]
  const names = new Set(props.statuses.map((status) => status.name))
  for (const name of names) result.push({ key: `status:${name}`, label: name, tasks: [] })
  const unavailable: Column = { key: 'unavailable', label: t('inbox.statusUnavailable'), tasks: [] }
  const byId = new Map(props.statuses.map((status) => [status.id, status]))
  const byKey = new Map(result.map((column) => [column.key, column]))
  for (const task of props.tasks) {
    if (!goalHasPermission(goals.anyGoalMap.get(task.goalId), 'KANBAN_CAN_VIEW')) {
      unavailable.tasks.push(task)
      continue
    }
    const status = task.statusId === null ? null : byId.get(task.statusId)
    const column = task.statusId === null ? result[0] : status ? byKey.get(`status:${status.name}`) : unavailable
    column?.tasks.push(task)
  }
  if (unavailable.tasks.length) result.push(unavailable)
  columns.value = result
}

watch([() => props.tasks, () => props.statuses], rebuild, { immediate: true, deep: true })

function onEnd(event: DragEnd) {
  emit('dragEnd')
  const taskId = Number(event.item.dataset.taskId)
  const from = event.from.dataset.columnKey
  const to = event.to.dataset.columnKey
  const target = columns.value.find((column) => column.key === to)
  const index = event.newIndex
  if (!taskId || !from || !to || !target || index === undefined) {
    rebuild()
    return
  }
  const beforeId = target.tasks[index + 1]?.id ?? null
  const afterId = target.tasks[index - 1]?.id ?? null
  rebuild()
  emit('move', [taskId, from, to, beforeId, afterId])
}
</script>
