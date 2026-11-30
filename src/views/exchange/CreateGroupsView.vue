<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import DrawConstraintModal, { type DrawConstraintChoice } from '@/components/DrawConstraintModal.vue'
import ExchangeStepNav from '@/components/ExchangeStepNav.vue'
import MatchGroupsEditor from '@/components/MatchGroupsEditor.vue'
import { useCreateExchangeDraft } from '@/composables/useCreateExchangeDraft'
import { checkDrawFeasibility, createExchange, updateMatchSettings } from '@/services/exchanges'
import { parseDetailsDraft } from '@/utils/exchangeForm'

const router = useRouter()
const { details, participants, matchGroups, save, clear } = useCreateExchangeDraft()
const error = ref('')
const saving = ref(false)
const constraintOpen = ref(false)
const createdExchangeId = ref<string | null>(null)

watch(matchGroups, () => save(), { deep: true })

onMounted(() => {
  if (!parseDetailsDraft(details.value).ok) {
    void router.replace('/exchanges/new/details')
    return
  }
  if (participants.value.length < 2) {
    void router.replace('/exchanges/new/participants')
  }
})

async function createAndContinue() {
  error.value = ''
  const parsed = parseDetailsDraft(details.value)
  if (!parsed.ok) {
    void router.replace('/exchanges/new/details')
    return
  }
  if (participants.value.length < 2) {
    void router.replace('/exchanges/new/participants')
    return
  }

  saving.value = true
  try {
    const id = await createExchange({
      ...parsed.details,
      participants: participants.value.map(({ id: draftId, name, phoneNumber }) => ({
        id: draftId,
        name,
        phoneNumber,
      })),
      preventWithinGroupMatches: matchGroups.value.length > 0,
      allowDoubleGifts: false,
      matchGroups: matchGroups.value.map(({ name, participantIds }) => ({ name, participantIds })),
    })
    createdExchangeId.value = id
    clear()

    const feasibility = await checkDrawFeasibility(id)
    if (feasibility.needsChoice) {
      constraintOpen.value = true
      return
    }

    await router.replace(`/exchanges/${id}/draw`)
  } catch (e) {
    error.value = e instanceof Error ? e.message : "Couldn't create your exchange."
  } finally {
    saving.value = false
  }
}

async function chooseConstraint(choice: DrawConstraintChoice) {
  if (!createdExchangeId.value) return
  saving.value = true
  error.value = ''
  try {
    if (choice === 'double_gifts') {
      await updateMatchSettings(createdExchangeId.value, {
        preventWithinGroupMatches: true,
        allowDoubleGifts: true,
      })
    } else {
      await updateMatchSettings(createdExchangeId.value, {
        preventWithinGroupMatches: false,
        allowDoubleGifts: false,
      })
    }
    constraintOpen.value = false
    await router.replace(`/exchanges/${createdExchangeId.value}/draw`)
  } catch (e) {
    error.value = e instanceof Error ? e.message : "Couldn't save that choice."
  } finally {
    saving.value = false
  }
}

function cancelConstraint() {
  constraintOpen.value = false
  if (createdExchangeId.value) {
    void router.replace(`/exchanges/${createdExchangeId.value}/groups`)
  }
}
</script>

<template>
  <div class="page page--medium">
    <RouterLink class="back-link" to="/exchanges/new/participants">← Participants</RouterLink>
    <div class="page-header">
      <div>
        <h1>Keep it fair</h1>
        <p>
          Optional: put households or teammates in a group so they never draw each other, then
          continue to the draw.
        </p>
      </div>
    </div>

    <ExchangeStepNav
      current="groups"
      base-path="/exchanges/new"
      :unlocked="['details', 'participants', 'groups']"
    />

    <section class="card stack" aria-labelledby="groups-heading">
      <div>
        <h2 id="groups-heading">Matching groups</h2>
        <p class="muted">
          Add households or teams here. People in the same group won’t get paired when names are drawn.
        </p>
      </div>

      <MatchGroupsEditor v-model="matchGroups" :participants="participants" :busy="saving" />

      <p v-if="error" class="alert alert--error" role="alert">{{ error }}</p>
      <div class="row">
        <RouterLink class="btn btn--ghost" to="/exchanges/new/participants">Back</RouterLink>
        <button class="btn" type="button" :disabled="saving" @click="createAndContinue">
          {{ saving ? 'Saving…' : 'Next: draw names' }}
        </button>
      </div>
    </section>

    <DrawConstraintModal
      :open="constraintOpen"
      :busy="saving"
      @choose="chooseConstraint"
      @cancel="cancelConstraint"
    />
  </div>
</template>
