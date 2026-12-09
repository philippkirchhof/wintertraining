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
  chevronDown: 'M6 9l6 6l6-6',
  chevronUp: 'M6 15l6-6l6 6',
  skip: 'M5 6l7 6l-7 6zM13 6l7 6l-7 6z',
  swap: 'M7 4L4 7l3 3M4 7h13M17 14l3 3l-3 3M20 17H7',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5',
  check: 'M5 12.5l4.5 4.5L19 7',
  undo: 'M9 7L5 11l4 4M5 11h9a5 5 0 0 1 0 10h-2',
  heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  info: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18M12 11v5.5M12 7.5h.01',
  alert: 'M12 4l9 16H3zM12 10v4.5M12 17.5h.01',
  circle: 'M12 19a7 7 0 1 0 0-14a7 7 0 0 0 0 14',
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
