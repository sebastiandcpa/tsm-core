// Process identity: the same manufacturing process must use the same accent and
// the same abbreviation everywhere it appears (route stepper, KPI strip, matrix
// header). Catalog codes are free text, so the known TSM codes resolve first and
// keyword matching covers routes that name their processes differently.
export interface ProcessIdentity {
  accent: string
  short: string
}

const BY_CODE: Record<string, ProcessIdentity> = {
  hab: { accent: 'var(--tsm-process-habilitado)', short: 'HAB' },
  arm: { accent: 'var(--tsm-process-armado)', short: 'ARM' },
  sol: { accent: 'var(--tsm-process-soldadura)', short: 'SOL' },
  lim: { accent: 'var(--tsm-process-limpieza)', short: 'LIM' },
  lib: { accent: 'var(--tsm-process-liberacion)', short: 'LIB' },
  gal: { accent: 'var(--tsm-process-galvanizado)', short: 'GAL' },
  are: { accent: 'var(--tsm-process-arenado)', short: 'ARE' },
  pin: { accent: 'var(--tsm-process-pintura)', short: 'PIN' },
  des: { accent: 'var(--tsm-process-despacho)', short: 'DES' },
}

const BY_KEYWORD: Array<[RegExp, string]> = [
  [/habilit/i, 'hab'],
  [/armad/i, 'arm'],
  [/soldad|soldadura/i, 'sol'],
  [/limpi/i, 'lim'],
  [/liber/i, 'lib'],
  [/galvaniz/i, 'gal'],
  [/arenad/i, 'are'],
  [/pintad|pintur/i, 'pin'],
  [/despach/i, 'des'],
]

export function processIdentity(code: string, name = ''): ProcessIdentity {
  const known = BY_CODE[String(code || '').trim().toLowerCase()]
  if (known) return known
  const haystack = `${code} ${name}`
  const keyword = BY_KEYWORD.find(([pattern]) => pattern.test(haystack))
  if (keyword) return BY_CODE[keyword[1]]
  const letters = String(name || code).replace(/[^A-Za-zÁÉÍÓÚÑ0-9]/gi, '')
  return {
    accent: 'var(--tsm-process-fallback)',
    short: (letters.slice(0, 3) || '---').toUpperCase(),
  }
}

export const stepNumber = (index: number) => String(index + 1).padStart(2, '0')
