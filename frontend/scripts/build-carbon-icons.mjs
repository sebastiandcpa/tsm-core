/**
 * Generates `src/shared/ui/icon-paths.ts` from IBM Carbon icons.
 *
 * Carbon (Apache-2.0) replaced Lucide on 2026-09-26: the owner chose it in
 * the icon sampler (docs/SOPORTE_Y_RECORRIDO_AUDITORIA.md era). Icons are
 * filled shapes on a 32×32 artboard, rendered by <Icon /> with currentColor.
 *
 * The SVGs come from the pinned `@carbon/icons` release on jsDelivr, so the
 * 54 MB package does not have to live in node_modules or slow down `npm ci`.
 * The names below are the app's semantic vocabulary — components ask for
 * `orders`, not for `task`. Each entry may list fallbacks, tried in order.
 *
 * Run: npm run build:icon-paths   (needs network access to cdn.jsdelivr.net)
 */
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CARBON_VERSION = '11.89.0';
const BASE = `https://cdn.jsdelivr.net/npm/@carbon/icons@${CARBON_VERSION}/svg/32/`;
const frontendRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const outputPath = join(frontendRoot, 'src', 'shared', 'ui', 'icon-paths.ts');

/** semantic name in the app -> Carbon icon file (first one found wins) */
const ICONS = {
  // Modules (canonical navigation mapping)
  dashboard: 'dashboard',
  orders: 'task',
  production: 'industry',
  warehouse: 'box',
  reports: 'report',
  profile: ['user--avatar', 'user'],
  access: ['security', 'locked'],
  settings: 'settings',
  // Preferencias personales (menú arriba o al costado, tema).
  preferences: ['settings--adjust', 'settings'],

  // Shell
  menu: 'menu',
  close: 'close',
  collapse: ['side-panel--close', 'chevron--left'],
  expand: ['side-panel--open', 'chevron--right'],
  logout: 'logout',
  bell: 'notification',
  more: 'overflow-menu--vertical',

  // Navigation / direction
  back: 'arrow--left',
  forward: 'arrow--right',
  chevron: 'chevron--right',
  chevronDown: 'chevron--down',
  chevronLeft: 'chevron--left',
  chevronUp: 'chevron--up',
  sort: ['arrows--vertical', 'arrows'],

  // Data / actions
  search: 'search',
  filter: 'filter',
  download: 'download',
  documentAdd: 'document--add',
  edit: 'edit',
  refresh: 'renew',
  soundOn: 'volume--up',
  soundOff: 'volume--mute',
  external: 'launch',
  view: 'view',
  viewOff: 'view--off',

  // Domain
  activity: 'activity',
  calendar: 'calendar',
  box: ['package', 'box'],
  weight: ['scales', 'scales--tipped'],
  purchase: 'shopping--cart',
  quality: ['certificate--check', 'badge'],
  dispatch: 'delivery',
  people: 'group',
  clock: 'time',
  timer: 'timer',
  document: 'document',
  table: ['data-table', 'table'],
  history: ['recently-viewed', 'time'],
  schedule: ['event--schedule', 'calendar'],
  terminal: ['fingerprint-recognition', 'devices'],
  enter: 'login',
  image: 'image',
  folder: 'folder',
  ruler: 'ruler',

  // Status
  warning: 'warning--alt',
  alert: 'warning',
  message: 'chat',
  info: 'information',
  check: 'checkmark',
  success: 'checkmark--outline',

  // Ayuda y soporte
  help: 'help',
  idea: 'idea',
  bug: 'debug',

  // Apariencia
  themeLight: 'sun',
  themeDark: 'moon',
  apps: ['app-switcher', 'grid'],

  // Alcance y avance por estructuras
  add: 'add',
  location: 'location',
  subtract: ['subtract--alt', 'subtract'],
};

/** Inner markup only: no transparent artboard rectangles, styles or ids. */
function compact(svg) {
  const inner = svg.match(/<svg[^>]*>([\s\S]*?)<\/svg>/)?.[1];
  if (inner === undefined) throw new Error('SVG sin raíz');
  return inner
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<title>[\s\S]*?<\/title>/g, '')
    .replace(/<defs>[\s\S]*?<\/defs>/g, '')
    .replace(/<rect\b[^>]*(?:Transparent|fill:\s*none|fill="none"|class="cls-1")[^>]*\/>/g, '')
    .replace(/\s(?:id|class|data-name|style)="[^"]*"/g, '')
    .replace(/\s+/g, ' ')
    .replace(/> </g, '><')
    .trim();
}

const entries = [];
const missing = [];
for (const [semantic, candidates] of Object.entries(ICONS)) {
  let done = false;
  for (const name of [].concat(candidates)) {
    const response = await fetch(`${BASE}${name}.svg`);
    if (!response.ok) continue;
    const body = compact(await response.text());
    if (/fill="(?!none|currentColor)[^"]+"/.test(body)) throw new Error(`Color fijo en ${name}`);
    entries.push(`  ${semantic}: '${body.replace(/'/g, "\\'")}', // carbon: ${name}`);
    done = true;
    break;
  }
  if (!done) missing.push(`${semantic} (${[].concat(candidates).join(' | ')})`);
}
if (missing.length) {
  console.error(`Sin ícono Carbon para:\n  ${missing.join('\n  ')}`);
  process.exit(1);
}

const file = `// GENERATED FILE - do not edit by hand.
// Source: IBM Carbon icons ${CARBON_VERSION} (Apache-2.0), 32×32 artboard.
// Regenerate with \`npm run build:icon-paths\`. Each value is the inner markup
// of the Carbon icon, rendered by <Icon /> as a filled shape in currentColor.

export const ICON_PATHS = {
${entries.join('\n')}
} as const

export type IconName = keyof typeof ICON_PATHS
`;

await writeFile(outputPath, file, 'utf8');
console.log(`icon-paths.ts written: ${entries.length} icons (Carbon ${CARBON_VERSION})`);
