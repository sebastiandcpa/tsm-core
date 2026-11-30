import { Icon, type IconName } from '../../../shared/ui/Icon'
import './orderMotionIcon.css'

// Search, edit, and message outlines adapted from Material Line Icons.
// Copyright 2020 Vjacheslav Trushkin. See material-line-icons.LICENSE.txt.
const outlines: Partial<Record<IconName, string[]>> = {
  search: ['M10.76 13.24a6 6 0 1 1 8.49-8.49 6 6 0 0 1-8.49 8.49Z', 'm10.5 13.5-7.5 7.5'],
  edit: ['M3 21h18', 'M7 17v-4L17 3l4 4-10 10H7Z', 'm14 6 4 4'],
  message: ['M3 19.5V4a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5.5L3 19.5Z', 'M8 7h8m-8 3h8m-8 3h4'],
  external: ['M11 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-6', 'M14 4h6v6M20 4l-9 9'],
  info: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z', 'M12 11v6m0-10v.5'],
  activity: ['M3 12h4l3-7 4 14 3-7h4'],
  image: ['M4 4h16v16H4z', 'm4 17 4-4 3 3 4-5 5 6M9 9h.01'],
  people: ['M9 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7-6a3 3 0 0 1 0 6', 'M3 19v-1c0-2 2.5-4 6-4s6 2 6 4v1m2-5c2.5.4 4 2 4 4v1'],
  timer: ['M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM9 3h6', 'M12 10v4l3 1'],
  ruler: ['M3 7h18v10H3z', 'M7 7v4m5-4v6m5-6v4'],
  folder: ['M3 7h7l2 2h9v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z'],
  warning: ['M12 4 2 20h20L12 4Z', 'M12 10v4m0 3h.01'],
  dashboard: ['M4 4h16v16H4zM4 10h16m-9-6v6', 'M8 16h2m3 0h3m-1-3v3'],
  history: ['M4 12a8 8 0 1 1 2 5M4 12V7m0 5h5', 'M12 8v5l3 2'],
  idea: ['M8 15a6 6 0 1 1 8 0l-1 2H9l-1-2ZM9 20h6m-5 2h4', 'M12 1V0m-7 4L3 2m16 2 2-2'],
}

export function OrderMotionIcon({ name }: { name: IconName }) {
  const paths = outlines[name]
  if (!paths) return <Icon name={name} />
  return <svg className="icon ot-motion-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {paths.map(path => <path key={path} d={path} pathLength="1" />)}
  </svg>
}
