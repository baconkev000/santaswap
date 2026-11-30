<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import DrawConstraintModal, { type DrawConstraintChoice } from '@/components/DrawConstraintModal.vue'
import ExchangeStepNav from '@/components/ExchangeStepNav.vue'
import { useExchangePage } from '@/composables/useExchangePage'
import {
  checkDrawFeasibility,
  drawExchange,
  updateMatchSettings,
} from '@/services/exchanges'
import { formatParticipantCount, formatStatusLabel, isDrawn } from '@/utils/exchangeRules'

const router = useRouter()
const { exchangeId, exchange, loading, notFound, loadError, load } = useExchangePage()

const drawing = ref(false)
const drawError = ref('')
const drawMessage = ref('')
const constraintOpen = ref(false)

const drawn = computed(() => (exchange.value ? isDrawn(exchange.value.status) : false))
const canDraw = computed(() => (exchange.value?.participants.length ?? 0) >= 2)

async function runDraw() {
  const result = await drawExchange(exchangeId.value)
  await load()
  drawMessage.value = result.usedDoubleGifts
    ? 'The elves used double gifts so everyone can still play.'
    : 'Names drawn! Next up: send that festive invite.'
  await router.push(`/exchanges/${exchangeId.value}/invite`)
}

async function handleDraw() {
  drawError.value = ''
  drawMessage.value = ''
  if (!exchange.value) return
  if (
    drawn.value &&
    !window.confirm('Redraw names? Everyone gets a new assignment, including anyone who already viewed theirs.')
  ) {
    return
  }

  drawing.value = true
  try {
    const needsDecision =
      exchange.value.matchGroups.length > 0 &&
      exchange.value.preventWithinGroupMatches &&
      !exchange.value.allowDoubleGifts

    if (needsDecision) {
      const feasibility = await checkDrawFeasibility(exchangeId.value)
      if (feasibility.needsChoice) {
        constraintOpen.value = true
        return
      }
    }

    await runDraw()
  } catch (e) {
    drawError.value = e instanceof Error ? e.message : "Couldn't draw names."
  } finally {
    drawing.value = false
  }
}

async function chooseConstraint(choice: DrawConstraintChoice) {
  drawing.value = true
  drawError.value = ''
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
    await load()
    constraintOpen.value = false
    await runDraw()
  } catch (e) {
    drawError.value = e instanceof Error ? e.message : "Couldn't save that choice."
  } finally {
    drawing.value = false
  }
}
</script>

<template>
  <div class="page page--medium">
    <RouterLink class="back-link" :to="`/exchanges/${exchangeId}/groups`">← Groups</RouterLink>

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
          <h1>The big draw</h1>
          <p class="row">
            <span class="status-pill" :class="`status-pill--${exchange.status}`">
              {{ formatStatusLabel(exchange.status) }}
            </span>
            <span class="muted">{{ formatParticipantCount(exchange.participants.length) }}</span>
          </p>
        </div>
      </div>

      <ExchangeStepNav current="draw" :base-path="`/exchanges/${exchangeId}`" />

      <section class="card stack" aria-labelledby="draw-heading">
        <div>
          <h2 id="draw-heading">Draw names</h2>
          <p v-if="drawn" class="muted">
            The elves have spoken! Everyone peeks at only their own person after entering their phone
            number.
          </p>
          <p v-else-if="canDraw" class="muted">
            Gift list ready? Let the digital elves draw the names and match gifters with recipients.
          </p>
          <p v-else class="muted">Add at least 2 people before the elves can draw.</p>
          <p v-if="exchange.allowDoubleGifts" class="muted">
            Double gifts are allowed for this draw.
          </p>
          <p v-else-if="exchange.matchGroups.length && !exchange.preventWithinGroupMatches" class="muted">
            Within-group matches are allowed for this draw.
          </p>
        </div>
        <p v-if="drawMessage" class="alert alert--success" role="status">{{ drawMessage }}</p>
        <p v-if="drawError" class="alert alert--error" role="alert">{{ drawError }}</p>
        <div class="row">
          <RouterLink class="btn btn--ghost" :to="`/exchanges/${exchangeId}/groups`">Back</RouterLink>
          <button
            class="btn"
            :class="{ 'btn--secondary': drawn }"
            type="button"
            :disabled="!canDraw || drawing"
            @click="handleDraw"
          >
            {{ drawing ? 'Drawing…' : drawn ? 'Redraw names' : 'Draw names!' }}
          </button>
          <RouterLink v-if="drawn" class="btn btn--secondary" :to="`/exchanges/${exchangeId}/invite`">
            Share the invite
          </RouterLink>
        </div>
      </section>

      <DrawConstraintModal
        :open="constraintOpen"
        :busy="drawing"
        @choose="chooseConstraint"
        @cancel="constraintOpen = false"
      />
    </template>
  </div>
</template>
