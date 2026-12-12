<template>
  <UDashboardPanel id="inbox">
    <template #header>
      <UDashboardNavbar :title="t('projects.inbox')">
        <template #leading>
          <TvCollapseSidebarDesktop />
        </template>
        <template #right>
          <UButton
            v-if="view !== 'dashboard'"
            icon="i-lucide-refresh-cw"
            color="neutral"
            variant="ghost"
            :loading="loading"
            :aria-label="t('inbox.refresh')"
            @click="load"
          />
          <UButton
            icon="i-lucide-plus"
            :label="t('msg.addTask')"
            @click="addOpen = true"
          />
          <UFieldGroup>
            <UButton
              icon="i-lucide-list"
              data-testid="inbox-view-list"
              :aria-label="t('inbox.list')"
              :color="view === 'tasks' ? 'primary' : 'neutral'"
              :to="{ name: 'inbox', params: { inboxView: 'tasks' } }"
            />
            <UButton
              icon="i-lucide-layout-dashboard"
              data-testid="inbox-view-dashboard"
              :aria-label="t('contextMenu.dashboard')"
              :color="view === 'dashboard' ? 'primary' : 'neutral'"
              :to="{ name: 'inbox', params: { inboxView: 'dashboard' } }"
            />
            <UButton
              icon="i-lucide-kanban"
              data-testid="inbox-view-kanban"
              :aria-label="t('kanban.title')"
              :color="view === 'kanban' ? 'primary' : 'neutral'"
              :to="{ name: 'inbox', params: { inboxView: 'kanban' } }"
            />
            <UButton
              icon="i-lucide-calendar"
              data-testid="inbox-view-calendar"
              :aria-label="t('calendar.title')"
              :color="view === 'calendar' ? 'primary' : 'neutral'"
              :to="{ name: 'inbox', params: { inboxView: 'calendar' } }"
            />
            <UButton
              icon="i-lucide-git-graph"
              data-testid="inbox-view-graph"
              :aria-label="t('graph.title')"
              :color="view === 'graph' ? 'primary' : 'neutral'"
              :to="{ name: 'inbox', params: { inboxView: 'graph' } }"
            />
          </UFieldGroup>
        </template>
      </UDashboardNavbar>
      <div
        v-if="view !== 'dashboard'"
        class="flex flex-wrap items-center gap-3 border-b border-default p-3"
      >
        <UInput
          v-model="search"
          icon="i-lucide-search"
          :placeholder="t('tasks.searchPlaceholder')"
        />
        <UCheckbox
          v-model="assignedToMe"
          :label="t('inbox.assignedToMe')"
        />
        <UCheckbox
          v-model="showCompleted"
          :label="t('tasks.showCompleted')"
        />
        <USelect
          v-model="projectFilter"
          :items="projectOptions"
          value-key="value"
          :aria-label="t('projects.project')"
        />
        <USelect
          v-model="priorityFilter"
          :items="priorityOptions"
          value-key="value"
          :aria-label="t('tasks.priority')"
        />
        <USelect
          v-model="statusFilter"
          :items="statusOptions"
          value-key="value"
          :aria-label="t('tasks.status')"
        />
        <USelect
          v-model="sort"
          :items="sortOptions"
          value-key="value"
          :aria-label="t('tasks.sortBy')"
        />
      </div>
    </template>

    <template #body>
      <div
        v-if="error"
        class="p-4"
        role="alert"
      >
        <p>{{ t('inbox.loadFailed') }}</p>
        <UButton
          :label="t('inbox.refresh')"
          @click="load"
        />
      </div>
      <div
        v-else-if="loading"
        class="p-4"
      >
        {{ t('common.loading') }}
      </div>
      <template v-else>
        <div
          v-if="view === 'tasks'"
          class="h-full overflow-y-auto"
        >
          <p
            v-if="!shownTasks.length"
            class="p-4 text-muted"
          >
            {{ t('tasks.noTasks') }}
          </p>
          <draggable
            :list="listTasks"
            :disabled="sort !== 'manual' || saving"
            item-key="id"
            handle=".inbox-drag-handle"
            class="flex flex-col gap-2"
            data-testid="inbox-task-list"
            @end="onListEnd"
          >
            <template #item="{ element, index }">
              <div
                class="flex items-start gap-2"
                :data-task-id="element.id"
              >
                <UButton
                  class="inbox-drag-handle mt-2"
                  icon="i-lucide-grip-vertical"
                  color="neutral"
                  variant="ghost"
                  :disabled="sort !== 'manual' || saving"
                  :aria-label="t('inbox.reorder')"
                />
                <TaskItem
                  class="min-w-0 flex-1"
                  :task="element"
                  show-organization
                  @toggle="toggleTask"
                />
                <div class="flex flex-col">
                  <UButton
                    icon="i-lucide-chevron-up"
                    color="neutral"
                    variant="ghost"
                    :disabled="sort !== 'manual' || saving || index === 0"
                    :aria-label="t('inbox.moveUp')"
                    :data-testid="`inbox-move-up-${element.id}`"
                    @click="moveVisible(element.id, index - 1)"
                  />
                  <UButton
                    icon="i-lucide-chevron-down"
                    color="neutral"
                    variant="ghost"
                    :disabled="sort !== 'manual' || saving || index === listTasks.length - 1"
                    :aria-label="t('inbox.moveDown')"
                    :data-testid="`inbox-move-down-${element.id}`"
                    @click="moveVisible(element.id, index + 1)"
                  />
                </div>
              </div>
            </template>
          </draggable>
        </div>
        <KanbanBoard
          v-else-if="view === 'kanban'"
          :inbox="{ tasks: shownTasks, statuses, disabled: saving || sort !== 'manual' }"
          @toggle="toggleTask"
          @move="onBoardMove"
        />
        <TaskCalendar
          v-else-if="view === 'calendar'"
          :tasks="shownTasks"
          :loading="loading"
          :can-create="false"
          :can-edit-task="canEditDates"
          :hide-weekends="false"
          :collapse-empty-weekends="false"
          :save-dates="saveTask"
          :can-complete-task="canComplete"
          :save-complete="saveComplete"
          :task-project="taskProject"
        />
        <MainDashboard
          v-else-if="view === 'dashboard'"
          all-organizations
        />
        <InboxGraph
          v-else
          :tasks="shownTasks"
          @toggle="toggleTask"
        />
      </template>
    </template>
  </UDashboardPanel>

  <MainScreenAddTaskDialog
    v-model="addOpen"
    all-organizations
    @added="load"
  />
  <TvTaskDetailOverlay />
  <UModal v-model:open="confirmOpen">
    <template #content>
      <UCard>
        <template #header>
          {{ t('inbox.createStatusTitle') }}
        </template>
        <p>{{ t('inbox.createStatusConfirm', { status: pendingMove?.name, project: pendingMove?.project }) }}</p>
        <template #footer>
          <div class="flex justify-end gap-2">
            <UButton
              color="neutral"
              variant="soft"
              :label="t('common.cancel')"
              @click="confirmOpen = false"
            />
            <UButton
              :label="t('inbox.confirm')"
              :loading="saving"
              @click="confirmMove"
            />
          </div>
        </template>
      </UCard>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import draggable from 'vuedraggable'
import type { Task, TaskArgUpdate } from 'taskview-api'
import type { TaskCompleteArgs } from '@/components/features/calendar/TaskCalendar.types'
import TvCollapseSidebarDesktop from '@/components/features/base/TvCollapseSidebarDesktop.vue'
import TaskCalendar from '@/components/features/calendar/TaskCalendar.vue'
import InboxGraph from '@/components/features/inbox/InboxGraph.vue'
import KanbanBoard from '@/components/features/kanban/KanbanBoard.vue'
import MainDashboard from '@/components/features/main/screen-main/dashboard/MainDashboard.vue'
import MainScreenAddTaskDialog from '@/components/features/main/screen-main/parts/MainScreenAddTaskDialog.vue'
import TaskItem from '@/components/features/tasks/parts/TaskItem.vue'
import TvTaskDetailOverlay from '@/components/features/tasks/TvTaskDetailOverlay.vue'
import { goalHasPermission } from '@/composables/useGoalPermissions'
import { useGlobalInbox } from '@/composables/useGlobalInbox'
import { useTaskDetailPanel } from '@/composables/useTaskDetailPanel'
import { projectColor } from '@/helpers/color'
import { $tvApi } from '@/plugins/axios'
import { useGoalsStore } from '@/stores/goals.store'
import { useOrganizationStore } from '@/stores/organization.store'

type Move = { taskId: number; name: string; project: string; beforeId: number | null; afterId: number | null }
type ListDragEnd = { item: HTMLElement; newIndex?: number }

const { t } = useI18n()
const route = useRoute()
const toast = useToast()
const goals = useGoalsStore()
const organizations = useOrganizationStore()
const { tasks, statuses, myAssigneeIds, orderedTasks, loading, saving, error, load, moveInPersonalOrder, updateTask } = useGlobalInbox()
const { isOpen } = useTaskDetailPanel()
const view = computed(() => String(route.params.inboxView || 'tasks'))
const sort = ref<'manual' | 'date' | 'priority'>('manual')
const search = ref('')
const assignedToMe = ref(false)
const showCompleted = ref(true)
const projectFilter = ref('all')
const priorityFilter = ref('all')
const statusFilter = ref('all')
const addOpen = ref(false)
const confirmOpen = ref(false)
const pendingMove = ref<Move | null>(null)
const listTasks = ref<Task[]>([])

const sortOptions = computed(() => [
  { label: t('inbox.customOrder'), value: 'manual' },
  { label: t('tasks.sortByDate'), value: 'date' },
  { label: t('tasks.sortByPriority'), value: 'priority' },
])

const projectOptions = computed(() => [
  { label: t('calendar.main.allProjects'), value: 'all' },
  ...[...goals.anyGoalMap.values()]
    .filter((goal) => goalHasPermission(goal, 'COMPONENT_CAN_WATCH_CONTENT'))
    .map((goal) => {
      const org = organizations.organizations.find((item) => item.id === goal.organizationId)
      return { label: org ? `${org.name} · ${goal.name}` : goal.name, value: String(goal.id) }
    }),
])

const priorityOptions = computed(() => [
  { label: t('inbox.allPriorities'), value: 'all' },
  { label: t('priority.high'), value: '3' },
  { label: t('priority.medium'), value: '2' },
  { label: t('priority.low'), value: '1' },
])

const statusOptions = computed(() => [
  { label: t('filters.allStatuses'), value: 'all' },
  { label: t('tasks.noStatus'), value: 'none' },
  ...[...new Set(statuses.value.map((status) => status.name))].map((name) => ({ label: name, value: `status:${name}` })),
])

const shownTasks = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  const statusNames = new Map(statuses.value.map((status) => [status.id, status.name]))
  const filtered = orderedTasks.value.filter((task) =>
    (!query || task.description?.toLocaleLowerCase().includes(query))
    && (showCompleted.value || !task.complete)
    && (projectFilter.value === 'all' || String(task.goalId) === projectFilter.value)
    && (priorityFilter.value === 'all' || String(task.priorityId) === priorityFilter.value)
    && (statusFilter.value === 'all'
      || (goalHasPermission(goals.anyGoalMap.get(task.goalId), 'KANBAN_CAN_VIEW')
        && (statusFilter.value === 'none' ? task.statusId === null : `status:${statusNames.get(task.statusId ?? 0)}` === statusFilter.value)))
    && (!assignedToMe.value || task.assignedUsers.some((id) => myAssigneeIds.value.has(id))))
  if (sort.value === 'date') return filtered.sort((a, b) => b.id - a.id)
  if (sort.value === 'priority') return filtered.sort((a, b) => (b.priorityId ?? 0) - (a.priorityId ?? 0))
  return filtered
})

watch(shownTasks, (shown) => { listTasks.value = [...shown] }, { immediate: true })
watch(isOpen, (open, wasOpen) => { if (!open && wasOpen) void load() })
void load()

function showFailure() {
  toast.add({ title: t('inbox.saveFailed'), color: 'error' })
}

async function saveTask(patch: TaskArgUpdate): Promise<boolean> {
  try {
    if (await updateTask(patch)) return true
  } catch (error) {
    console.error('Unable to update inbox task', error)
  }
  showFailure()
  return false
}

async function toggleTask(task: Task) {
  const complete = !task.complete
  if (!(await saveTask({ id: task.id, complete })) || (complete && task.recurrenceRuleId)) await load()
}

async function saveComplete({ task, complete }: TaskCompleteArgs) {
  const saved = await saveTask({ id: task.id, complete })
  if (saved && complete && task.recurrenceRuleId) await load()
  return saved
}

function canEditDates(task: Task) {
  return goalHasPermission(goals.anyGoalMap.get(task.goalId), 'TASK_CAN_EDIT_DEADLINE')
}

function canComplete(task: Task) {
  return goalHasPermission(goals.anyGoalMap.get(task.goalId), 'TASK_CAN_EDIT_STATUS')
}

function taskProject(task: Task) {
  const goal = goals.anyGoalMap.get(task.goalId)
  if (!goal) return null
  const org = organizations.organizations.find((item) => item.id === goal.organizationId)
  return { name: org ? `${org.name} · ${goal.name}` : goal.name, color: projectColor(goal) }
}

async function saveOrder(taskId: number, beforeId: number | null, afterId: number | null) {
  try {
    await moveInPersonalOrder(taskId, beforeId, afterId)
  } catch (error) {
    console.error('Unable to save inbox order', error)
    showFailure()
    await load()
  }
}

async function onListEnd(event: ListDragEnd) {
  const taskId = Number(event.item.dataset.taskId)
  const index = event.newIndex
  if (!taskId || index === undefined) return
  await saveOrder(taskId, listTasks.value[index + 1]?.id ?? null, listTasks.value[index - 1]?.id ?? null)
}

async function moveVisible(taskId: number, index: number) {
  const task = listTasks.value.find((item) => item.id === taskId)
  if (!task || index < 0 || index >= listTasks.value.length) return
  const reordered = listTasks.value.filter((task) => task.id !== taskId)
  reordered.splice(index, 0, task)
  await saveOrder(taskId, reordered[index + 1]?.id ?? null, reordered[index - 1]?.id ?? null)
}

async function onBoardMove(taskId: number, from: string, to: string, beforeId: number | null, afterId: number | null) {
  const task = tasks.value.find((item) => item.id === taskId)
  if (!task) return
  if (from === to) return saveOrder(taskId, beforeId, afterId)
  const goal = goals.anyGoalMap.get(task.goalId)
  if (!goal || to === 'unavailable' || !goalHasPermission(goal, 'KANBAN_CAN_MANAGE') || !goalHasPermission(goal, 'KANBAN_CAN_VIEW')) {
    toast.add({ title: t('inbox.moveNotAllowed'), color: 'error' })
    return
  }
  const name = to.startsWith('status:') ? to.slice('status:'.length) : null
  const status = name === null ? null : statuses.value.find((item) => item.goalId === task.goalId && item.name === name)
  if (name !== null && !status) {
    pendingMove.value = { taskId, name, project: goal.name, beforeId, afterId }
    confirmOpen.value = true
    return
  }
  await moveStatus(task, status?.id ?? null, beforeId, afterId)
}

async function moveStatus(task: Task, statusId: number | null, beforeId: number | null, afterId: number | null) {
  try {
    const result = await $tvApi.kanban.updateTasksOrderAndColumn({
      goalId: task.goalId, taskId: task.id, columnId: statusId, prevTaskId: null, nextTaskId: null,
    })
    if (!result) throw new Error('Task move failed')
    task.statusId = statusId
    await saveOrder(task.id, beforeId, afterId)
  } catch (error) {
    console.error('Unable to move inbox task', error)
    showFailure()
    await load()
  }
}

async function confirmMove() {
  const move = pendingMove.value
  const task = tasks.value.find((item) => item.id === move?.taskId)
  if (!move || !task) return
  saving.value = true
  try {
    const existing = await $tvApi.kanban.fetchAllColumns(task.goalId)
    const status = existing.find((item) => item.name === move.name)
      ?? await $tvApi.kanban.addColumn({ goalId: task.goalId, name: move.name })
    if (!status) throw new Error('Status creation failed')
    if (!statuses.value.some((item) => item.id === status.id)) statuses.value.push(status)
    confirmOpen.value = false
    await moveStatus(task, status.id, move.beforeId, move.afterId)
  } catch (error) {
    console.error('Unable to create inbox status', error)
    showFailure()
  } finally {
    saving.value = false
  }
}
</script>
