import { useEffect, useRef, useState } from 'react'
import { Button } from './ui'
import { Icon } from './icons'

/** Bilder verkleinern, damit IndexedDB und Backups klein bleiben */
export async function shrinkImage(file: Blob, maxSize = 1600, quality = 0.82): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, maxSize / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    return await new Promise((res) => canvas.toBlob((b) => res(b ?? file), 'image/jpeg', quality))
  } catch {
    return file
  }
}

export function BlobImage({ blob, className, alt = '' }: { blob: Blob; className?: string; alt?: string }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url ? <img src={url} alt={alt} className={className} /> : null
}

export function PhotoPicker({ files, onChange, label = 'Foto hinzufügen' }: { files: Blob[]; onChange: (f: Blob[]) => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={async (e) => {
          const list = Array.from(e.target.files ?? [])
          const shrunk = await Promise.all(list.map((f) => shrinkImage(f)))
          onChange([...files, ...shrunk])
          e.target.value = ''
        }}
      />
      {files.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {files.map((f, i) => (
            <div key={i} className="relative">
              <BlobImage blob={f} className="h-20 w-20 rounded-lg object-cover" />
              <button
                type="button"
                className="absolute -top-2 -right-2 h-7 w-7 rounded-full bg-danger text-sm text-[#1d0705]"
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                aria-label="Foto entfernen"
              >
                <Icon name="close" size={14} className="mx-auto" />
              </button>
            </div>
          ))}
        </div>
      )}
      <Button variant="secondary" size="sm" onClick={() => input.current?.click()}>
        <Icon name="camera" size={18} />
        {label}
      </Button>
    </div>
  )
}
