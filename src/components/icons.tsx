/** Schlichte, selbst gezeichnete Icons in einheitlicher Strichstärke */
const PATHS = {
  bolt: 'M13 3L5 13.5h6L10 21l8-10.5h-6z',
  calendar: 'M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4',
  list: 'M8 7h11M8 12h11M8 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01',
  timer: 'M12 8v5l3 2M9.5 3h5M12 21a8 8 0 1 0 0-16a8 8 0 0 0 0 16',
  plus: 'M12 5v14M5 12h14',
  gear: 'M12 9a3 3 0 1 1 0 6a3 3 0 0 1 0-6M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8',
  camera: 'M4 8h3l2-2.5h6L17 8h3v11H4zM12 11a3 3 0 1 1 0 6a3 3 0 0 1 0-6',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1.5A3 3 0 0 0 8 10.5M16 6h3v1.5a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4',
  chevron: 'M9 6l6 6l-6 6',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 22, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
