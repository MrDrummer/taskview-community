import { type } from 'arktype'
import { describe, expect, it } from 'vitest'
import { UiPreferencesArkType } from '../types'

describe('inbox order preferences', () => {
  it('accepts a private order larger than a UI layout section', () => {
    const inboxTaskOrder = Array.from({ length: 250 }, (_, index) => index + 1)
    const result = UiPreferencesArkType({ __settings__: { inboxTaskOrder } })
    expect(result).not.toBeInstanceOf(type.errors)
    if (result instanceof type.errors) return
    expect(result.__settings__).toEqual({ inboxTaskOrder })
  })

  it('rejects duplicate or invalid task IDs', () => {
    for (const inboxTaskOrder of [[1, 1], [0], [-1], [1.5], ['1']]) {
      expect(UiPreferencesArkType({ __settings__: { inboxTaskOrder } })).toBeInstanceOf(type.errors)
    }
  })
})
