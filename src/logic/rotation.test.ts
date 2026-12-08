import { describe, expect, it } from 'vitest'
import type { RotationEvent, RotationStart, Session, SlotKey } from '../types'
import {
  DEFAULT_ORDER,
  applyEvent,
  buildEvents,
  computeRotation,
  findLegsBeforeSweetSpot,
  initialState,
  orderHasLegsBeforeSweetSpot,
  previewAction,
  upcoming,
} from './rotation'

const order = DEFAULT_ORDER
// Startdaten aus der Spezifikation: Gym 3 am 30.11. erledigt, als Nächstes Z2 60, dann Sweet Spot
const seedStart: RotationStart = { date: '2026-11-30', setAt: 1000, nextKey: 'sweetspot', queue: ['z2base'], lastDoneKey: 'gym3' }

let t = 2000
const ev = (date: string, type: RotationEvent['type'], slotKey?: SlotKey): RotationEvent => ({ date, createdAt: t++, type, slotKey })

const next = (events: RotationEvent[], start = seedStart, n = 6) => upcoming(order, computeRotation(order, start, events), n)

describe('Rotation – Grundlagen', () => {
  it('Startzustand: nächste Einheit Zone 2 Grundlage 60, danach Sweet Spot', () => {
    expect(next([])).toEqual(['z2base', 'sweetspot', 'gym1', 'z2long', 'gym2', 'z2base'])
  })

  it('läuft nach Einheit 6 wieder bei 1 los', () => {
    const start: RotationStart = { date: '2026-12-01', setAt: 0, nextKey: 'gym3', queue: [] }
    expect(next([ev('2026-12-02', 'done', 'gym3'), ev('2026-12-03', 'done', 'sweetspot')], start, 2)).toEqual(['gym1', 'z2long'])
  })

  it('nächste Einheit ergibt sich aus der zuletzt erledigten – egal an welchem Tag', () => {
    // Lange Pause zwischen den Einheiten ändert nichts
    expect(next([ev('2026-12-01', 'done', 'z2base'), ev('2026-12-20', 'done', 'sweetspot')], seedStart, 1)).toEqual(['gym1'])
  })

  it('außer der Reihe erledigte Einheit: es geht danach weiter', () => {
    const start: RotationStart = { date: '2026-12-01', setAt: 0, nextKey: 'gym1', queue: [] }
    expect(next([ev('2026-12-02', 'done', 'gym2')], start, 2)).toEqual(['z2base', 'gym3'])
  })

  it('ignoriert Einträge vor dem Rotationsstart', () => {
    expect(next([ev('2026-11-29', 'done', 'gym1')], seedStart, 1)).toEqual(['z2base'])
    // gleicher Tag, aber vor dem Setzen des Startzustands angelegt
    expect(next([{ date: '2026-11-30', createdAt: 500, type: 'done', slotKey: 'z2base' }], seedStart, 1)).toEqual(['z2base'])
    // gleicher Tag, danach angelegt → zählt
    expect(next([{ date: '2026-11-30', createdAt: 1500, type: 'done', slotKey: 'z2base' }], seedStart, 1)).toEqual(['sweetspot'])
  })

  it('sortiert nachgetragene Einheiten nach Datum', () => {
    const events = [ev('2026-12-03', 'done', 'sweetspot'), ev('2026-12-01', 'done', 'z2base')]
    expect(next(events, seedStart, 1)).toEqual(['gym1'])
  })
})

describe('Rotation – Überspringen, Tauschen, Pausetag', () => {
  it('Überspringen: die Einheit fällt aus, die folgende ist dran', () => {
    expect(next([ev('2026-12-01', 'skip', 'z2base')], seedStart, 3)).toEqual(['sweetspot', 'gym1', 'z2long'])
  })

  it('Überspringen in der regulären Reihenfolge', () => {
    const start: RotationStart = { date: '2026-12-01', setAt: 0, nextKey: 'gym1', queue: [] }
    expect(next([ev('2026-12-02', 'skip', 'gym1')], start, 2)).toEqual(['z2long', 'gym2'])
  })

  it('Tauschen: nächste und übernächste Einheit wechseln die Plätze', () => {
    const start: RotationStart = { date: '2026-12-01', setAt: 0, nextKey: 'gym1', queue: [] }
    expect(next([ev('2026-12-02', 'swap')], start, 4)).toEqual(['z2long', 'gym1', 'gym2', 'z2base'])
  })

  it('Tauschen und danach erledigen: die getauschte Einheit wird nachgeholt, dann regulär weiter', () => {
    const start: RotationStart = { date: '2026-12-01', setAt: 0, nextKey: 'gym1', queue: [] }
    const events = [ev('2026-12-02', 'swap'), ev('2026-12-02', 'done', 'z2long')]
    expect(next(events, start, 3)).toEqual(['gym1', 'gym2', 'z2base'])
    events.push(ev('2026-12-03', 'done', 'gym1'))
    expect(next(events, start, 2)).toEqual(['gym2', 'z2base'])
  })

  it('zweimal Tauschen hebt sich auf', () => {
    const start: RotationStart = { date: '2026-12-01', setAt: 0, nextKey: 'gym1', queue: [] }
    expect(next([ev('2026-12-02', 'swap'), ev('2026-12-02', 'swap')], start, 3)).toEqual(['gym1', 'z2long', 'gym2'])
  })

  it('Tauschen mit bestehender Warteschlange', () => {
    // Startzustand hat Z2 60 vorgezogen → Tauschen macht Sweet Spot zur nächsten Einheit
    expect(next([ev('2026-12-01', 'swap')], seedStart, 3)).toEqual(['sweetspot', 'z2base', 'gym1'])
  })

  it('Pausetag ändert die nächste Einheit nicht', () => {
    expect(next([ev('2026-12-01', 'rest'), ev('2026-12-02', 'rest')], seedStart, 2)).toEqual(['z2base', 'sweetspot'])
  })

  it('Pausetag zwischen zwei Einheiten', () => {
    const events = [ev('2026-12-01', 'done', 'z2base'), ev('2026-12-02', 'rest'), ev('2026-12-03', 'done', 'sweetspot')]
    expect(next(events, seedStart, 1)).toEqual(['gym1'])
  })
})

describe('Rotation – Ereignisse aus dem Tagebuch', () => {
  const s = (p: Partial<Session>): Session => ({ date: '2026-12-01', createdAt: t++, kind: 'bike', context: 'rotation', ...p })

  it('Entlastungs- und Zusatzeinheiten zählen nicht für die Rotation', () => {
    const sessions = [
      s({ kind: 'bike', context: 'deload', bike: { workoutName: 'Entlastung 45', workoutKey: 'deload45', durationMin: 45 } }),
      s({ kind: 'gym', context: 'extra' }),
    ]
    expect(next(buildEvents(sessions, []), seedStart, 1)).toEqual(['z2base'])
  })

  it('Rotationseinheiten, Pausetage und Aktionen werden zusammengeführt', () => {
    const sessions = [s({ date: '2026-12-01', slotKey: 'z2base' }), s({ date: '2026-12-02', kind: 'rest' })]
    const actions = [{ date: '2026-12-03', createdAt: t++, type: 'skip' as const, slotKey: 'sweetspot' as const }]
    const state = computeRotation(order, seedStart, buildEvents(sessions, actions))
    expect(upcoming(order, state, 1)).toEqual(['gym1'])
    expect(state.lastDone).toEqual({ key: 'z2base', date: '2026-12-01' })
  })
})

describe('Warnung „Beine vor Sweet Spot"', () => {
  it('erkennt Gym 1 oder Gym 2 direkt vor dem Sweet Spot', () => {
    expect(findLegsBeforeSweetSpot(['gym2', 'sweetspot'])).toEqual([{ index: 1, before: 'gym2' }])
    expect(findLegsBeforeSweetSpot(['gym1', 'sweetspot'])).toHaveLength(1)
    expect(findLegsBeforeSweetSpot(['gym3', 'sweetspot'])).toHaveLength(0)
    expect(findLegsBeforeSweetSpot(['z2base', 'sweetspot'])).toHaveLength(0)
  })

  it('berücksichtigt die zuletzt trainierte Einheit vor der Vorschau', () => {
    expect(findLegsBeforeSweetSpot(['sweetspot', 'gym1'], 'gym2')).toHaveLength(1)
    expect(findLegsBeforeSweetSpot(['sweetspot', 'gym1'], 'gym3')).toHaveLength(0)
  })

  it('ein Pausetag dazwischen entschärft die Warnung', () => {
    expect(findLegsBeforeSweetSpot(['sweetspot'], 'rest')).toHaveLength(0)
    const state = computeRotation(order, { date: '2026-12-01', setAt: 0, nextKey: 'sweetspot', queue: [] }, [ev('2026-12-02', 'done', 'gym2')])
    // gym2 außer der Reihe erledigt → danach z2base, kein Problem
    expect(state.previous).toBe('gym2')
    const withRest = applyEvent(order, state, ev('2026-12-03', 'rest'))
    expect(withRest.previous).toBe('rest')
  })

  it('warnt, wenn Tauschen ein Bein-Training vor den Sweet Spot schiebt', () => {
    // Gym 3 erledigt, Sweet Spot ist dran. Tausch mit Gym 1 → Gym 1 direkt vor Sweet Spot
    const state = initialState(order, { date: '2026-12-01', setAt: 0, nextKey: 'sweetspot', queue: [], lastDoneKey: 'gym3' })
    const res = previewAction(order, state, 'swap')
    expect(res.next.slice(0, 2)).toEqual(['gym1', 'sweetspot'])
    expect(res.warnings).toEqual([{ index: 1, before: 'gym1' }])
  })

  it('keine Warnung bei unkritischem Tausch', () => {
    const state = initialState(order, seedStart)
    expect(previewAction(order, state, 'swap').warnings).toHaveLength(0)
    expect(previewAction(order, state, 'skip').warnings).toHaveLength(0)
  })

  it('warnt beim Überspringen, wenn danach Beine direkt vor dem Sweet Spot liegen', () => {
    // Gym 2 zuletzt erledigt, Z2 60 und Gym 3 übersprungen wäre kritisch: hier Z2 60 → Gym 3 dran
    const state = initialState(order, { date: '2026-12-01', setAt: 0, nextKey: 'gym3', queue: [], lastDoneKey: 'gym2' })
    const res = previewAction(order, state, 'skip')
    expect(res.next[0]).toBe('sweetspot')
    expect(res.warnings).toEqual([{ index: 0, before: 'gym2' }])
  })

  it('prüft umsortierte Grundreihenfolgen (zyklisch)', () => {
    expect(orderHasLegsBeforeSweetSpot(DEFAULT_ORDER)).toBe(false)
    expect(orderHasLegsBeforeSweetSpot(['gym1', 'z2long', 'gym3', 'z2base', 'gym2', 'sweetspot'])).toBe(true)
    expect(orderHasLegsBeforeSweetSpot(['sweetspot', 'z2long', 'gym2', 'z2base', 'gym3', 'gym1'])).toBe(true)
  })
})

describe('Rotation – Kachel verschieben', () => {
  const order: SlotKey[] = ['gym1', 'z2long', 'gym2', 'z2base', 'gym3', 'sweetspot']
  const start: RotationStart = { date: '2026-12-01', setAt: 0, nextKey: 'gym3', queue: [] } as unknown as RotationStart
  it('verschiebt eine Einheit nach vorne, der Rest rückt nach', () => {
    const ev: RotationEvent = { date: '2026-12-02', createdAt: 1, type: 'move', from: 2, to: 0 }
    const s = computeRotation(order, start, [ev])
    expect(upcoming(order, s, 6)).toEqual(['gym1', 'gym3', 'sweetspot', 'z2long', 'gym2', 'z2base'])
  })
  it('nach dem Erledigen geht es mit der verschobenen Reihenfolge weiter', () => {
    const evs: RotationEvent[] = [
      { date: '2026-12-02', createdAt: 1, type: 'move', from: 0, to: 1 },
      { date: '2026-12-02', createdAt: 2, type: 'done', slotKey: 'sweetspot' },
    ]
    const s = computeRotation(order, start, evs)
    expect(upcoming(order, s, 3)).toEqual(['gym3', 'gym1', 'z2long'])
  })
})
