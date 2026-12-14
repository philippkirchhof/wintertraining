import { useState } from 'react'
import { db } from '../db/db'
import { usePhases } from '../hooks/data'
import { Badge, Button, Card, Field, Modal, PageHeader, Select, Segmented, TextInput } from '../components/ui'
import { PHASE_COLORS, PHASE_LABELS, phaseForDate } from '../logic/phases'
import { addDays, daysBetween, formatDate, todayISO } from '../lib/dates'
import type { Phase, PhaseKind } from '../types'

export default function PhasesPage() {
  const phases = usePhases()
  const today = todayISO()
  const current = phaseForDate(phases, today)
  const [editing, setEditing] = useState<Phase | null>(null)
  const lastEnd = phases.length ? phases[phases.length - 1].end : today

  return (
    <div className="space-y-4">
      <PageHeader
        title="Phasen"
        back="/mehr"
        action={
          <Button
            size="sm"
            onClick={() => setEditing({ name: 'Neue Phase', start: addDays(lastEnd, 1), end: addDays(lastEnd, 7), kind: 'build', includesTest: false })}
          >
            + Phase
          </Button>
        }
      />
      <p className="text-sm text-slate-500">
        In Entlastungswochen zeigt „Heute" statt der Rotation 2× Entlastung 45 und ein Gym mit 2 Sätzen und leichterer Anstrengung. Die Phasen erscheinen auch im Kalender unter
        „Verlauf".
      </p>
      <Card>
        <ul className="space-y-2">
          {phases.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setEditing(p)}
                className={`flex min-h-14 w-full items-center gap-3 rounded-xl bg-slate-50 p-3 text-left dark:bg-white/[0.04] ${current?.id === p.id ? 'ring-2 ring-accent-500' : ''}`}
              >
                <span className="h-3.5 w-3.5 shrink-0 rounded-[4px]" style={{ background: PHASE_COLORS[p.kind] }} aria-hidden />
                <span className="flex-1">
                  <span className="block font-semibold">{p.name}</span>
                  <span className="block text-sm text-slate-500">
                    {formatDate(p.start, { year: false })} – {formatDate(p.end)} · {daysBetween(p.start, p.end) + 1} Tage
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <Badge>{PHASE_LABELS[p.kind]}</Badge>
                  {p.includesTest && <Badge color="orange">Test</Badge>}
                  {current?.id === p.id && <Badge color="blue">jetzt</Badge>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      {editing && <PhaseModal phase={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function PhaseModal({ phase, onClose }: { phase: Phase; onClose: () => void }) {
  const [p, setP] = useState(phase)
  const invalid = p.end < p.start
  return (
    <Modal open title={phase.id ? 'Phase bearbeiten' : 'Neue Phase'} onClose={onClose}>
      <div className="space-y-3">
        <Field label="Name">
          <TextInput value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Von">
            <TextInput type="date" value={p.start} onChange={(e) => setP({ ...p, start: e.target.value })} />
          </Field>
          <Field label="Bis">
            <TextInput type="date" value={p.end} onChange={(e) => setP({ ...p, end: e.target.value })} />
          </Field>
        </div>
        <Field label="Art">
          <Select
            value={p.kind}
            onChange={(kind) => setP({ ...p, kind })}
            options={(Object.keys(PHASE_LABELS) as PhaseKind[]).map((k) => ({ value: k, label: PHASE_LABELS[k] }))}
          />
        </Field>
        <Field label="FTP-Test in dieser Phase">
          <Segmented
            value={p.includesTest ? 'yes' : 'no'}
            onChange={(v) => setP({ ...p, includesTest: v === 'yes' })}
            options={[
              { value: 'no', label: 'Nein' },
              { value: 'yes', label: 'Ja' },
            ]}
          />
        </Field>
        <Button
          className="w-full"
          disabled={invalid || !p.name}
          onClick={async () => {
            await db.phases.put(p)
            onClose()
          }}
        >
          {invalid ? 'Ende liegt vor dem Start' : 'Speichern'}
        </Button>
        {phase.id && (
          <Button
            variant="ghost"
            className="w-full text-red-600"
            onClick={async () => {
              if (!confirm(`Phase „${phase.name}" löschen?`)) return
              await db.phases.delete(phase.id!)
              onClose()
            }}
          >
            Löschen
          </Button>
        )}
      </div>
    </Modal>
  )
}
