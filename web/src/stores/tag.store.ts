import { defineStore } from 'pinia'
import type { TagItemArgAdd, TagItemArgToggle, TagItemArgUpdate, TagItemResponseToggle } from 'taskview-api'
import { $tvApi } from '@/plugins/axios'
import type { TagItem, TagsState } from '@/types/tags.types'
import { useGoalsStore } from './goals.store'
import { useUserStore } from './user.store'

let latestFetch = 0
let localChanges = 0
let latestFetchPromise: Promise<boolean> | null = null

export const useTagsStore = defineStore('tags', {
  state(): TagsState {
    return {
      tags: [],
      tagsMap: new Map(),
      loading: false,
    }
  },

  getters: {
    filteredTags(state) {
      const goalsStore = useGoalsStore()
      const goalId = goalsStore.selectedGoal?.id
      return state.tags.filter(
        (tag) => tag.goalId === goalId,
      )
    },
  },
  actions: {
    async fetchAllTags(): Promise<boolean> {
      const request = ++latestFetch
      const userId = useUserStore().payloadData?.id
      const changesBefore = localChanges
      this.loading = true
      const fetch = async () => {
        try {
          const tags = await $tvApi.tags.fetchAllTagsForUser()
          if (userId !== useUserStore().payloadData?.id) return false
          if (request !== latestFetch) return latestFetchPromise ?? false
          if (!Array.isArray(tags)) throw new Error('Invalid tags response')
          if (localChanges !== changesBefore) return this.fetchAllTags()
          this.tags = tags
          this.tagsMap = new Map(tags.map((tag) => [tag.id, tag]))
          return true
        } catch (error) {
          if (request !== latestFetch && userId === useUserStore().payloadData?.id) return latestFetchPromise ?? false
          console.error('Unable to load tags', error)
          return false
        } finally {
          if (request === latestFetch) this.loading = false
        }
      }
      latestFetchPromise = fetch()
      return latestFetchPromise
    },

    async addTag(tagData: TagItemArgAdd): Promise<boolean> {
      this.loading = true
      const result = await $tvApi.tags
        .createTag(tagData)
        .catch((err) => console.log(err))
        .finally(() => {
          this.loading = false
        })
      if (!result) return false
      localChanges++
      this.tags.push(result)
      this.tagsMap.set(result.id, result)
      return true
    },

    async deleteTag(tagId: TagItem['id']): Promise<void> {
      this.loading = true

      const deleteResult = await $tvApi.tags
        .deleteTag({ tagId })
        .catch((err) => console.log(err))
        .finally(() => {
          this.loading = false
        })

      if (!deleteResult) return
      localChanges++

      const index = this.tags.findIndex((tag) => +tag.id === +tagId)
      if (index === -1) return

      this.tagsMap.delete(this.tags[index].id)
      this.tags.splice(index, 1)
    },

    async toggleTag(data: TagItemArgToggle): Promise<TagItemResponseToggle['action'] | undefined> {
      const result = await $tvApi.tags
        .toggleTag(data)
        .catch(console.error)
        .finally(() => {
          this.loading = false
        })

      if (!result) return undefined

      return result.action
    },

    async updateTag(newTag: TagItemArgUpdate) {
      this.loading = true
      const updateResult = await $tvApi.tags
        .updateTag(newTag)
        .catch((err) => console.log(err))
        .finally(() => {
          this.loading = false
        })
      if (!updateResult) return
      localChanges++
      const tag = this.tags.find((tag) => tag.id === newTag.id)
      if (!tag) return
      Object.assign(tag, newTag)
    },
  },
})
