import type { ParticipantInput } from '@/utils/exchangeRules'

type ContactInfo = {
  name?: string[]
  tel?: string[]
}

type ContactsManager = {
  getProperties: () => Promise<string[]>
  select: (
    properties: string[],
    options?: { multiple?: boolean },
  ) => Promise<ContactInfo[]>
}

function getContactsManager(): ContactsManager | null {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null
  if (!window.isSecureContext) return null
  const nav = navigator as Navigator & { contacts?: ContactsManager }
  if (!('contacts' in navigator) || !nav.contacts) return null
  if (typeof nav.contacts.select !== 'function') return null
  return nav.contacts
}

/** True when this looks like a phone (touch + narrow viewport or mobile UA). */
export function isPhoneDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false

  const ua = navigator.userAgent || ''
  if (/Android.+Mobile|iPhone|iPod|Windows Phone|IEMobile|Opera Mini/i.test(ua)) return true

  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  const narrow =
    typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 820px)').matches
  return coarsePointer && narrow
}

/** True when the browser can open the system contact picker (mainly Chrome on Android). */
export function canPickContacts(): boolean {
  return Boolean(getContactsManager())
}

/** Show the Add from contacts control on phones, or wherever the picker API exists. */
export function shouldOfferContactPicker(): boolean {
  return canPickContacts() || isPhoneDevice()
}

export type ContactPickResult =
  | { status: 'selected'; contacts: ParticipantInput[] }
  | { status: 'cancelled' }
  | { status: 'unavailable'; message: string }

/**
 * Opens the device contact picker when supported.
 * Requires a user gesture and HTTPS. Only the contacts the user chooses are shared.
 */
export async function pickContacts(multiple = true): Promise<ContactPickResult> {
  const manager = getContactsManager()
  if (!manager) {
    return {
      status: 'unavailable',
      message: isPhoneDevice()
        ? 'Contact picking works in Chrome on Android. On this phone, add people with their name and number below.'
        : 'Contact picking isn’t available in this browser. Add people with their name and number below.',
    }
  }

  try {
    const available = await manager.getProperties()
    const properties = ['name', 'tel'].filter((property) => available.includes(property))
    if (!properties.includes('tel')) {
      return {
        status: 'unavailable',
        message: 'This browser can’t share phone numbers from contacts. Add people manually instead.',
      }
    }

    const selected = await manager.select(properties, { multiple })
    if (!selected.length) return { status: 'cancelled' }

    const contacts: ParticipantInput[] = []
    for (const contact of selected) {
      const name = (contact.name ?? []).map((value) => value.trim()).find(Boolean) || 'Unknown'
      const phoneNumber = (contact.tel ?? []).map((value) => value.trim()).find(Boolean)
      if (!phoneNumber) continue
      contacts.push({ name, phoneNumber })
    }

    if (!contacts.length) {
      return {
        status: 'unavailable',
        message: 'Those contacts didn’t have a phone number. Add them manually instead.',
      }
    }

    return { status: 'selected', contacts }
  } catch (error) {
    // User dismissed the picker, or the browser blocked it.
    const message = error instanceof Error ? error.message.toLowerCase() : ''
    if (message.includes('abort') || message.includes('cancel')) return { status: 'cancelled' }
    return {
      status: 'unavailable',
      message:
        'Couldn’t open your contacts. Try Chrome on Android, or add people with their name and number below.',
    }
  }
}
