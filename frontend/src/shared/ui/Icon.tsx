import type { SVGProps } from 'react'
import { ICON_PATHS, type IconName } from './icon-paths'

export type { IconName }

export function Icon({
  name,
  className,
  size,
  title,
  ...props
}: {
  name: IconName
  size?: number
  title?: string
} & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  const decorative = !title
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden={decorative ? 'true' : undefined}
      role={decorative ? undefined : 'img'}
      focusable="false"
      className={className ? `icon ${className}` : 'icon'}
      dangerouslySetInnerHTML={{
        __html: (title ? `<title>${title}</title>` : '') + ICON_PATHS[name],
      }}
      {...props}
    />
  )
}
