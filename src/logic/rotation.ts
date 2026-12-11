import type { RotationEvent, RotationSlot, RotationStart, Session, SlotKey, RotationActionRecord } from '../types'

export const DEFAULT_ORDER: SlotKey[] = ['gym1', 'z2long', 'gym2', 'z2base', 'gym3', 'sweetspot']

export const ROTATION_SLOTS: Record<SlotKey, RotationSlot> = {
  gym1: {
    key: 'gym1',
    name: 'Limbs – Arme und Beine',
    shortName: 'Limbs',
    kind: 'gym',
    intensity: 'gym',
    legs: true,
    templateKey: 'gym1',
    defaultDurationMin: 60,
    description: 'Bizeps, Trizeps, Hackenschmidt, Hip Thrust, Beinbeuger, Beinstrecker, Waden + Core',
  },
  z2long: {
    key: 'z2long',
    name: 'Zone 2 Lang (105 min)',
    shortName: 'Z2 Lang',
    kind: 'bike',
    intensity: 'easy',
    legs: false,
    workoutKey: 'z2long',
    description: 'Lange Grundlage, 62–70 % FTP im Wechsel 15/10/5 min',
  },
  gym2: {
    key: 'gym2',
    name: 'Ganzkörper',
    shortName: 'Ganzkörper',
    kind: 'gym',
    intensity: 'gym',
    legs: true,
    templateKey: 'gym2',
    defaultDurationMin: 55,
    description: 'Split Squat, RDL, Bankdrücken, Klimmzüge, Schulterdrücken + Core',
  },
  z2base: {
    key: 'z2base',
    name: 'Zone 2 Grundlage 60',
    shortName: 'Z2 60',
    kind: 'bike',
    intensity: 'easy',
    legs: false,
    workoutKey: 'z2base',
    description: '4 × (9 min @ 90 rpm + 1 min @ 105 rpm) bei 65 % FTP',
  },
  gym3: {
    key: 'gym3',
    name: 'Torso – Oberkörper + Core',
    shortName: 'Torso',
    kind: 'gym',
    intensity: 'gym',
    legs: false,
    templateKey: 'gym3',
    defaultDurationMin: 60,
    description: 'Brustpresse schräg, T-Bar Rudern, Latzug, Seitheben, Butterfly + Core',
  },
  sweetspot: {
    key: 'sweetspot',
    name: 'Sweet Spot',
    shortName: 'Sweet Spot',
    kind: 'bike',
    intensity: 'hard',
    legs: false,
    workoutKey: 'sweetspot',
    description: 'Intervalle bei 88–90 % FTP, Stufe steigt pro Durchlauf',
  },
}

/** Interner Rotationszustand */
export interface RotationState {
  /** Index in `order` der nächsten regulären Einheit */
  pointer: number
  /** Vorgezogene/getauschte Einheiten vor der regulären Reihenfolge */
  queue: SlotKey[]
  /** Letzte tatsächlich trainierte Einheit (für die Beine-Warnung); 'rest' = Pausetag dazwischen */
  previous: SlotKey | 'rest' | null
  lastDone: { key: SlotKey; date: string } | null
}

export function initialState(order: SlotKey[], start: RotationStart): RotationState {
  const pointer = order.indexOf(start.nextKey)
  return {
    pointer: pointer < 0 ? 0 : pointer,
    queue: start.queue.filter((k) => order.includes(k)),
    previous: start.lastDoneKey ?? null,
    lastDone: start.lastDoneKey ? { key: start.lastDoneKey, date: start.date } : null,
  }
}

/** Die nächsten `n` Einheiten ab dem aktuellen Zustand */
export function upcoming(order: SlotKey[], state: RotationState, n = 6): SlotKey[] {
  const out: SlotKey[] = [...state.queue]
  let p = state.pointer
  while (out.length < n) {
    out.push(order[p % order.length])
    p++
  }
  return out.slice(0, n)
}

function wrap(i: number, len: number) {
  return ((i % len) + len) % len
}

/** Einheit erledigt oder übersprungen → Rotation geht weiter */
function advance(order: SlotKey[], state: RotationState, key: SlotKey): RotationState {
  const idxInQueue = state.queue.indexOf(key)
  if (idxInQueue >= 0) {
    // Einheiten davor gelten als übersprungen (Kachel weiter hinten gewählt)
    return { ...state, queue: state.queue.slice(idxInQueue + 1) }
  }
  const idx = order.indexOf(key)
  if (idx < 0) return state
  // Die nächste Einheit ergibt sich aus der zuletzt erledigten.
  return { ...state, pointer: wrap(idx + 1, order.length), queue: [] }
}

/** Die nächste Einheit mit der übernächsten tauschen */
function swapNext(order: SlotKey[], state: RotationState): RotationState {
  const q = [...state.queue]
  let pointer = state.pointer
  while (q.length < 2) {
    q.push(order[pointer % order.length])
    pointer = wrap(pointer + 1, order.length)
  }
  ;[q[0], q[1]] = [q[1], q[0]]
  return { ...state, queue: q, pointer }
}

/** Eine Einheit der Vorschau von Position `from` nach `to` verschieben (Kachel ziehen) */
export function moveUpcoming(order: SlotKey[], state: RotationState, from: number, to: number): RotationState {
  if (from === to || from < 0 || to < 0) return state
  const q = [...state.queue]
  let pointer = state.pointer
  while (q.length <= Math.max(from, to)) {
    q.push(order[pointer % order.length])
    pointer = wrap(pointer + 1, order.length)
  }
  const [k] = q.splice(from, 1)
  q.splice(to, 0, k)
  return { ...state, queue: q, pointer }
}

export function applyEvent(order: SlotKey[], state: RotationState, ev: RotationEvent): RotationState {
  switch (ev.type) {
    case 'done':
      if (!ev.slotKey) return { ...state, previous: null }
      return {
        ...advance(order, state, ev.slotKey),
        previous: ev.slotKey,
        lastDone: { key: ev.slotKey, date: ev.date },
      }
    case 'skip':
      return ev.slotKey ? advance(order, state, ev.slotKey) : state
    case 'swap':
      return swapNext(order, state)
    case 'move':
      return moveUpcoming(order, state, ev.from ?? 0, ev.to ?? 0)
    case 'rest':
      return { ...state, previous: 'rest' }
  }
}

function eventAfterStart(ev: RotationEvent, start: RotationStart) {
  return ev.date > start.date || (ev.date === start.date && ev.createdAt > start.setAt)
}

export function sortEvents<T extends { date: string; createdAt: number }>(events: T[]): T[] {
  return [...events].sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1))
}

export function computeRotation(order: SlotKey[], start: RotationStart, events: RotationEvent[]): RotationState {
  let state = initialState(order, start)
  for (const ev of sortEvents(events.filter((e) => eventAfterStart(e, start)))) {
    state = applyEvent(order, state, ev)
  }
  return state
}

/** Baut die Rotations-Ereignisliste aus Tagebuch + manuellen Aktionen */
export function buildEvents(sessions: Session[], actions: RotationActionRecord[]): RotationEvent[] {
  const events: RotationEvent[] = []
  for (const s of sessions) {
    if (s.kind === 'rest') {
      events.push({ date: s.date, createdAt: s.createdAt, type: 'rest' })
    } else if (s.context === 'rotation' && s.slotKey) {
      events.push({ date: s.date, createdAt: s.createdAt, type: 'done', slotKey: s.slotKey })
    } else {
      // Zusatz-/Entlastungseinheit: zählt nicht für die Rotation, ist aber Training am Vortag
      events.push({ date: s.date, createdAt: s.createdAt, type: 'done' })
    }
  }
  for (const a of actions) {
    events.push({ date: a.date, createdAt: a.createdAt, type: a.type, slotKey: a.slotKey, from: a.from, to: a.to })
  }
  return events
}

// ---------------------------------------------------------------- Warnung „Beine vor Sweet Spot"

export interface LegsWarning {
  /** Index in der geprüften Folge, an dem der Sweet Spot steht */
  index: number
  before: SlotKey
}

/**
 * Prüft eine Folge von Einheiten: Vor dem Sweet Spot darf nie Gym 1 oder Gym 2 liegen.
 * `previous` ist die zuletzt trainierte Einheit vor der Folge ('rest' = Pausetag dazwischen).
 */
export function findLegsBeforeSweetSpot(seq: SlotKey[], previous: SlotKey | 'rest' | null = null): LegsWarning[] {
  const warnings: LegsWarning[] = []
  seq.forEach((key, i) => {
    if (key !== 'sweetspot') return
    const before = i === 0 ? previous : seq[i - 1]
    if (before && before !== 'rest' && ROTATION_SLOTS[before].legs) warnings.push({ index: i, before })
  })
  return warnings
}

/** Prüft eine (zyklische) Grundreihenfolge, z. B. beim Umsortieren in den Einstellungen */
export function orderHasLegsBeforeSweetSpot(order: SlotKey[]): boolean {
  return order.some((k, i) => k === 'sweetspot' && ROTATION_SLOTS[order[wrap(i - 1, order.length)]].legs)
}

/** Was passiert, wenn ich jetzt tausche/überspringe? → Warnungen für die neue Vorschau */
export function previewAction(order: SlotKey[], state: RotationState, action: 'swap' | 'skip', n = 6): { next: SlotKey[]; warnings: LegsWarning[] } {
  const current = upcoming(order, state, 1)[0]
  const ev: RotationEvent = { date: '', createdAt: 0, type: action, slotKey: current }
  const nextState = applyEvent(order, state, ev)
  const next = upcoming(order, nextState, n)
  return { next, warnings: findLegsBeforeSweetSpot(next, state.previous) }
}
