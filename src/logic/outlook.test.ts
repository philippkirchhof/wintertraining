import { describe, expect, it } from 'vitest'
import { buildOutlook } from './outlook'
import type { Phase, SlotKey } from '../types'

const phases: Phase[] = [
  { name: 'Grundlage B', start: '2026-11-23', end: '2026-12-13', kind: 'base', includesTest: false },
  { name: 'Entlastung + Ramp-Test', start: '2026-12-14', end: '2026-12-20', kind: 'deload', includesTest: true },
  { name: 'Ferien', start: '2026-12-21', end: '2027-01-10', kind: 'holiday', includesTest: false },
] as Phase[]
const order: SlotKey[] = ['gym1', 'z2long', 'gym2', 'z2base', 'gym3', 'sweetspot']

describe('buildOutlook', () => {
  const o = buildOutlook({ today: '2026-12-08', days: 14, phases, next: ['gym3', 'sweetspot', 'gym1', 'z2long', 'gym2', 'z2base'], order })
  it('beginnt heute mit der nächsten Einheit', () => {
    expect(o[0]).toMatchObject({ kind: 'unit', slot: 'gym3' })
  })
  it('hat genau einen FTP-Test in der Entlastungswoche', () => {
    const ftp = o.filter((d) => d.kind === 'ftp')
    expect(ftp).toHaveLength(1)
    expect(ftp[0].date >= '2026-12-14' && ftp[0].date <= '2026-12-20').toBe(true)
  })
  it('lässt Ferien frei', () => {
    expect(o[13]).toMatchObject({ kind: 'holiday' })
  })
  it('reiht die Rotation in Reihenfolge auf', () => {
    const units = o.filter((d) => d.kind === 'unit').map((d) => (d.kind === 'unit' ? d.slot : null))
    expect(units.slice(0, 3)).toEqual(['gym3', 'sweetspot', 'gym1'])
  })
})
