import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db } from '../db/db'
import { buildEvents, computeRotation, upcoming, type RotationState } from '../logic/rotation'
import { computeSweetSpot, type SweetSpotState } from '../logic/sweetspot'
import { deloadPlan, isDeload, phaseForDate, type DeloadItem } from '../logic/phases'
import { currentFtp, latestWeight } from '../logic/stats'
import { buildSweetSpotWorkout } from '../logic/workouts'
import { addDays, todayISO } from '../lib/dates'
import type { BikeWorkout, BodyEntry, FtpEntry, GymTemplate, Phase, Session, Settings, SlotKey } from '../types'

export const useSettings = () => useLiveQuery(() => db.settings.get('app'), [])
export const useSessions = () => useLiveQuery(() => db.sessions.toArray(), []) ?? EMPTY_SESSIONS
export const usePhases = () => useLiveQuery(() => db.phases.orderBy('start').toArray(), []) ?? EMPTY_PHASES
export const useFtpEntries = () => useLiveQuery(() => db.ftpEntries.orderBy('date').toArray(), []) ?? EMPTY_FTP
export const useBodyEntries = () => useLiveQuery(() => db.bodyEntries.orderBy('date').toArray(), []) ?? EMPTY_BODY
export const useWorkouts = () => useLiveQuery(() => db.bikeWorkouts.toArray(), []) ?? EMPTY_WORKOUTS
export const useTemplates = () => useLiveQuery(() => db.gymTemplates.toArray(), []) ?? EMPTY_TEMPLATES
const useActions = () => useLiveQuery(() => db.rotationActions.toArray(), [])

const EMPTY_SESSIONS: Session[] = []
const EMPTY_PHASES: Phase[] = []
const EMPTY_FTP: FtpEntry[] = []
const EMPTY_BODY: BodyEntry[] = []
const EMPTY_WORKOUTS: BikeWorkout[] = []
const EMPTY_TEMPLATES: GymTemplate[] = []

export interface PlanInfo {
  settings: Settings
  rotation: RotationState
  next: SlotKey[]
  sweetSpot: SweetSpotState
  phase?: Phase
  deload?: DeloadItem[]
  ftp: number
  weight?: number
  sessions: Session[]
  workouts: BikeWorkout[]
  templates: GymTemplate[]
  phases: Phase[]
  workoutForSlot: (key: SlotKey) => BikeWorkout | undefined
  workoutByKey: (key: string) => BikeWorkout | undefined
}

/** Alles, was für die Planung (Heute, Eintragen) nötig ist. undefined, solange geladen wird. */
export function usePlan(date = todayISO()): PlanInfo | undefined {
  const settings = useSettings()
  const sessions = useLiveQuery(() => db.sessions.toArray(), [])
  const actions = useActions()
  // Alle Tabellen roh abfragen: erst wenn wirklich jede geladen ist, gilt der Plan als fertig.
  // (Mit leeren Fallbacks startete Eintragen sonst ohne Vorlagen – „Gym · 0 Übungen“.)
  const phases = useLiveQuery(() => db.phases.orderBy('start').toArray(), [])
  const ftpEntries = useLiveQuery(() => db.ftpEntries.orderBy('date').toArray(), [])
  const bodyEntries = useLiveQuery(() => db.bodyEntries.orderBy('date').toArray(), [])
  const workouts = useLiveQuery(() => db.bikeWorkouts.toArray(), [])
  const templates = useLiveQuery(() => db.gymTemplates.toArray(), [])

  return useMemo(() => {
    if (!settings || !sessions || !actions || !phases || !ftpEntries || !bodyEntries || !workouts || !templates) return undefined
    const computed = computeRotation(settings.rotationOrder, settings.rotationStart, buildEvents(sessions, actions))
    // Pause automatisch: kein Training gestern → die nächste Einheit folgt auf einen Ruhetag
    const yesterday = addDays(date, -1)
    const trainedYesterday = sessions.some((s) => s.date === yesterday && s.kind !== 'rest')
    const rotation = !trainedYesterday && computed.lastDone?.date !== date ? { ...computed, previous: 'rest' as const } : computed
    const next = upcoming(settings.rotationOrder, rotation, 9)
    const sweetSpot = computeSweetSpot(settings.sweetSpotInitialCompleted, sessions, settings.sweetSpotOverride)
    const phase = phaseForDate(phases, date)
    const nextGym = next.find((k) => k.startsWith('gym')) ?? 'gym1'
    const deload = phase && isDeload(phase) ? deloadPlan(phase, sessions, nextGym) : undefined
    const ftp = currentFtp(ftpEntries, date)?.ftp ?? 200
    const weight = latestWeight(bodyEntries, date)?.weight
    const workoutByKey = (key: string) => (key === 'sweetspot' ? buildSweetSpotWorkout(sweetSpot.nextStage) : workouts.find((w) => w.key === key))
    const workoutForSlot = (key: SlotKey) => (key === 'sweetspot' ? buildSweetSpotWorkout(sweetSpot.nextStage) : workouts.find((w) => w.key === key))
    return { settings, rotation, next, sweetSpot, phase, deload, ftp, weight, sessions, workouts, templates, phases, workoutForSlot, workoutByKey }
  }, [settings, sessions, actions, phases, ftpEntries, bodyEntries, workouts, templates, date])
}
