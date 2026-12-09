import { useState } from 'react'
import { UNIT_MEDIA, toneForKind } from '../components/media'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { Badge, Button, Card, LinkButton, Modal, PageHeader, Stat, fmtNum } from '../components/ui'
import { BlobImage } from '../components/PhotoPicker'
import { contextLabel, sessionTitle } from '../components/sessionText'
import { deleteSession } from '../db/actions'
import { ROTATION_SLOTS } from '../logic/rotation'
import { best1RM, fmtKg, summarizeSets, volume } from '../logic/gym'
import { formatDate } from '../lib/dates'
import { Icon } from '../components/icons'

export default function SessionDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const sessionId = Number(id)
  const session = useLiveQuery(() => db.sessions.get(sessionId), [sessionId])
  const photos = useLiveQuery(() => db.photos.where('sessionId').equals(sessionId).toArray(), [sessionId]) ?? []
  const [confirmDelete, setConfirmDelete] = useState(false)

  if (session === undefined) return <div className="p-8 text-center text-slate-500">Lade …</div>
  if (!session) return <PageHeader title="Nicht gefunden" back="/verlauf" />

  const b = session.bike
  const g = session.gym
  const ctx = contextLabel(session)

  return (
    <div className="space-y-4">
      <PageHeader
        title={sessionTitle(session)}
        back="/verlauf"
        tone={session.slotKey ? UNIT_MEDIA[session.slotKey].tone : toneForKind(session.kind)}
        action={
          session.kind !== 'rest' ? (
            <LinkButton to={`/eintragen?id=${session.id}`} variant="secondary" className="min-h-11 px-4">
              Bearbeiten
            </LinkButton>
          ) : undefined
        }
      />
      <div className="flex flex-wrap gap-2">
        <Badge>{formatDate(session.date, { weekday: true })}</Badge>
        {session.slotKey && session.context === 'rotation' && <Badge color="blue">Rotation: {ROTATION_SLOTS[session.slotKey].shortName}</Badge>}
        {ctx && <Badge color="green">{ctx}</Badge>}
        {session.feeling && <Badge color="yellow">Gefühl {session.feeling}/5</Badge>}
        {session.sweetSpot && (
          <Badge color={session.sweetSpot.completed ? 'green' : 'orange'}>{session.sweetSpot.completed ? 'Stufe geschafft ✓' : 'Stufe wird wiederholt'}</Badge>
        )}
      </div>

      {b && (
        <Card>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat label="Dauer" value={`${b.durationMin} min`} />
            <Stat label="Distanz" value={b.distanceKm ? `${fmtNum(b.distanceKm, 1)} km` : '–'} />
            <Stat label="Ø Watt" value={b.avgPower ? `${b.avgPower} W` : '–'} />
            <Stat label="Puls Ø / max" value={b.avgHr ? `${b.avgHr} / ${b.maxHr ?? '–'}` : '–'} />
            <Stat label="kcal" value={fmtNum(b.kcal)} />
            <Stat label="Höhenmeter" value={b.elevationM ? `${b.elevationM} hm` : '–'} />
            {b.avgPower && b.avgHr ? <Stat label="Effizienz" value={`${(b.avgPower / b.avgHr).toFixed(2).replace('.', ',')} W/bpm`} /> : null}
            {b.rampBestMinute ? <Stat label="Ramp: beste Minute" value={`${b.rampBestMinute} W`} sub={`FTP ${Math.round(b.rampBestMinute * 0.75)} W`} /> : null}
          </div>
          {b.parts && b.parts.length > 0 && (
            <div className="mt-3 text-sm text-slate-500">
              In {b.parts.length} Teilen gefahren:{' '}
              {b.parts.map((p, i) => `Teil ${i + 1}: ${p.durationMin} min${p.avgPower ? ` @ ${p.avgPower} W` : ''}`).join(' · ')}
            </div>
          )}
        </Card>
      )}

      {g && (
        <>
          {g.deload && <Badge color="green">Entlastung – 2 Sätze</Badge>}
          {g.exercises.map((e, i) => (
            <Card key={i} title={e.name} action={e.replacedFrom ? <Badge color="yellow">statt {e.replacedFrom}</Badge> : undefined}>
              <table className="w-full text-sm">
                <thead className="text-left text-slate-500">
                  <tr>
                    <th className="font-medium">Satz</th>
                    <th className="font-medium">Wdh</th>
                    <th className="font-medium">kg</th>
                    <th className="font-medium">RIR</th>
                  </tr>
                </thead>
                <tbody>
                  {e.sets.map((s, j) => (
                    <tr key={j} className="tabular-nums">
                      <td className="py-1">{j + 1}</td>
                      <td>{s.reps}</td>
                      <td>{s.weight ? fmtKg(s.weight) : '–'}</td>
                      <td>{s.rir ?? '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 text-xs text-slate-500">
                {summarizeSets(e.sets)} · Volumen {Math.round(volume(e.sets)).toLocaleString('de-DE')} kg · e1RM {fmtKg(Math.round(best1RM(e.sets) * 10) / 10)}{' '}
                kg
              </div>
              {e.note && <p className="mt-2 text-sm italic">„{e.note}"</p>}
            </Card>
          ))}
          {g.core.length > 0 && (
            <Card title="Core">
              <ul className="space-y-1 text-sm">
                {g.core.map((c) => (
                  <li key={c.itemId} className={c.done ? '' : 'text-slate-400 line-through'}>
                    <Icon name={c.done ? 'check' : 'circle'} size={16} className={c.done ? 'inline text-mint' : 'inline text-ink-soft'} /> {c.name}
                    {c.value ? ` – ${c.value} ${c.mode === 'time' ? 's' : 'Wdh'}` : ''}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      {session.note && (
        <Card title="Notiz">
          <p className="whitespace-pre-wrap">{session.note}</p>
        </Card>
      )}

      {photos.length > 0 && (
        <Card title="Fotos">
          <div className="grid grid-cols-2 gap-2">
            {photos.map((p) => (
              <BlobImage key={p.id} blob={p.blob} className="w-full rounded-xl" />
            ))}
          </div>
        </Card>
      )}

      <Button variant="danger" className="w-full" onClick={() => setConfirmDelete(true)}>
        Eintrag löschen
      </Button>
      <Modal open={confirmDelete} title="Eintrag löschen?" onClose={() => setConfirmDelete(false)}>
        <p className="mb-4 text-slate-600 dark:text-slate-300">
          „{sessionTitle(session)}" vom {formatDate(session.date)} wird endgültig gelöscht.{' '}
          {session.context === 'rotation' ? 'Die Rotation wird neu berechnet.' : ''}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
            Abbrechen
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              await deleteSession(session.id!)
              navigate('/verlauf', { replace: true })
            }}
          >
            Löschen
          </Button>
        </div>
      </Modal>
    </div>
  )
}
