import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { UI_SETTINGS_KEY, type UiPreferences, type UiPreferencesItem, type UiSettings } from 'taskview-api'
import { $tvApi } from '@/plugins/axios'
import { useUserStore } from '@/stores/user.store'

const SAVE_DEBOUNCE_MS = 250

type Sections = Record<string, UiPreferencesItem[]>

export const useUiPreferencesStore = defineStore('uiPreferences', () => {
  const prefs = ref<Sections>({})
  const settings = ref<UiSettings>({})
  const loaded = ref(false)
  const loading = ref(false)
  const saving = ref(false)
  const user = useUserStore()

  function split(blob: UiPreferences): { sections: Sections; settings: UiSettings } {
    const { [UI_SETTINGS_KEY]: settingsEntry, ...sections } = blob
    return {
      sections: sections as Sections,
      settings: (settingsEntry as UiSettings | undefined) ?? {},
    }
  }

  let pending: Promise<void> | null = null
  let accountRevision = 0

  watch(() => user.payloadData?.id, () => {
    accountRevision++
    pending = null
  }, { flush: 'sync' })

  async function load(account: number) {
    loading.value = true
    try {
      const result = await $tvApi.uiPreferences.fetch()
      if (account !== accountRevision) return
      if (!result) throw new Error('Failed to load UI preferences')
      const { sections, settings: s } = split(result)
      prefs.value = sections
      settings.value = s
      loaded.value = true
    } finally {
      if (account === accountRevision) {
        loading.value = false
        pending = null
      }
    }
  }

  function fetch(): Promise<void> {
    pending ??= load(accountRevision)
    return pending
  }

  async function ensureLoaded() {
    if (loaded.value) return
    await fetch().catch(() => undefined)
  }

  let revision = 0
  let saveChain: Promise<void> = Promise.resolve()

  async function save(account: number) {
    if (account !== accountRevision) return
    saving.value = true
    const sentRevision = revision
    try {
      const payload: UiPreferences = { ...prefs.value }
      if (Object.keys(settings.value).length > 0) {
        payload[UI_SETTINGS_KEY] = settings.value
      }
      const result = await $tvApi.uiPreferences.update(payload)
      if (account !== accountRevision) return
      if (!result) throw new Error('Failed to save UI preferences')
      if (sentRevision === revision) {
        const { sections, settings: s } = split(result)
        prefs.value = sections
        settings.value = s
      }
    } finally {
      if (account === accountRevision) saving.value = false
    }
  }

  const flush = useDebounceFn((account: number) => {
    saveChain = saveChain.then(() => save(account), () => save(account))
    return saveChain
  }, SAVE_DEBOUNCE_MS)

  function setSection(section: string, items: UiPreferencesItem[]) {
    prefs.value = { ...prefs.value, [section]: items }
    revision++
    flush(accountRevision)
  }

  function getSection(section: string): UiPreferencesItem[] {
    return prefs.value[section] ?? []
  }

  function setSetting<K extends keyof UiSettings>(key: K, value: UiSettings[K]) {
    settings.value = { ...settings.value, [key]: value }
    revision++
    flush(accountRevision)
  }

  async function saveSetting<K extends keyof UiSettings>(key: K, value: UiSettings[K]) {
    settings.value = { ...settings.value, [key]: value }
    revision++
    const account = accountRevision
    saveChain = saveChain.then(() => save(account), () => save(account))
    await saveChain
  }

  function patchSettings(patch: Partial<UiSettings>) {
    const next: UiSettings = { ...settings.value, ...patch }
    for (const key of Object.keys(patch) as (keyof UiSettings)[]) {
      if (patch[key] === undefined) delete next[key]
    }
    settings.value = next
    revision++
    flush(accountRevision)
  }

  async function markProjectUsed(projectId: number) {
    const account = accountRevision
    const current = settings.value.recentProjectIds ?? []
    if (current[0] === projectId) return
    settings.value = {
      ...settings.value,
      recentProjectIds: [projectId, ...current.filter((id) => id !== projectId)],
    }
    const recentProjectIds = await $tvApi.uiPreferences.markProjectUsed(projectId)
    if (account === accountRevision && recentProjectIds) settings.value = { ...settings.value, recentProjectIds }
  }

  return {
    prefs,
    settings,
    loaded,
    loading,
    saving,
    fetch,
    ensureLoaded,
    setSection,
    getSection,
    setSetting,
    saveSetting,
    patchSettings,
    markProjectUsed,
  }
})
