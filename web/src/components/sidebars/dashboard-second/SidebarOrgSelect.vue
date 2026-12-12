<template>
  <div class="flex flex-col gap-3">
    <UPopover
      v-model:open="open"
      :content="{ align: 'start' }"
      :ui="{ content: 'w-(--reka-popper-anchor-width) rounded-2xl' }"
    >
      <UButton
        color="neutral"
        variant="soft"
        size="xl"
        block
        :icon="isInbox ? 'i-lucide-inbox' : 'i-lucide-building-2'"
        trailing-icon="i-lucide-chevron-down"
        :ui="{ base: 'rounded-xl', trailingIcon: 'ms-auto' }"
        data-testid="workspace-select-trigger"
      >
        <span
          class="flex-1 text-left truncate"
          :class="currentOrg || isInbox ? '' : 'text-muted'"
        >
          {{ isInbox ? t('projects.inbox') : (currentOrg?.name ?? t('organizations.title')) }}
        </span>
      </UButton>

      <template #content>
        <div class="p-1 flex flex-col gap-0.5 max-h-72 overflow-auto">
          <UButton
            :label="t('projects.inbox')"
            icon="i-lucide-inbox"
            color="neutral"
            :variant="isInbox ? 'soft' : 'ghost'"
            block
            class="justify-start"
            data-testid="workspace-option-inbox"
            @click="selectInbox"
          />
          <UButton
            v-for="org in organizations"
            :key="org.id"
            :label="org.name"
            icon="i-lucide-building-2"
            color="neutral"
            :variant="!isInbox && org.id === currentOrg?.id ? 'soft' : 'ghost'"
            block
            class="justify-start"
            @click="selectOrg(org)"
          />
          <USeparator class="my-1" />
          <UButton
            :label="t('organizations.create')"
            icon="i-lucide-plus"
            color="neutral"
            variant="ghost"
            block
            class="justify-start"
            @click="openCreate"
          />
        </div>
      </template>
    </UPopover>

    <div
      v-if="currentOrg && !isInbox"
      class="flex items-center justify-center gap-2 mb-3"
    >
      <UButton
        v-if="isAdmin"
        icon="i-lucide-user-plus"
        color="neutral"
        variant="soft"
        size="sm"
        :ui="{ base: 'rounded-lg' }"
        @click="openDetail('members')"
      />
      <UButton
        icon="i-lucide-pencil"
        color="neutral"
        variant="soft"
        size="sm"
        :ui="{ base: 'rounded-lg' }"
        @click="openDetail('general')"
      />
      <UButton
        v-if="isAdmin"
        icon="i-lucide-shield"
        color="neutral"
        variant="soft"
        size="sm"
        :ui="{ base: 'rounded-lg' }"
        @click="openDetail('sso')"
      />
      <ExtensionOutlet name="org-sidebar-actions" />
    </div>

    <OrgCreateModal
      v-model="isCreateOpen"
      @created="isCreateOpen = false"
    />
    <OrgDetailModal
      v-model="isDetailOpen"
      :organization="currentOrg"
      :initial-tab="detailTab"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import type { Organization } from 'taskview-api'
import type { OrgDetailTab } from '@/components/features/organizations/types'
import { useOrganizationStore } from '@/stores/organization.store'
import { useOrgSwitcher } from '@/composables/useOrgSwitcher'
import { useOrgPermissions } from '@/composables/useOrgPermissions'
import OrgCreateModal from '@/components/features/organizations/parts/OrgCreateModal.vue'
import OrgDetailModal from '@/components/features/organizations/parts/OrgDetailModal.vue'
import ExtensionOutlet from '@/components/ExtensionOutlet.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const isInbox = computed(() => route.name === 'inbox')
const orgStore = useOrganizationStore()
const { organizations, currentOrg } = storeToRefs(orgStore)
const { switchOrg } = useOrgSwitcher()

const { isAdmin } = useOrgPermissions(() => currentOrg.value)

const open = ref(false)
const isCreateOpen = ref(false)
const isDetailOpen = ref(false)
const detailTab = ref<OrgDetailTab>('general')

function openDetail(tab: OrgDetailTab) {
  detailTab.value = tab
  isDetailOpen.value = true
}

function selectOrg(org: Organization) {
  open.value = false
  if (isInbox.value && org.id === currentOrg.value?.id) {
    void router.push({ name: 'user', params: { orgSlug: org.slug } })
    return
  }
  switchOrg(org)
}

function selectInbox() {
  open.value = false
  void router.push({ name: 'inbox' })
}

function openCreate() {
  open.value = false
  isCreateOpen.value = true
}
</script>
