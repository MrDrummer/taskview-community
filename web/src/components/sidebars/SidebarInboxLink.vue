<template>
  <TvGoalLikeItem
    variant="taskview"
    :to="{ name: 'inbox' }"
    :active="route.name === 'inbox'"
  >
    <div
      class="flex items-center gap-2 w-full"
      data-testid="sidebar-inbox-link"
    >
      <UIcon
        name="i-lucide-inbox"
        class="size-4 shrink-0"
      />
      <span>{{ t('projects.inbox') }}</span>
    </div>
  </TvGoalLikeItem>
</template>

<script setup lang="ts">
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import TvGoalLikeItem from '@/components/features/base/TvGoalLikeItem.vue'

const { t } = useI18n()
const route = useRoute()
</script>
