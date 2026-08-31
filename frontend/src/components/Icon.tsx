import type { SVGProps } from 'react'

type IconName = 'grid' | 'orders' | 'factory' | 'warehouse' | 'report' | 'menu' |
  'close' | 'search' | 'arrow' | 'user' | 'calendar' | 'box' | 'activity' |
  'weight' | 'external' | 'back'

const paths: Record<IconName, React.ReactNode> = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
  orders: <><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></>,
  factory: <><path d="M3 21V9l6 3V9l6 3V5l6 3v13Z"/><path d="M7 21v-4h3v4M15 17h2"/></>,
  warehouse: <><path d="m3 9 9-6 9 6v12H3Z"/><path d="M7 13h10v8M7 17h10"/></>,
  report: <><path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
  arrow: <path d="m9 18 6-6-6-6"/>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></>,
  box: <><path d="m21 8-9 5-9-5 9-5Z"/><path d="m3 8 9 5v9M21 8l-9 5M21 8v10l-9 4"/></>,
  activity: <path d="M3 12h4l2-7 4 14 2-7h6"/>,
  weight: <><path d="M5 21h14l-1.5-11h-11Z"/><path d="M9 10a3 3 0 0 1 6 0"/></>,
  external: <><path d="M14 3h7v7M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></>,
  back: <><path d="m15 18-6-6 6-6"/><path d="M9 12h12"/></>,
}

export function Icon({ name, ...props }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {paths[name]}
    </svg>
  )
}
