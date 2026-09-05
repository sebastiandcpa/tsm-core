// Shared user-identity helpers: the same avatar initials wherever a user's
// name needs a compact visual anchor (app bar, profile page).

/** Iniciales para el avatar: dos como máximo, siempre en mayúscula. */
export function initialsOf(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '··'
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase('es')
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase('es')
}
