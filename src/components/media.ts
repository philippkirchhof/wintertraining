import type { SlotKey } from '../types'
import type { Tone } from './ui'

/** Farbe, Lichtton und Kürzel je Einheit (Designsystem „Tiefe“) */
export interface UnitMedia {
  /** Farbe der Einheit (CSS-Variable) für Kürzel und Akzente */
  color: string
  /** Farbe des Polarlichts hinter der Überschrift */
  tone: Tone
  /** Kurzer Typ für Unterzeilen */
  type: string
  /** Kürzel im Rotationsband, damit der Typ nicht nur an der Farbe hängt */
  code: string
}

export const UNIT_MEDIA: Record<SlotKey, UnitMedia> = {
  gym1: { color: 'var(--gym1)', tone: 'gym', type: 'Gym, Arme und Beine', code: 'Li' },
  gym2: { color: 'var(--gym2)', tone: 'gym', type: 'Gym, Ganzkörper', code: 'GK' },
  gym3: { color: 'var(--gym3)', tone: 'gym', type: 'Gym ohne Beine', code: 'To' },
  z2base: { color: 'var(--z2)', tone: 'easy', type: 'Rad, locker', code: 'Z2' },
  z2long: { color: 'var(--long)', tone: 'long', type: 'Rad, lang', code: 'L' },
  sweetspot: { color: 'var(--effort)', tone: 'hard', type: 'Rad, hart', code: 'SS' },
}

export const unitColor = (k: SlotKey) => UNIT_MEDIA[k].color

/** Große Überschrift je Einheit (Heute und Eintragen) */
export const HERO_TITLE: Record<SlotKey, string> = {
  gym1: 'Limbs',
  gym2: 'Ganzkörper',
  gym3: 'Torso',
  z2base: 'Zone 2',
  z2long: 'Z2 Lang',
  sweetspot: 'Sweet Spot',
}

/** Lichtton für Einträge ohne Rotationsplatz */
export const toneForKind = (kind?: string): Tone => (kind === 'gym' ? 'gym' : kind === 'bike' ? 'easy' : 'calm')

/** Für Recharts (SVG-Attribute lesen keine CSS-Variablen) */
export const UNIT_HEX = { z2: '#12a9b8', long: '#17c27f', effort: '#ff4d3a', gym: '#ff7a2f', mint: '#17c27f' } as const
