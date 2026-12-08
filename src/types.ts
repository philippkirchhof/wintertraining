// Zentrale Datenmodelle der Wintertraining-App.
// Datumsangaben sind lokale Kalendertage im Format "YYYY-MM-DD" (ISODate),
// Zeitstempel (createdAt etc.) sind Millisekunden seit Epoch.

export type ISODate = string

// ---------------------------------------------------------------- Rotation

export type SlotKey = 'gym1' | 'z2long' | 'gym2' | 'z2base' | 'gym3' | 'sweetspot'

export type SlotKind = 'gym' | 'bike'
export type SlotIntensity = 'gym' | 'easy' | 'hard'

export interface RotationSlot {
  key: SlotKey
  name: string
  shortName: string
  kind: SlotKind
  intensity: SlotIntensity
  /** Gym-Einheit mit Beintraining (darf nicht direkt vor dem Sweet Spot liegen) */
  legs: boolean
  description: string
  /** Verknüpfte Gym-Vorlage (gymTemplates.key) */
  templateKey?: SlotKey
  /** Verknüpftes Rad-Workout (bikeWorkouts.key) */
  workoutKey?: string
  /** Richtwert für Gym-Einheiten in Minuten */
  defaultDurationMin?: number
}

/** Startzustand der Rotation, frei setzbar in den Einstellungen */
export interface RotationStart {
  /** Ab diesem Tag zählen Einträge für die Rotation */
  date: ISODate
  /** Zeitpunkt, zu dem der Startzustand gesetzt wurde (für Einträge am selben Tag) */
  setAt: number
  /** Nächste Einheit der regulären Reihenfolge */
  nextKey: SlotKey
  /** Vorgezogene/getauschte Einheiten, die vor `nextKey` drankommen */
  queue: SlotKey[]
  /** Zuletzt erledigte Einheit (für die Beine-vor-Sweet-Spot-Prüfung) */
  lastDoneKey?: SlotKey
}

export type RotationEventType = 'done' | 'skip' | 'swap' | 'move' | 'rest'

export interface RotationEvent {
  date: ISODate
  createdAt: number
  type: RotationEventType
  slotKey?: SlotKey
  /** Nur bei 'move': Position in der Vorschau vorher → nachher (0 = nächste Einheit) */
  from?: number
  to?: number
}

/** Manuell gespeicherte Rotations-Aktionen (Überspringen/Tauschen). Erledigt + Pausetag kommen aus `sessions`. */
export interface RotationActionRecord {
  id?: number
  date: ISODate
  createdAt: number
  type: 'skip' | 'swap' | 'move'
  slotKey?: SlotKey
  from?: number
  to?: number
}

// ---------------------------------------------------------------- Sweet Spot

export interface SweetSpotStage {
  sets: number
  minutes: number
  /** Anteil der FTP, z. B. 0.88 */
  pct: number
}

export interface SweetSpotOverride {
  /** Anzahl abgehakter Stufen (0 = Start bei Stufe 1) */
  completedCount: number
  date: ISODate
  setAt: number
}

// ---------------------------------------------------------------- Phasen

export type PhaseKind = 'base' | 'build' | 'deload' | 'holiday'

export interface Phase {
  id?: number
  name: string
  start: ISODate
  end: ISODate
  kind: PhaseKind
  /** Leistungstest (Ramp) in dieser Phase geplant */
  includesTest: boolean
}

// ---------------------------------------------------------------- Rad-Workouts

export type BlockType = 'warmup' | 'cooldown' | 'ramp' | 'steady' | 'intervals' | 'free'

export interface WorkoutBlock {
  type: BlockType
  /** Dauer in Sekunden (bei intervals: wird aus on/off × repeat berechnet) */
  durationSec: number
  /** Leistung als Anteil der FTP (steady) bzw. Startwert (warmup/cooldown/ramp) */
  power?: number
  /** Endwert bei warmup/cooldown/ramp */
  powerHigh?: number
  /** Alternative absolute Leistung in Watt (z. B. Ramp-Test). Wird beim Export in % FTP umgerechnet. */
  watts?: number
  cadence?: number
  // Intervalle
  repeat?: number
  onSec?: number
  offSec?: number
  onPower?: number
  offPower?: number
  cadenceRest?: number
}

export interface BikeWorkout {
  id?: number
  /** Stabile Kennung für eingebaute Workouts (z. B. 'z2base') */
  key?: string
  name: string
  description: string
  blocks: WorkoutBlock[]
  builtin?: boolean
}

// ---------------------------------------------------------------- Gym

export type MuscleGroup = 'beine' | 'po' | 'beinbeuger' | 'waden' | 'brust' | 'ruecken' | 'schultern' | 'bizeps' | 'trizeps' | 'nacken' | 'core'

export interface TemplateExercise {
  id: string
  name: string
  sets: number
  repMin: number
  repMax: number
  /** Wiederholungen pro Seite */
  perSide?: boolean
  muscles: MuscleGroup[]
  alternatives: string[]
  optional?: boolean
  /** Supersatz-Gruppe (gleicher Wert = Supersatz) */
  superset?: string
}

export interface CoreItem {
  id: string
  name: string
  mode: 'time' | 'reps'
  /** Zielwert: Sekunden oder Wiederholungen */
  target: number
  sets: number
}

export interface GymTemplate {
  id?: number
  key: SlotKey | string
  name: string
  exercises: TemplateExercise[]
  coreName: string
  core: CoreItem[]
}

// ---------------------------------------------------------------- Einheiten (Tagebuch)

export type SessionKind = 'bike' | 'gym' | 'rest'
/** rotation = zählt für die 6er-Rotation, deload = Entlastungswoche, extra = Zusatzeinheit */
export type SessionContext = 'rotation' | 'deload' | 'extra'

export interface BikePart {
  durationMin: number
  distanceKm?: number
  avgPower?: number
  avgHr?: number
  maxHr?: number
  kcal?: number
  elevationM?: number
}

export interface BikeData {
  workoutKey?: string
  workoutName: string
  durationMin: number
  distanceKm?: number
  avgPower?: number
  avgHr?: number
  maxHr?: number
  kcal?: number
  elevationM?: number
  /** Gefahren in mehreren Teilen (Einzelwerte) */
  parts?: BikePart[]
  /** Ramp-Test: beste Minute in Watt */
  rampBestMinute?: number
}

export interface LoggedSet {
  weight: number
  reps: number
  rir?: number
}

export interface LoggedExercise {
  /** Stabiler Name der Übung (für Verlauf/Platzhalter) */
  name: string
  templateExerciseId?: string
  /** Ursprünglicher Name, wenn durch eine Alternative ersetzt */
  replacedFrom?: string
  muscles: MuscleGroup[]
  sets: LoggedSet[]
  note?: string
}

export interface LoggedCore {
  itemId: string
  name: string
  mode: 'time' | 'reps'
  done: boolean
  value?: number
}

export interface GymData {
  templateKey: string
  templateName: string
  exercises: LoggedExercise[]
  core: LoggedCore[]
  durationMin?: number
  /** Entlastungswoche: nur 2 Sätze */
  deload?: boolean
}

export interface SessionSweetSpot {
  /** Index der Stufe (0–7) */
  stage: number
  /** Stufe geschafft → abhaken; false = Stufe wiederholen */
  completed: boolean
}

export interface Session {
  id?: number
  date: ISODate
  createdAt: number
  kind: SessionKind
  context: SessionContext
  slotKey?: SlotKey
  feeling?: number
  note?: string
  bike?: BikeData
  gym?: GymData
  sweetSpot?: SessionSweetSpot
  photoIds?: number[]
}

// ---------------------------------------------------------------- FTP & Körper

export type FtpTestType = 'ramp' | '20min' | 'manual'
export type TrainingApp = 'zwift' | 'mywhoosh' | 'other'

export interface FtpEntry {
  id?: number
  date: ISODate
  ftp: number
  testType: FtpTestType
  app: TrainingApp
  note?: string
}

export interface MeasurementDef {
  key: string
  label: string
}

export interface BodyEntry {
  id?: number
  date: ISODate
  weight?: number
  bodyFat?: number
  restingHr?: number
  sleepH?: number
  /** Umfänge in cm, Schlüssel aus MeasurementDef.key */
  measurements: Record<string, number>
}

export interface Photo {
  id?: number
  date: ISODate
  kind: 'progress' | 'session'
  blob: Blob
  sessionId?: number
  note?: string
}

export interface RecoveryCheck {
  id?: number
  date: ISODate
  createdAt: number
  sleep: number
  legs: number
  mood: number
}

// ---------------------------------------------------------------- Einstellungen

export interface YearGoals {
  year: number
  km?: number
  hours?: number
}

export interface Settings {
  id: 'app'
  rotationOrder: SlotKey[]
  rotationStart: RotationStart
  /** Abgehakte Sweet-Spot-Stufen zu Beginn */
  sweetSpotInitialCompleted: number
  sweetSpotOverride?: SweetSpotOverride
  heightCm: number
  measurementDefs: MeasurementDef[]
  yearGoals: YearGoals
  restTimerSec: number
  /** Startgewicht für den Vergleich "Start vs. heute" (sonst erster Eintrag) */
  seededAt: number
}

// ---------------------------------------------------------------- Entwürfe (laufende Einheiten)

/** Ein Entwurf pro Formular: 'session' = Einheit eintragen (Rad/Gym), 'body' = Körper-Messung */
export type DraftId = 'session' | 'body'

export interface Draft<T = unknown> {
  id: DraftId
  status: 'in_progress'
  unitType: 'bike' | 'gym' | 'body'
  /** Kurzer Titel für „Einheit läuft", z. B. „Gym 3 – Oberkörper" */
  title: string
  /** Pfad der Eintragsmaske, auf die nach dem Neuladen zurückgesprungen wird */
  route: string
  startedAt: number
  updatedAt: number
  /** Kompletter Formularzustand */
  data: T
}
