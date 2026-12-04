import type { Session } from '../types'
import { ROTATION_SLOTS } from '../logic/rotation'
import { stageLabel } from '../logic/sweetspot'
import { volume } from '../logic/gym'

export function sessionTitle(s: Session): string {
  if (s.kind === 'rest') return 'Pausetag'
  if (s.kind === 'gym') return s.gym?.templateName ?? (s.slotKey ? ROTATION_SLOTS[s.slotKey].name : 'Gym')
  if (s.sweetSpot) return `Sweet Spot ${stageLabel(s.sweetSpot.stage)}`
  return s.bike?.workoutName ?? (s.slotKey ? ROTATION_SLOTS[s.slotKey].name : 'Rad')
}

export function sessionSubtitle(s: Session): string {
  if (s.kind === 'rest') return s.note ?? ''
  if (s.kind === 'bike' && s.bike) {
    const b = s.bike
    return [
      `${b.durationMin} min`,
      b.distanceKm ? `${b.distanceKm.toLocaleString('de-DE')} km` : '',
      b.avgPower ? `Ø ${b.avgPower} W` : '',
      b.avgHr ? `Ø ${b.avgHr} bpm` : '',
      b.parts?.length ? '2 Teile' : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }
  if (s.kind === 'gym' && s.gym) {
    const sets = s.gym.exercises.reduce((n, e) => n + e.sets.length, 0)
    const vol = s.gym.exercises.reduce((n, e) => n + volume(e.sets), 0)
    const core = s.gym.core.filter((c) => c.done).length
    return `${s.gym.exercises.length} Übungen · ${sets} Sätze · ${Math.round(vol).toLocaleString('de-DE')} kg Volumen${core ? ` · Core ${core}/${s.gym.core.length}` : ''}`
  }
  return ''
}

export function sessionDot(s: Session): string {
  if (s.kind === 'rest') return 'bg-slate-400'
  if (s.kind === 'gym') return 'bg-lift'
  if (s.slotKey === 'sweetspot' || s.sweetSpot || s.bike?.workoutKey === 'ramp') return 'bg-run-black'
  if (s.slotKey === 'z2long') return 'bg-run-red'
  return 'bg-run-blue'
}

export function contextLabel(s: Session): string | null {
  if (s.context === 'deload') return 'Entlastung'
  if (s.context === 'extra' && s.kind !== 'rest') return 'Zusatz'
  return null
}
