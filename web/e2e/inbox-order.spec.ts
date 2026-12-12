import { expect, test } from '@playwright/test'
import { moveInboxTask } from '../src/helpers/inboxOrder'

test('keeps filtered and inaccessible tasks in the saved order', () => {
  expect(moveInboxTask([1, 2, 3, 4], [1, 3, 4], 4, 3, 1)).toEqual([1, 2, 4, 3])
  expect(moveInboxTask([1, 2, 3], [1, 3], 1, null, 3)).toEqual([2, 3, 1])
})

test('adds new tasks and does not move a single visible task', () => {
  expect(moveInboxTask([1, 3], [1, 3, 5], 5, 1, null)).toEqual([5, 1, 3])
  expect(moveInboxTask([1, 2, 3], [2], 2, null, null)).toEqual([1, 2, 3])
})
