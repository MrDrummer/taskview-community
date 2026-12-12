import { computed, ref } from 'vue'
import { ALL_TASKS_LIST_ID, type CollaborationResponseFetchAllUsers, type GoalItem, type KanbanColumnItem, type Task, type TaskArgUpdate } from 'taskview-api'
import { $tvApi } from '@/plugins/axios'
import { useGoalsStore } from '@/stores/goals.store'
import { useUiPreferencesStore } from '@/stores/uiPreferences.store'
import { useUserStore } from '@/stores/user.store'
import { useTagsStore } from '@/stores/tag.store'
import { goalHasPermission } from '@/composables/useGoalPermissions'
import { moveInboxTask } from '@/helpers/inboxOrder'

async function fetchProjectTasks(projects: GoalItem[]) {
  const results: { tasks: Task[]; statuses: KanbanColumnItem[] }[] = []
  for (let index = 0; index < projects.length; index += 5) {
    const batch = await Promise.all(projects.slice(index, index + 5).map(async (goal) => {
      const [tasks, statuses] = await Promise.all([
        $tvApi.tasks.fetch({
          goalId: goal.id,
          componentId: ALL_TASKS_LIST_ID,
          page: 0,
          showCompleted: 0,
          ignoreCompleted: true,
          firstNew: 1,
          unlimited: true,
        }),
        goalHasPermission(goal, 'KANBAN_CAN_VIEW') ? $tvApi.kanban.fetchAllColumns(goal.id) : Promise.resolve([]),
      ])
      if (!Array.isArray(tasks) || !Array.isArray(statuses)) throw new Error('Invalid project response')
      return { tasks, statuses }
    }))
    results.push(...batch)
  }
  return results
}

export function useGlobalInbox() {
  const goals = useGoalsStore()
  const preferences = useUiPreferencesStore()
  const user = useUserStore()
  const tags = useTagsStore()
  const tasks = ref<Task[]>([])
  const statuses = ref<KanbanColumnItem[]>([])
  const collaborators = ref<CollaborationResponseFetchAllUsers[]>([])
  const loading = ref(false)
  const saving = ref(false)
  const error = ref(false)
  let request = 0

  const orderedTasks = computed(() => {
    const positions = new Map((preferences.settings.inboxTaskOrder ?? []).map((id, index) => [id, index]))
    return [...tasks.value].sort((a, b) =>
      (positions.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (positions.get(b.id) ?? Number.MAX_SAFE_INTEGER)
      || b.id - a.id)
  })

  const myAssigneeIds = computed(() => {
    const email = user.payloadData?.email?.toLowerCase()
    return new Set(collaborators.value.filter((member) => member.email.toLowerCase() === email).map((member) => member.id))
  })

  async function load() {
    const current = ++request
    const userId = user.payloadData?.id
    loading.value = true
    error.value = false
    try {
      const [, , tagsLoaded] = await Promise.all([
        goals.fetchAllGoals(),
        preferences.loaded ? Promise.resolve() : preferences.fetch(),
        tags.fetchAllTags(),
      ])
      if (current !== request || userId !== user.payloadData?.id) return
      if (!tagsLoaded) throw new Error('Failed to load inbox tags')
      const projects = [...goals.anyGoalMap.values()].filter((goal) => goalHasPermission(goal, 'COMPONENT_CAN_WATCH_CONTENT'))
      const [projectData, users] = await Promise.all([
        fetchProjectTasks(projects),
        $tvApi.collaboration.fetchAllUsers(),
      ])
      if (current !== request || userId !== user.payloadData?.id) return
      if (!Array.isArray(users)) throw new Error('Invalid inbox collaborators response')
      tasks.value = projectData.flatMap((project) => project.tasks)
      statuses.value = projectData.flatMap((project) => project.statuses)
      collaborators.value = users
    } catch (cause) {
      if (current !== request || userId !== user.payloadData?.id) return
      console.error('Unable to load the global inbox', cause)
      error.value = true
      tasks.value = []
      statuses.value = []
    } finally {
      if (current === request) loading.value = false
    }
  }

  async function moveInPersonalOrder(taskId: number, beforeId: number | null, afterId: number | null) {
    const previous = preferences.settings.inboxTaskOrder
    const userId = user.payloadData?.id
    const ids = moveInboxTask(previous ?? [], orderedTasks.value.map((task) => task.id), taskId, beforeId, afterId)
    saving.value = true
    try {
      await preferences.saveSetting('inboxTaskOrder', ids)
    } catch (error) {
      if (user.payloadData?.id === userId) preferences.settings.inboxTaskOrder = previous
      throw error
    } finally {
      saving.value = false
    }
  }

  async function updateTask(patch: TaskArgUpdate): Promise<boolean> {
    const updated = await $tvApi.tasks.updateTask(patch)
    if (!updated) return false
    const index = tasks.value.findIndex((task) => task.id === updated.id)
    if (index !== -1) tasks.value[index] = updated
    return true
  }

  return { tasks, statuses, myAssigneeIds, orderedTasks, loading, saving, error, load, moveInPersonalOrder, updateTask }
}
