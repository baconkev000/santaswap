<script setup lang="ts">
export type DrawConstraintChoice = 'double_gifts' | 'allow_within_groups'

defineProps<{
  open: boolean
  busy?: boolean
}>()

const emit = defineEmits<{
  choose: [DrawConstraintChoice]
  cancel: []
}>()
</script>

<template>
  <div
    v-if="open"
    class="modal-backdrop"
    role="presentation"
    @click.self="!busy && emit('cancel')"
  >
    <div
      class="modal-dialog card stack"
      role="dialog"
      aria-modal="true"
      aria-labelledby="draw-constraint-title"
    >
      <div>
        <h2 id="draw-constraint-title">These groups are too tight</h2>
        <p class="muted">
          There aren’t enough people (or the groups aren’t even enough) for a perfect one-to-one
          draw while keeping households apart. Pick how you want to handle it before drawing names.
        </p>
      </div>

      <div class="stack">
        <button
          class="btn btn--block choice-card"
          type="button"
          :disabled="busy"
          @click="emit('choose', 'double_gifts')"
        >
          <strong>Allow double gifts</strong>
          <span class="muted">
            Keep households apart. Someone may give or receive two gifts so everyone can still play.
          </span>
        </button>

        <button
          class="btn btn--secondary btn--block choice-card"
          type="button"
          :disabled="busy"
          @click="emit('choose', 'allow_within_groups')"
        >
          <strong>Allow matches within households</strong>
          <span class="muted">
            Keep one gift each. People in the same group may be assigned to each other if needed.
          </span>
        </button>
      </div>

      <div class="row">
        <button class="btn btn--ghost" type="button" :disabled="busy" @click="emit('cancel')">
          Go back
        </button>
      </div>
    </div>
  </div>
</template>
