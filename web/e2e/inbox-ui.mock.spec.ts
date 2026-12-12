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
  if (!baseURL) throw new Error('The test requires a base URL')
  const appOrigin = new URL(baseURL).origin
  const pageErrors: Error[] = []
  page.on('pageerror', (error) => pageErrors.push(error))
  const tasks = [task(101, 11, 'Home task', [7]), task(202, 22, 'Team task'), task(303, 33, 'Restricted task')]
  const mockProjects = projects.map((project) => ({ ...project, permissions: { ...project.permissions } }))
  const columns = [{ id: 301, goalId: 22, name: 'Review', viewOrder: 1 }]
  const requestedProjects: number[] = []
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
    } else if (url.pathname === '/module/collaboration') {
      response = [{ id: 7, email: 'me@example.test', goalId: 11, roles: [] }]
    } else if (url.pathname === '/module/ui-preferences') {
      if (method === 'PUT') preferences = body ?? {}
      response = preferences
    } else if (url.pathname === '/module/kanban/fetch-statuses') {
      response = columns.filter((column) => column.goalId === body?.goalId)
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
  expect(pageErrors).toEqual([])
})
