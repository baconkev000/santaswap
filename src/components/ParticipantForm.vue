<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  canPickContacts,
  importContactsFromFiles,
  pickContactsNative,
  shouldOfferContactPicker,
} from '@/utils/contacts'
import type { ParticipantInput } from '@/utils/exchangeRules'

const props = withDefaults(
  defineProps<{
    idPrefix: string
    submitLabel: string
    initial?: ParticipantInput
    error?: string
    busy?: boolean
    cancellable?: boolean
    /** When true, contact picker can return several people at once. */
    allowMultipleContacts?: boolean
  }>(),
  {
    initial: () => ({ name: '', phoneNumber: '' }),
    error: '',
    busy: false,
    cancellable: false,
    allowMultipleContacts: true,
  },
)

const emit = defineEmits<{
  submit: [ParticipantInput]
  contacts: [ParticipantInput[]]
  cancel: []
}>()

const name = ref(props.initial.name)
const phoneNumber = ref(props.initial.phoneNumber)
const offerContacts = ref(false)
const nativePicker = ref(false)
const picking = ref(false)
const pickError = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

const showContactsButton = computed(() => offerContacts.value && !props.cancellable)

const contactsHint = computed(() =>
  nativePicker.value
    ? 'Pick people from your contacts. SantaSwap only gets the ones you choose.'
    : 'Safari, Firefox, and some phones can’t open the full contacts list in a browser. Share a contact as a .vcf card (Contacts → Share Contact → Save to Files), then choose it here.',
)

onMounted(() => {
  offerContacts.value = shouldOfferContactPicker()
  nativePicker.value = canPickContacts()
})

function reset() {
  name.value = ''
  phoneNumber.value = ''
  pickError.value = ''
}

function applyContacts(contacts: ParticipantInput[]) {
  emit('contacts', contacts)
  reset()
}

async function addFromContacts() {
  pickError.value = ''
  picking.value = true
  try {
    if (canPickContacts()) {
      const result = await pickContactsNative(props.allowMultipleContacts)
      if (result.status === 'cancelled') return
      if (result.status === 'unavailable') {
        // Fall through to contact-card import so Safari / Firefox still work.
        pickError.value = ''
        fileInput.value?.click()
        return
      }
      applyContacts(result.contacts)
      return
    }

    fileInput.value?.click()
  } finally {
    picking.value = false
  }
}

async function onContactFilesSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const files = input.files
  input.value = ''
  if (!files?.length) return

  picking.value = true
  pickError.value = ''
  try {
    const result = await importContactsFromFiles(files)
    if (result.status === 'cancelled') return
    if (result.status === 'unavailable') {
      pickError.value = result.message
      return
    }
    applyContacts(result.contacts)
  } catch {
    pickError.value = 'Couldn’t read that contact file. Try a .vcf contact card, or add them manually.'
  } finally {
    picking.value = false
  }
}

defineExpose({ reset })
</script>

<template>
  <form class="stack" novalidate @submit.prevent="emit('submit', { name, phoneNumber })">
    <div v-if="showContactsButton" class="stack" style="gap: 0.5rem">
      <button
        class="btn btn--secondary btn--block"
        type="button"
        :disabled="busy || picking"
        @click="addFromContacts"
      >
        {{ picking ? 'Opening contacts…' : 'Add from contacts' }}
      </button>
      <input
        ref="fileInput"
        class="sr-only"
        type="file"
        accept=".vcf,.vcard,text/vcard,text/x-vcard,.csv,text/csv"
        :multiple="allowMultipleContacts"
        tabindex="-1"
        aria-hidden="true"
        @change="onContactFilesSelected"
      />
      <p class="field__hint">{{ contactsHint }}</p>
      <p class="muted" style="margin: 0">Or enter someone manually:</p>
    </div>

    <div class="field-grid field-grid--2">
      <div class="field">
        <label :for="`${idPrefix}-name`">Name</label>
        <input :id="`${idPrefix}-name`" v-model="name" class="input" type="text" maxlength="80" autocomplete="off" />
      </div>
      <div class="field">
        <label :for="`${idPrefix}-phone`">Mobile number</label>
        <input
          :id="`${idPrefix}-phone`"
          v-model="phoneNumber"
          class="input"
          type="tel"
          inputmode="tel"
          autocomplete="off"
          placeholder="(555) 123-4567"
        />
      </div>
    </div>
    <p v-if="error || pickError" class="alert alert--error" role="alert">{{ error || pickError }}</p>
    <div class="row">
      <button class="btn btn--secondary btn--small" type="submit" :disabled="busy || picking">
        {{ submitLabel }}
      </button>
      <button v-if="cancellable" class="btn btn--ghost btn--small" type="button" @click="emit('cancel')">
        Cancel
      </button>
    </div>
  </form>
</template>
