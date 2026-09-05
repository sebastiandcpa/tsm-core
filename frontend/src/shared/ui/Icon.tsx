import type { SVGProps } from 'react'
import { ICON_PATHS, type IconName } from './icon-paths'

export type { IconName }

/**
 * The app's only icon primitive, drawn from real Lucide geometry
 * (`icon-paths.ts`, generated from the `lucide-static` devDependency).
 *
 * One canvas (24), one stroke (2), one join style, so icons stay optically
 * consistent wherever they sit. Decorative by default: an icon next to a
 * visible label must not be announced twice, so it is hidden from the
 * accessibility tree unless the caller passes a `title`, which makes it a
 * meaningful standalone image instead.
 */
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
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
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
