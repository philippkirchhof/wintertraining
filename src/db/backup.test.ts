import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { WintertrainingDB } from './db'
import { seedIfEmpty } from './seed'
import { exportBackup, importBackup, toCsv } from './backup'

describe('JSON-Backup', () => {
  it('Export → Import stellt alle Daten wieder her (inkl. Fotos)', async () => {
    const a = new WintertrainingDB('backup-a-' + Math.random())
    await seedIfEmpty(a)
    await a.sessions.add({
      date: '2026-12-01',
      createdAt: 5,
      kind: 'bike',
      context: 'rotation',
      slotKey: 'z2base',
      bike: { workoutName: 'Z2', durationMin: 60, avgPower: 140 },
    })
    await a.photos.add({ date: '2026-12-01', kind: 'progress', blob: new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'image/jpeg' }) })

    const backup = JSON.parse(JSON.stringify(await exportBackup(a)))

    const b = new WintertrainingDB('backup-b-' + Math.random())
    await seedIfEmpty(b)
    await b.sessions.add({ date: '2026-01-01', createdAt: 1, kind: 'rest', context: 'extra' })
    await importBackup(b, backup)

    expect(await b.sessions.count()).toBe(1)
    expect((await b.sessions.toArray())[0].bike?.avgPower).toBe(140)
    expect(await b.gymTemplates.count()).toBe(3)
    const photo = (await b.photos.toArray())[0]
    expect(photo.blob.type).toBe('image/jpeg')
    expect(Array.from(new Uint8Array(await photo.blob.arrayBuffer()))).toEqual([1, 2, 3, 250])
  })

  it('lehnt fremde Dateien ab', async () => {
    const db = new WintertrainingDB('backup-c-' + Math.random())
    await expect(importBackup(db, { foo: 1 })).rejects.toThrow()
  })

  it('CSV mit Semikolon, Dezimalkomma und Escaping', () => {
    expect(toCsv(['a', 'b'], [[1.5, 'x;y']])).toBe('﻿a;b\r\n1,5;"x;y"')
  })
})
