import type { SlotKey } from '../types'
import { ROTATION_SLOTS } from '../logic/rotation'

export const INTENSITY_LABEL = { gym: 'Gym', easy: 'Rad, locker', hard: 'Rad, hart' } as const

export function slotColor(key: SlotKey): 'purple' | 'blue' | 'orange' {
  const i = ROTATION_SLOTS[key].intensity
  return i === 'gym' ? 'purple' : i === 'easy' ? 'blue' : 'orange'
}

export function slotTypeLabel(key: SlotKey): string {
  const s = ROTATION_SLOTS[key]
  if (s.kind === 'gym') return s.legs ? 'Gym (mit Beinen)' : 'Gym (ohne Beine)'
  return INTENSITY_LABEL[s.intensity]
}

export const dotColor = {
  gym: 'bg-purple-500',
  bike: 'bg-sky-500',
  hard: 'bg-orange-500',
  rest: 'bg-slate-400',
} as const
