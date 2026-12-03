export interface Zone {
  name: string
  short: string
  /** Untergrenze in % FTP (inklusive) */
  low: number
  /** Obergrenze in % FTP; null = offen */
  high: number | null
  color: string
}

export const ZONES: Zone[] = [
  { short: 'Z1', name: 'Aktive Erholung', low: 0, high: 0.55, color: '#94a3b8' },
  { short: 'Z2', name: 'Grundlage', low: 0.56, high: 0.75, color: '#0ea5e9' },
  { short: 'Z3', name: 'Tempo', low: 0.76, high: 0.87, color: '#22c55e' },
  { short: 'SST', name: 'Sweet Spot', low: 0.88, high: 0.94, color: '#eab308' },
  { short: 'Z4', name: 'Schwelle', low: 0.95, high: 1.05, color: '#f97316' },
  { short: 'Z5', name: 'VO2max', low: 1.06, high: 1.2, color: '#ef4444' },
]

export function zoneWatts(z: Zone, ftp: number): { low: number; high: number | null } {
  return { low: Math.round(z.low * ftp), high: z.high === null ? null : Math.round(z.high * ftp) }
}

export function wattsPerKg(watts: number, weightKg: number): number {
  return weightKg > 0 ? Math.round((watts / weightKg) * 100) / 100 : 0
}
