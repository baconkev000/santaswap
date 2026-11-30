<script setup lang="ts">
import { ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import DrawConstraintModal, { type DrawConstraintChoice } from '@/components/DrawConstraintModal.vue'
import ExchangeStepNav from '@/components/ExchangeStepNav.vue'
import MatchGroupsEditor, { type MatchGroupDraft } from '@/components/MatchGroupsEditor.vue'
import { useExchangePage } from '@/composables/useExchangePage'
import {
  checkDrawFeasibility,
  saveMatchGroups,
  updateMatchSettings,
} from '@/services/exchanges'
import { formatParticipantCount, formatStatusLabel, isDrawn } from '@/utils/exchangeRules'

const router = useRouter()
const { exchangeId, exchange, loading, notFound, loadError, load } = useExchangePage()

const matchGroups = ref<MatchGroupDraft[]>([])
const groupsBusy = ref(false)
const groupsMessage = ref('')
const groupsError = ref('')
const constraintOpen = ref(false)

watch(
  exchange,
  (value) => {
    if (!value) return
    matchGroups.value = value.matchGroups.map((group) => ({ ...group }))
  },
  { immediate: true },
)

function confirmClearDraw(): boolean {
  return (
    !exchange.value ||
    !isDrawn(exchange.value.status) ||
    window.confirm(
      "Changing groups clears the current draw. You'll need to draw names again, and everyone will get a new assignment. Continue?",
    )
  )
}

async function persistGroups(options?: { quiet?: boolean }): Promise<boolean> {
  if (!exchange.value) return false
  groupsError.value = ''
  if (!options?.quiet) groupsMessage.value = ''
  if (!confirmClearDraw()) return false

  groupsBusy.value = true
  try {
    const saved = await saveMatchGroups(
      exchangeId.value,
      matchGroups.value.map(({ name, participantIds }) => ({ name, participantIds })),
    )
    matchGroups.value = saved.map((group) => ({ ...group }))
    await load()
    if (!options?.quiet) groupsMessage.value = 'Groups saved.'
    return true
  } catch (e) {
    groupsError.value = e instanceof Error ? e.message : "Couldn't save groups."
    return false
  } finally {
    groupsBusy.value = false
  }
}

async function continueToDraw() {
  groupsError.value = ''
  groupsMessage.value = ''
  const saved = await persistGroups({ quiet: true })
  if (!saved) return

  groupsBusy.value = true
  try {
    const feasibility = await checkDrawFeasibility(exchangeId.value)
    if (feasibility.needsChoice) {
      constraintOpen.value = true
      return
    }

    await updateMatchSettings(exchangeId.value, {
      preventWithinGroupMatches: matchGroups.value.length > 0,
      allowDoubleGifts: false,
    })
    await router.push(`/exchanges/${exchangeId.value}/draw`)
  } catch (e) {
    groupsError.value = e instanceof Error ? e.message : "Couldn't continue to the draw."
  } finally {
    groupsBusy.value = false
  }
}

async function chooseConstraint(choice: DrawConstraintChoice) {
  groupsBusy.value = true
  groupsError.value = ''
  try {
    if (choice === 'double_gifts') {
      await updateMatchSettings(exchangeId.value, {
        preventWithinGroupMatches: true,
        allowDoubleGifts: true,
      })
    } else {
      await updateMatchSettings(exchangeId.value, {
        preventWithinGroupMatches: false,
        allowDoubleGifts: false,
      })
    }
    constraintOpen.value = false
    await router.push(`/exchanges/${exchangeId.value}/draw`)
  } catch (e) {
    groupsError.value = e instanceof Error ? e.message : "Couldn't save that choice."
  } finally {
    groupsBusy.value = false
  }
}
</script>

<template>
  <div class="page page--medium">
    <RouterLink class="back-link" :to="`/exchanges/${exchangeId}/participants`">← Participants</RouterLink>

    <p v-if="loading" class="muted" role="status">Loading exchange…</p>

    <div v-else-if="notFound" class="card empty-state">
      <h1>Exchange not found</h1>
      <RouterLink class="btn" to="/dashboard">Back to My Exchanges</RouterLink>
    </div>

    <div v-else-if="loadError && !exchange" class="card stack">
      <p class="alert alert--error" role="alert">{{ loadError }}</p>
      <div><button class="btn btn--secondary" type="button" @click="load">Try again</button></div>
    </div>

    <template v-else-if="exchange">
      <div class="page-header">
        <div>
          <h1>Keep it fair</h1>
          <p class="row">
            <span class="status-pill" :class="`status-pill--${exchange.status}`">
              {{ formatStatusLabel(exchange.status) }}
            </span>
            <span class="muted">{{ formatParticipantCount(exchange.participants.length) }}</span>
          </p>
        </div>
      </div>

      <ExchangeStepNav current="groups" :base-path="`/exchanges/${exchangeId}`" />

      <section class="card stack" aria-labelledby="groups-heading">
        <div>
          <h2 id="groups-heading">Matching groups</h2>
          <p class="muted">
            Add households or teams here. People in the same group won’t get paired when names are drawn.
          </p>
        </div>
        <p v-if="groupsMessage" class="alert alert--success" role="status">{{ groupsMessage }}</p>
        <p v-if="groupsError" class="alert alert--error" role="alert">{{ groupsError }}</p>
        <MatchGroupsEditor
          v-model="matchGroups"
          :participants="exchange.participants"
          :busy="groupsBusy"
          show-save-button
          @save="persistGroups()"
        />
        <div class="row">
          <RouterLink class="btn btn--ghost" :to="`/exchanges/${exchangeId}/participants`">Back</RouterLink>
          <button class="btn" type="button" :disabled="groupsBusy" @click="continueToDraw">
            {{ groupsBusy ? 'Saving…' : 'Next: draw names' }}
          </button>
        </div>
      </section>

      <DrawConstraintModal
        :open="constraintOpen"
        :busy="groupsBusy"
        @choose="chooseConstraint"
        @cancel="constraintOpen = false"
      />
    </template>
  </div>
</template>
