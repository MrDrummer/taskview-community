/** Move one visible task without losing the relative order of filtered or inaccessible tasks. */
export function moveInboxTask(
  previous: number[],
  visible: number[],
  taskId: number,
  beforeId: number | null,
  afterId: number | null,
): number[] {
  const known = new Set(previous)
  const all = [...previous, ...visible.filter((id) => !known.has(id))]
  if (!all.includes(taskId) || (beforeId === null && afterId === null)) return all
  const withoutTask = all.filter((id) => id !== taskId)
  const before = beforeId === null ? -1 : withoutTask.indexOf(beforeId)
  const after = afterId === null ? -1 : withoutTask.indexOf(afterId)
  if (before === -1 && after === -1) return all
  withoutTask.splice(before !== -1 ? before : after + 1, 0, taskId)
  return withoutTask
}
