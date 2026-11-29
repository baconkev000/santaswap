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

/** True when this looks like a phone or tablet. */
export function isPhoneDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false

  const ua = navigator.userAgent || ''
  if (/Android|iPhone|iPod|iPad|Windows Phone|IEMobile|Opera Mini|Mobile/i.test(ua)) return true

  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  const narrow =
    typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 920px)').matches
  return coarsePointer && narrow
}

/** Native contact picker (Chrome / Chromium on Android, and a few other mobile browsers). */
export function canPickContacts(): boolean {
  return Boolean(getContactsManager())
}

/** Offer Add from contacts on phones/tablets, or wherever the native picker exists. */
export function shouldOfferContactPicker(): boolean {
  return canPickContacts() || isPhoneDevice()
}

export type ContactPickResult =
  | { status: 'selected'; contacts: ParticipantInput[] }
  | { status: 'cancelled' }
  | { status: 'unavailable'; message: string }

function preferPhone(numbers: string[]): string | undefined {
  if (!numbers.length) return undefined
  const ranked = [...numbers].sort((a, b) => {
    const score = (value: string) => {
      const upper = value.toUpperCase()
      if (/CELL|MOBILE|IPHONE|PREF/.test(upper)) return 0
      if (/HOME|WORK/.test(upper)) return 2
      return 1
    }
    return score(a) - score(b)
  })
  const raw = ranked[0] ?? numbers[0]!
  return raw
    .replace(/^TEL:/i, '')
    .replace(/^tel:/i, '')
    .replace(/[^\d+()\-\s.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function decodeQuotedPrintable(value: string): string {
  return value
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
}

function unfoldVCard(text: string): string {
  return text.replace(/\r\n|\r|\n/g, '\n').replace(/\n[ \t]/g, '')
}

function nameFromN(value: string): string {
  const [last = '', first = '', middle = ''] = value.split(';')
  return [first, middle, last].map((part) => part.trim()).filter(Boolean).join(' ')
}

/** Parse one or more vCards into name + phone pairs. */
export function parseVCardText(text: string): ParticipantInput[] {
  const unfolded = unfoldVCard(text)
  const chunks = unfolded.split(/BEGIN:VCARD/i).slice(1)
  const contacts: ParticipantInput[] = []

  for (const chunk of chunks) {
    const body = chunk.split(/END:VCARD/i)[0] ?? ''
    let displayName = ''
    const structuredName = { value: '' }
    const phones: string[] = []

    for (const rawLine of body.split('\n')) {
      const line = rawLine.trim()
      if (!line || line.startsWith('BEGIN:') || line.startsWith('END:')) continue

      const match = line.match(/^([^:;]+)((?:;[^:]*)*):(.*)$/)
      if (!match) continue

      const key = match[1]!.toUpperCase()
      const params = (match[2] ?? '').toUpperCase()
      let value = match[3] ?? ''
      if (params.includes('QUOTED-PRINTABLE')) value = decodeQuotedPrintable(value)
      value = value.trim()
      if (!value) continue

      if (key === 'FN') displayName = value
      else if (key === 'N') structuredName.value = nameFromN(value)
      else if (key === 'TEL') phones.push(`${params} ${value}`)
    }

    const phoneNumber = preferPhone(phones)
    if (!phoneNumber) continue
    contacts.push({
      name: displayName || structuredName.value || 'Unknown',
      phoneNumber,
    })
  }

  return contacts
}

function parseCsvText(text: string): ParticipantInput[] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\n|\r/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length < 2) return []

  const split = (line: string) => {
    const cells: string[] = []
    let current = ''
    let inQuotes = false
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]!
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"'
          i += 1
        } else {
          inQuotes = !inQuotes
        }
        continue
      }
      if (ch === ',' && !inQuotes) {
        cells.push(current.trim())
        current = ''
        continue
      }
      current += ch
    }
    cells.push(current.trim())
    return cells
  }

  const headers = split(lines[0]!).map((h) => h.toLowerCase())
  const nameIdx = headers.findIndex((h) =>
    /^(name|full name|display name)$/.test(h) || h === 'fn',
  )
  const firstIdx = headers.findIndex((h) => /first/.test(h))
  const lastIdx = headers.findIndex((h) => /last/.test(h))
  const phoneIdx = headers.findIndex((h) => /phone|mobile|tel|cell/.test(h))
  if (phoneIdx < 0) return []

  const contacts: ParticipantInput[] = []
  for (const line of lines.slice(1)) {
    const cells = split(line)
    const phoneNumber = (cells[phoneIdx] ?? '').trim()
    if (!phoneNumber) continue
    let name = nameIdx >= 0 ? (cells[nameIdx] ?? '').trim() : ''
    if (!name) {
      name = [cells[firstIdx] ?? '', cells[lastIdx] ?? ''].map((p) => p.trim()).filter(Boolean).join(' ')
    }
    contacts.push({ name: name || 'Unknown', phoneNumber })
  }
  return contacts
}

export async function importContactsFromFiles(files: ArrayLike<File>): Promise<ContactPickResult> {
  const list = Array.from(files)
  if (!list.length) return { status: 'cancelled' }

  const contacts: ParticipantInput[] = []
  for (const file of list) {
    const text = await file.text()
    const lower = file.name.toLowerCase()
    if (lower.endsWith('.csv') || file.type.includes('csv')) {
      contacts.push(...parseCsvText(text))
    } else {
      contacts.push(...parseVCardText(text))
    }
  }

  if (!contacts.length) {
    return {
      status: 'unavailable',
      message:
        'No phone numbers found in that file. Share a contact as a .vcf card (or a CSV with Name and Phone), then try again.',
    }
  }

  return { status: 'selected', contacts }
}

/**
 * Opens the native device contact picker when the browser supports it
 * (Chrome / Samsung Internet / similar on Android).
 */
export async function pickContactsNative(multiple = true): Promise<ContactPickResult> {
  const manager = getContactsManager()
  if (!manager) {
    return {
      status: 'unavailable',
      message: 'Native contact picking isn’t available in this browser.',
    }
  }

  try {
    const available = await manager.getProperties()
    const properties = ['name', 'tel'].filter((property) => available.includes(property))
    if (!properties.includes('tel')) {
      return {
        status: 'unavailable',
        message: 'This browser can’t share phone numbers from contacts.',
      }
    }

    const selected = await manager.select(properties, { multiple })
    if (!selected.length) return { status: 'cancelled' }

    const contacts: ParticipantInput[] = []
    for (const contact of selected) {
      const name = (contact.name ?? []).map((value) => value.trim()).find(Boolean) || 'Unknown'
      const phoneNumber = preferPhone(contact.tel ?? [])
      if (!phoneNumber) continue
      contacts.push({ name, phoneNumber })
    }

    if (!contacts.length) {
      return {
        status: 'unavailable',
        message: 'Those contacts didn’t have a phone number. Try another contact or add them manually.',
      }
    }

    return { status: 'selected', contacts }
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : ''
    if (message.includes('abort') || message.includes('cancel')) return { status: 'cancelled' }
    return {
      status: 'unavailable',
      message: 'Couldn’t open your contacts. You can still choose a shared contact card (.vcf).',
    }
  }
}

/** @deprecated Prefer pickContactsNative + importContactsFromFiles from the UI. */
export async function pickContacts(multiple = true): Promise<ContactPickResult> {
  return pickContactsNative(multiple)
}
