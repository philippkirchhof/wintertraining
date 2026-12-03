/** Datei im Browser herunterladen (iOS: öffnet den Teilen-Dialog bzw. die Vorschau) */
export function downloadFile(filename: string, content: string | Blob, mime = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function readFileAsText(file: File): Promise<string> {
  return file.text()
}

export const safeFilename = (s: string) => s.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '_').replace(/_+/g, '_')
