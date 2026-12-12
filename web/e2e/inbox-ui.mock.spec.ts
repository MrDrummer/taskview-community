import { expect, test } from '@playwright/test'

const permissions = Object.fromEntries([
  'component_can_watch_content', 'task_can_edit_status', 'task_can_watch_details',
  'task_can_watch_assigned_users', 'kanban_can_view', 'kanban_can_manage',
].map((name) => [name, true]))

const projects = [
  { id: 11, name: 'Home project', organizationId: 1, permissions, archive: 0 },
  { id: 22, name: 'Team project', organizationId: 2, permissions, archive: 0 },
  { id: 33, name: 'Restricted project', organizationId: 2, permissions: {}, archive: 0 },
]

function task(id: number, goalId: number, description: string, assignedUsers: number[] = []) {
  return {
    id, goalId, description, assignedUsers, tags: [], subtasks: [], complete: false,
    priorityId: 1, statusId: null as number | null, goalListId: null, startDate: null, endDate: null,
    startTime: null, endTime: null, amount: null, transactionType: null, recurrenceRuleId: null,
  }
}

test('global inbox combines projects, saves private order, filters assignments and creates a missing status', async ({ page, baseURL }) => {
  test.setTimeout(90_000)
  if (!baseURL) throw new Error('The test requires a base URL')
  const appOrigin = new URL(baseURL).origin
  const pageErrors: Error[] = []
  page.on('pageerror', (error) => pageErrors.push(error))
  const tasks = [task(101, 11, 'Home task', [7]), task(202, 22, 'Team task'), task(303, 33, 'Restricted task')]
  const mockProjects = projects.map((project) => ({ ...project, permissions: { ...project.permissions } }))
  mockProjects[0].permissions.graph_can_view = true
  const columns = [{ id: 301, goalId: 22, name: 'Review', viewOrder: 1 }]
  const requestedProjects: number[] = []
  const graphRequests: number[] = []
  const dashboardRequests: string[] = []
  let statusUpdates = 0
  let preferences: Record<string, unknown> = {}
  const payload = Buffer.from(JSON.stringify({
    userData: { id: 9, email: 'me@example.test', login: 'me', permissions: {} },
    exp: 4102444800, id: 9, type: 'jwt',
  })).toString('base64url')
  const token = `e30.${payload}.signature`
  await page.addInitScript((accessToken) => {
    localStorage.setItem('store_task_view.task_view.access', accessToken)
    localStorage.setItem('store_task_view.task_view.refresh', 'refresh')
    localStorage.setItem('store_task_view.task_view.locale', 'en')
  }, token)
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/config.js') {
      return route.fulfill({ contentType: 'application/javascript', body: 'window.__TASKVIEW_CONFIG__ = { apiUrl: location.origin }' })
    }
    if (!url.pathname.startsWith('/module/')) {
      if (url.origin === appOrigin) return route.continue()
      return route.abort()
    }
    const method = request.method()
    const body = request.postDataJSON() as Record<string, unknown> | null
    let response: unknown = []
    if (url.pathname === '/module/organizations') {
      response = [
        { id: 1, slug: 'home', name: 'Home', ownerId: 9, isPersonal: 1 },
        { id: 2, slug: 'team', name: 'Team', ownerId: 9, isPersonal: 0 },
      ]
    } else if (url.pathname === '/module/goals') {
      const orgId = url.searchParams.get('organizationId')
      response = orgId ? mockProjects.filter((project) => project.organizationId === Number(orgId)) : mockProjects
    } else if (url.pathname === '/module/tasks' && method === 'GET') {
      const goalId = Number(url.searchParams.get('goalId'))
      requestedProjects.push(goalId)
      response = tasks.filter((item) => item.goalId === goalId)
    } else if (url.pathname === '/module/tasks' && method === 'PATCH') {
      const found = tasks.find((item) => item.id === body?.id)
      if (!found) throw new Error('Unknown task')
      Object.assign(found, body)
      response = found
    } else if (url.pathname === '/module/collaboration') {
      response = [{ id: 7, email: 'me@example.test', goalId: 11, roles: [] }]
    } else if (url.pathname === '/module/about/fetchallstate') {
      response = { tasks: [], tasksToday: [], tasksUpcoming: [], tasksLastCompleted: [], users: [], assignees: [], listToGoal: {} }
    } else if (url.pathname === '/module/about/dashboard') {
      dashboardRequests.push(url.search)
      response = {
        today: '2026-12-12',
        totals: { total: 2, done: 0, open: 2, overdue: 0, dueToday: 0, dueThisWeek: 0, undated: 2 },
        paceWindowWeeks: 4, completedInPaceWindow: 0, completedInPreviousPaceWindow: 0, completedLast7Days: 0,
        runway: [], weeks: [], attention: [], attentionTotal: 0, workload: null, workloadGoalIds: [], priorities: null,
        projects: [
          { goalId: 11, total: 1, done: 0, open: 1, overdue: 0 },
          { goalId: 22, total: 1, done: 0, open: 1, overdue: 0 },
        ],
      }
    } else if (url.pathname.startsWith('/module/graph/')) {
      const goalId = Number(url.pathname.split('/').pop())
      graphRequests.push(goalId)
      response = goalId === 11 ? [{ id: 500, fromTaskId: 101, toTaskId: 104 }] : []
    } else if (url.pathname === '/module/ui-preferences') {
      if (method === 'PUT') preferences = body ?? {}
      response = preferences
    } else if (url.pathname === '/module/kanban/fetch-statuses') {
      response = columns.filter((column) => column.goalId === body?.goalId)
    } else if (url.pathname.startsWith('/module/kanban/tasks/')) {
      const [, , , , goalId, statusId] = url.pathname.split('/')
      response = {
        tasks: tasks.filter((item) => item.goalId === Number(goalId)
          && item.statusId === (statusId === 'null' ? null : Number(statusId))),
        nextCursor: null,
        columnVersion: 1,
      }
    } else if (url.pathname === '/module/kanban/add-status') {
      const column = { id: 302, goalId: Number(body?.goalId), name: String(body?.name), viewOrder: 1 }
      columns.push(column)
      response = column
    } else if (url.pathname === '/module/kanban/update-tasks-order-and-column') {
      statusUpdates++
      const found = tasks.find((item) => item.id === body?.taskId)
      if (found) found.statusId = typeof body?.columnId === 'number' ? body.columnId : null
      response = { tasks: [], columnVersion: 1 }
    } else if (url.pathname.includes('notifications')) {
      response = { notifications: [] }
    } else if (url.pathname.includes('onboarding')) {
      response = { status: 'done' }
    } else if (url.pathname.includes('time-tracking')) {
      response = null
    }
    return route.fulfill({ json: { response, rid: 'mock' } })
  })

  await page.goto('/home/inbox')
  const list = page.getByTestId('inbox-task-list')
  await expect(list.getByText('Home task')).toBeVisible()
  await expect(list.getByText('Team task')).toBeVisible()
  await expect(list.getByText('Restricted task')).toHaveCount(0)
  await expect(page.getByTestId('workspace-select-trigger')).toContainText('Inbox')
  await expect(page.getByTestId('project-select-trigger')).toHaveCount(0)
  expect(requestedProjects).not.toContain(33)
  await page.getByTestId('inbox-move-up-101').click()
  await expect.poll(() => (preferences.__settings__ as { inboxTaskOrder?: number[] })?.inboxTaskOrder).toEqual([101, 202])
  await page.reload()
  await expect(list.locator('[data-task-id]').first()).toHaveAttribute('data-task-id', '101')

  await page.getByLabel('Assigned to me').check()
  await expect(list.getByText('Home task')).toBeVisible()
  await expect(list.getByText('Team task')).toHaveCount(0)
  await page.getByLabel('Assigned to me').uncheck()

  await page.getByTestId('inbox-view-kanban').click()
  const source = page.getByTestId('inbox-column-backlog').getByTestId('task-item-101')
  const target = page.getByTestId('inbox-column-status:Review')
  await source.dragTo(target)
  await expect(page.getByText('Create project status')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(columns).toHaveLength(1)
  await expect(source).toBeVisible()
  await source.dragTo(target)
  await expect(page.getByText('Create project status')).toBeVisible()
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(target.getByText('Home task')).toBeVisible()
  expect(columns).toContainEqual({ id: 302, goalId: 11, name: 'Review', viewOrder: 1 })
  expect(tasks.find((item) => item.id === 101)?.statusId).toBe(302)

  await page.getByTestId('inbox-view-calendar').click()
  await expect(page.locator('.tv-calendar')).toBeVisible()

  mockProjects[0].permissions.kanban_can_manage = false
  await page.reload()
  await page.getByTestId('inbox-view-kanban').click()
  await page.getByTestId('inbox-column-status:Review').getByTestId('task-item-101')
    .dragTo(page.getByTestId('inbox-column-backlog'))
  await expect(page.getByText('You cannot move this task to that column.', { exact: true })).toBeVisible()
  expect(statusUpdates).toBe(1)

  await page.getByTestId('inbox-view-dashboard').click()
  await expect(page.getByTestId('main-dashboard')).toBeVisible()
  expect(dashboardRequests.at(-1)).not.toContain('organizationId=')
  await expect(page.getByTestId('main-dashboard-project-22')).toHaveAttribute('href', '/team/22/dashboard')

  tasks.push(task(104, 11, 'Linked task'))
  await page.getByTestId('inbox-view-graph').click()
  await page.getByLabel('Refresh inbox').click()
  await expect(page.getByTestId('inbox-graph')).toBeVisible()
  await expect(page.getByText('Linked task')).toBeVisible()
  await expect(page.locator('.vue-flow__edge')).toHaveCount(1)
  await expect(page.getByText('Team task')).toHaveCount(0)
  await page.getByTestId('task-item-104').getByRole('checkbox').check()
  await expect.poll(() => tasks.find((item) => item.id === 104)?.complete).toBe(true)
  await page.getByTestId('inbox-view-list').click()
  await expect(page.getByTestId('task-item-104').getByRole('checkbox')).toBeChecked()
  await page.getByTestId('inbox-view-graph').click()
  await expect(page.locator('.vue-flow__edge')).toHaveCount(1)
  await page.locator('.vue-flow__edge-path').first().click({ force: true })
  await page.keyboard.press('Backspace')
  await expect(page.locator('.vue-flow__edge')).toHaveCount(1)
  expect(graphRequests).toContain(11)
  expect(graphRequests).not.toContain(22)
  await expect(page.getByText(/inbox graph is read-only/i)).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('inbox-graph')).toBeVisible()
  await expect(page.getByTestId('workspace-select-trigger')).toContainText('Inbox')
  await page.getByTestId('workspace-select-trigger').click()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await expect(page).toHaveURL('/home')
  await expect(page.getByTestId('project-select-trigger')).toBeVisible()
  await page.goto('/home/11/kanban')
  await expect(page.getByTestId('kanban-column-Review').getByText('Home task')).toBeVisible()
  await page.getByTestId('workspace-select-trigger').click()
  await page.getByTestId('workspace-option-inbox').click()
  await expect(page).toHaveURL('/home/inbox')
  await expect(page.getByTestId('workspace-select-trigger')).toContainText('Inbox')
  await page.evaluate(() => localStorage.setItem('store_task_view.task_view.taskview:sidebarView', 'first'))
  await page.reload()
  await expect(page.getByTestId('workspace-select-trigger')).toContainText('Inbox')
  await expect(page.locator('[data-tour="tool-graph"]')).toBeVisible()
  await expect(page.getByTestId('project-select-trigger')).toHaveCount(0)
  expect(pageErrors.map((error) => error.stack)).toEqual([])
})

test('inbox displays and saves tags across workspaces', async ({ page, baseURL }) => {
  test.setTimeout(60_000)
  if (!baseURL) throw new Error('The test requires a base URL')
  const appOrigin = new URL(baseURL).origin
  const permissions = {
    component_can_watch_content: true,
    task_can_watch_details: true,
    task_can_watch_tags: true,
    task_can_edit_tags: true,
  }
  const goals = [
    { id: 11, name: 'Home project', organizationId: 1, permissions, archive: 0 },
    { id: 22, name: 'Team project', organizationId: 2, permissions, archive: 0 },
  ]
  const tasks = [
    { ...task(101, 11, 'Home task'), tags: [401] },
    { ...task(202, 22, 'Team task'), tags: [403] },
  ]
  const tags = [
    { id: 401, goalId: 11, name: 'Home tag', color: '#334455', owner: 9 },
    { id: 402, goalId: 11, name: 'Repeated name', color: '#334455', owner: 9 },
    { id: 403, goalId: 22, name: 'Team tag', color: '#445566', owner: 9 },
  ]
  const tagQueries: string[] = []
  const toggled: number[] = []
  let failTags = false
  const payload = Buffer.from(JSON.stringify({
    userData: { id: 9, email: 'me@example.test', login: 'me', permissions: {} },
    exp: 4102444800, id: 9, type: 'jwt',
  })).toString('base64url')
  await page.addInitScript((accessToken) => {
    localStorage.setItem('store_task_view.task_view.access', accessToken)
    localStorage.setItem('store_task_view.task_view.refresh', 'refresh')
    localStorage.setItem('store_task_view.task_view.locale', 'en')
  }, `e30.${payload}.signature`)
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/config.js') {
      return route.fulfill({ contentType: 'application/javascript', body: 'window.__TASKVIEW_CONFIG__ = { apiUrl: location.origin }' })
    }
    if (!url.pathname.startsWith('/module/')) {
      if (url.origin === appOrigin) return route.continue()
      return route.abort()
    }
    const body = request.postDataJSON() as Record<string, unknown> | null
    let response: unknown = []
    if (url.pathname === '/module/organizations') {
      response = [
        { id: 1, slug: 'home', name: 'Home', ownerId: 9, isPersonal: 1 },
        { id: 2, slug: 'team', name: 'Team', ownerId: 9, isPersonal: 0 },
      ]
    } else if (url.pathname === '/module/goals') {
      const orgId = url.searchParams.get('organizationId')
      response = orgId ? goals.filter((goal) => goal.organizationId === Number(orgId)) : goals
    } else if (url.pathname === '/module/tasks') {
      response = tasks.filter((item) => item.goalId === Number(url.searchParams.get('goalId')))
    } else if (url.pathname === '/module/tasks/202') {
      response = tasks[1]
    } else if (url.pathname === '/module/tags' && request.method() === 'GET') {
      tagQueries.push(url.search)
      if (failTags) return route.fulfill({ status: 503, json: { message: 'Unavailable' } })
      const orgId = url.searchParams.get('organizationId')
      response = orgId ? tags.filter((tag) => goals.some((goal) => goal.id === tag.goalId && goal.organizationId === Number(orgId))) : tags
    } else if (url.pathname === '/module/tags' && request.method() === 'POST') {
      const created = { id: 404, goalId: Number(body?.goalId), name: String(body?.name), color: String(body?.color), owner: 9 }
      tags.push(created)
      response = created
    } else if (url.pathname === '/module/tags/toggle') {
      const tagId = Number(body?.tagId)
      const found = tasks.find((item) => item.id === body?.taskId)
      if (!found || !tags.some((tag) => tag.id === tagId && tag.goalId === found.goalId)) {
        return route.fulfill({ json: { response: { action: null } } })
      }
      toggled.push(tagId)
      const exists = found.tags.includes(tagId)
      found.tags = exists ? found.tags.filter((id) => id !== tagId) : [...found.tags, tagId]
      response = { action: exists ? 'delete' : 'add' }
    } else if (url.pathname === '/module/ui-preferences') {
      response = {}
    } else if (url.pathname.includes('notifications')) {
      response = { notifications: [] }
    } else if (url.pathname.includes('onboarding')) {
      response = { status: 'done' }
    } else if (url.pathname.includes('time-tracking')) {
      response = null
    }
    return route.fulfill({ json: { response, rid: 'mock' } })
  })

  await page.goto('/home/inbox')
  await expect(page.getByTestId('task-item-101').getByText('Home tag')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('task-item-202').getByText('Team tag')).toBeVisible()
  expect(tagQueries.every((query) => !query.includes('organizationId='))).toBe(true)

  await page.getByTestId('task-item-202').click()
  await page.getByTestId('task-tags-manager-activator').click()
  const picker = page.getByTestId('tag-search-add')
  await expect(picker.getByTestId('tag-item').getByText('Team tag')).toBeVisible()
  await expect(picker.getByText('Home tag')).toHaveCount(0)
  await picker.getByTestId('tag-item').getByText('Team tag').click()
  await expect.poll(() => tasks[1].tags).toEqual([])
  await picker.getByTestId('tag-item').getByText('Team tag').click()
  await expect.poll(() => tasks[1].tags).toEqual([403])
  await picker.getByTestId('tag-search-add-input').fill('Repeated name')
  await picker.getByTestId('tag-search-add-create').click()
  await expect.poll(() => tasks[1].tags).toEqual([403, 404])
  expect(toggled).toEqual([403, 403, 404])
  await page.getByTestId('task-detail-close-button').click()
  await expect(page.getByTestId('task-item-202').getByText('Repeated name')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('task-item-202').getByText('Team tag')).toBeVisible()
  await expect(page.getByTestId('task-item-202').getByText('Repeated name')).toBeVisible()

  failTags = true
  await page.getByLabel('Refresh inbox').click()
  await expect(page.getByRole('alert').getByText('Could not load all inbox tasks.')).toBeVisible()
  failTags = false
  await page.getByRole('alert').getByRole('button', { name: 'Refresh inbox' }).click()
  await expect(page.getByTestId('task-item-202').getByText('Repeated name')).toBeVisible()
})
