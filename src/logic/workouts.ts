import type { BikeWorkout, WorkoutBlock } from '../types'
import { SWEET_SPOT_STAGES, stageLabel } from './sweetspot'

export function blockDuration(b: WorkoutBlock): number {
  if (b.type === 'intervals') return (b.repeat ?? 1) * ((b.onSec ?? 0) + (b.offSec ?? 0))
  return b.durationSec
}

export function workoutDurationSec(w: Pick<BikeWorkout, 'blocks'>): number {
  return w.blocks.reduce((sum, b) => sum + blockDuration(b), 0)
}

export function workoutDurationMin(w: Pick<BikeWorkout, 'blocks'>): number {
  return Math.round(workoutDurationSec(w) / 60)
}

const blockPower = (b: WorkoutBlock, ftp: number): number[] => {
  if (b.watts) return [b.watts / ftp]
  switch (b.type) {
    case 'intervals':
      return [b.onPower ?? 0]
    case 'free':
      return []
    default:
      return [b.power ?? 0, b.powerHigh ?? b.power ?? 0]
  }
}

/** Ziel-Leistung des Hauptteils (ohne Warm-up/Cool-down) als Watt-Bereich */
export function targetWatts(w: Pick<BikeWorkout, 'blocks'>, ftp: number): { min: number; max: number } | null {
  const main = w.blocks.filter((b) => b.type !== 'warmup' && b.type !== 'cooldown')
  // Pausen (sehr niedrige Steady-Blöcke zwischen Intervallen) ignorieren, wenn es härtere Blöcke gibt
  const powers = main.flatMap((b) => blockPower(b, ftp)).filter((p) => p > 0)
  if (!powers.length) return null
  const top = Math.max(...powers)
  const relevant = powers.filter((p) => p >= top - 0.12)
  return { min: Math.round(Math.min(...relevant) * ftp), max: Math.round(top * ftp) }
}

// ---------------------------------------------------------------- Generatoren

export function buildSweetSpotWorkout(stageIndex: number): BikeWorkout {
  const st = SWEET_SPOT_STAGES[stageIndex] ?? SWEET_SPOT_STAGES[0]
  const restSec = st.minutes >= 15 ? 5 * 60 : 4 * 60
  const blocks: WorkoutBlock[] = [
    { type: 'warmup', durationSec: 600, power: 0.5, powerHigh: 0.75 },
    { type: 'steady', durationSec: 180, power: 0.65 },
  ]
  for (let i = 0; i < st.sets; i++) {
    blocks.push({ type: 'steady', durationSec: st.minutes * 60, power: st.pct, cadence: 90 })
    if (i < st.sets - 1) blocks.push({ type: 'steady', durationSec: restSec, power: 0.5 })
  }
  blocks.push({ type: 'cooldown', durationSec: 420, power: 0.6, powerHigh: 0.45 })
  return {
    key: 'sweetspot',
    name: `Sweet Spot ${stageLabel(stageIndex)}`,
    description: `${st.sets} × ${st.minutes} min bei ${Math.round(st.pct * 100)} % FTP, ${restSec / 60} min Pause bei 50 %`,
    blocks,
    builtin: true,
  }
}

/** Ramp-Test: Start 100 W, +20 W pro Minute bis Abbruch */
export function buildRampTestWorkout(steps = 25, startW = 100, stepW = 20): BikeWorkout {
  const blocks: WorkoutBlock[] = [{ type: 'warmup', durationSec: 300, power: 0.4, powerHigh: 0.5 }]
  for (let i = 0; i < steps; i++) blocks.push({ type: 'steady', durationSec: 60, watts: startW + i * stepW })
  return {
    key: 'ramp',
    name: 'Ramp-Test',
    description: `Start ${startW} W, +${stepW} W pro Minute bis zum Abbruch. FTP = 75 % der besten Minute.`,
    blocks,
    builtin: true,
  }
}

export function ftpFromRamp(bestMinuteW: number): number {
  return Math.round(bestMinuteW * 0.75)
}

export function ftpFrom20Min(avg20W: number): number {
  return Math.round(avg20W * 0.95)
}

// ---------------------------------------------------------------- .zwo Export / Import

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const f = (n: number) => String(Math.round(n * 1000) / 1000)

function blockToZwo(b: WorkoutBlock, ftp: number): string {
  const cad = b.cadence ? ` Cadence="${b.cadence}"` : ''
  const pw = (p: number | undefined) => f(b.watts ? b.watts / ftp : (p ?? 0))
  switch (b.type) {
    case 'warmup':
      return `<Warmup Duration="${b.durationSec}" PowerLow="${pw(b.power)}" PowerHigh="${pw(b.powerHigh ?? b.power)}"${cad}/>`
    case 'cooldown':
      return `<Cooldown Duration="${b.durationSec}" PowerLow="${pw(b.power)}" PowerHigh="${pw(b.powerHigh ?? b.power)}"${cad}/>`
    case 'ramp':
      return `<Ramp Duration="${b.durationSec}" PowerLow="${pw(b.power)}" PowerHigh="${pw(b.powerHigh ?? b.power)}"${cad}/>`
    case 'steady':
      return `<SteadyState Duration="${b.durationSec}" Power="${pw(b.power)}"${cad}/>`
    case 'intervals': {
      const cr = b.cadenceRest ? ` CadenceResting="${b.cadenceRest}"` : ''
      return `<IntervalsT Repeat="${b.repeat ?? 1}" OnDuration="${b.onSec ?? 0}" OffDuration="${b.offSec ?? 0}" OnPower="${f(b.onPower ?? 0)}" OffPower="${f(b.offPower ?? 0)}"${cad}${cr}/>`
    }
    case 'free':
      return `<FreeRide Duration="${b.durationSec}"${cad}/>`
  }
}

export function workoutToZwo(w: BikeWorkout, ftp: number): string {
  const body = w.blocks.map((b) => `    ${blockToZwo(b, ftp)}`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<workout_file>
  <author>Wintertraining</author>
  <name>${esc(w.name)}</name>
  <description>${esc(w.description)}</description>
  <sportType>bike</sportType>
  <tags/>
  <workout>
${body}
  </workout>
</workout_file>
`
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of tag.matchAll(/(\w+)\s*=\s*"([^"]*)"/g)) out[m[1].toLowerCase()] = m[2]
  return out
}

const unesc = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')

/** Einfacher .zwo-Parser (ohne DOM, damit er auch in Tests läuft) */
export function zwoToWorkout(xml: string): BikeWorkout {
  const name = unesc(xml.match(/<name>([\s\S]*?)<\/name>/i)?.[1]?.trim() ?? 'Importiertes Workout')
  const description = unesc(xml.match(/<description>([\s\S]*?)<\/description>/i)?.[1]?.trim() ?? '')
  const inner = xml.match(/<workout>([\s\S]*?)<\/workout>/i)?.[1] ?? ''
  const blocks: WorkoutBlock[] = []
  for (const m of inner.matchAll(/<(\w+)([^>]*?)\/?>/g)) {
    const tag = m[1].toLowerCase()
    const a = attrs(m[2])
    const num = (k: string) => (a[k] !== undefined ? Number(a[k]) : undefined)
    const dur = num('duration') ?? 0
    const cadence = num('cadence')
    const low = num('powerlow') ?? num('power')
    const high = num('powerhigh') ?? low
    switch (tag) {
      case 'warmup':
        blocks.push({ type: 'warmup', durationSec: dur, power: low, powerHigh: high, cadence })
        break
      case 'cooldown':
        blocks.push({ type: 'cooldown', durationSec: dur, power: low, powerHigh: high, cadence })
        break
      case 'ramp':
        blocks.push({ type: 'ramp', durationSec: dur, power: low, powerHigh: high, cadence })
        break
      case 'steadystate':
        blocks.push({ type: 'steady', durationSec: dur, power: num('power') ?? low, cadence })
        break
      case 'intervalst': {
        const repeat = num('repeat') ?? 1
        const onSec = num('onduration') ?? 0
        const offSec = num('offduration') ?? 0
        blocks.push({
          type: 'intervals',
          durationSec: repeat * (onSec + offSec),
          repeat,
          onSec,
          offSec,
          onPower: num('onpower') ?? num('powerontarget'),
          offPower: num('offpower'),
          cadence,
          cadenceRest: num('cadenceresting'),
        })
        break
      }
      case 'freeride':
        blocks.push({ type: 'free', durationSec: dur, cadence })
        break
    }
  }
  return { name, description, blocks }
}

export function describeBlock(b: WorkoutBlock, ftp?: number): string {
  const pct = (p?: number) => `${Math.round((p ?? 0) * 100)} %`
  const w = (p?: number) => (ftp && p ? ` (${Math.round(p * ftp)} W)` : '')
  const min = (s: number) => (s % 60 === 0 ? `${s / 60} min` : s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`)
  const cad = b.cadence ? ` @ ${b.cadence} rpm` : ''
  switch (b.type) {
    case 'warmup':
      return `Warm-up ${min(b.durationSec)} ${pct(b.power)} → ${pct(b.powerHigh)}`
    case 'cooldown':
      return `Cool-down ${min(b.durationSec)} ${pct(b.power)} → ${pct(b.powerHigh)}`
    case 'ramp':
      return `Rampe ${min(b.durationSec)} ${pct(b.power)} → ${pct(b.powerHigh)}`
    case 'steady':
      return b.watts ? `${min(b.durationSec)} bei ${b.watts} W` : `${min(b.durationSec)} bei ${pct(b.power)}${w(b.power)}${cad}`
    case 'intervals':
      return `${b.repeat} × (${min(b.onSec ?? 0)} ${pct(b.onPower)}${cad} + ${min(b.offSec ?? 0)} ${pct(b.offPower)}${b.cadenceRest ? ` @ ${b.cadenceRest} rpm` : ''})`
    case 'free':
      return `Frei ${min(b.durationSec)}`
  }
}
