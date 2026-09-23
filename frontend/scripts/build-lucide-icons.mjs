/**
 * Generates `src/shared/ui/icon-paths.ts` from the `lucide-static` package.
 *
 * The React shell used to carry hand-drawn approximations of these glyphs, so
 * stroke weight and optical size drifted from real Lucide. This emits the
 * actual Lucide geometry as a typed module: no runtime dependency, only the
 * icons listed here reach the bundle, and the names below are the app's
 * canonical semantic vocabulary — components ask for `orders`, not for
 * `clipboard-list`.
 *
 * Run: npm run build:icons
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const sourceDirectory = join(frontendRoot, 'node_modules', 'lucide-static', 'icons');
const outputPath = join(frontendRoot, 'src', 'shared', 'ui', 'icon-paths.ts');

/** semantic name in the app -> lucide icon file */
const ICONS = {
  // Modules (canonical navigation mapping)
  dashboard: 'layout-dashboard',
  orders: 'clipboard-list',
  production: 'factory',
  warehouse: 'package-open',
  reports: 'file-chart-column',
  profile: 'user-round',
  access: 'shield-check',
  settings: 'settings',

  // Shell
  menu: 'menu',
  close: 'x',
  collapse: 'panel-left-close',
  expand: 'panel-left-open',
  logout: 'log-out',
  more: 'ellipsis-vertical',

  // Navigation / direction
  back: 'arrow-left',
  forward: 'arrow-right',
  chevron: 'chevron-right',
  chevronDown: 'chevron-down',
  chevronLeft: 'chevron-left',
  chevronUp: 'chevron-up',
  sort: 'arrow-up-down',

  // Data / actions
  search: 'search',
  filter: 'list-filter',
  download: 'download',
  documentAdd: 'file-plus-2',
  edit: 'pencil',
  refresh: 'refresh-cw',
  soundOn: 'volume-2',
  soundOff: 'volume-x',
  external: 'external-link',
  view: 'eye',
  viewOff: 'eye-off',

  // Domain
  activity: 'activity',
  calendar: 'calendar-days',
  box: 'package',
  weight: 'weight',
  purchase: 'shopping-cart',
  quality: 'badge-check',
  dispatch: 'truck',
  people: 'users',
  clock: 'clock',
  timer: 'timer',
  document: 'file-text',

  // Status
  warning: 'triangle-alert',
  alert: 'circle-alert',
  message: 'message-circle',
  info: 'info',
  check: 'check',
  success: 'circle-check',

  // Apariencia
  themeLight: 'sun',
  themeDark: 'moon',
  apps: 'grid-3x3',
};

const entries = [];
for (const [semantic, lucideName] of Object.entries(ICONS)) {
  const source = await readFile(join(sourceDirectory, `${lucideName}.svg`), 'utf8');
  const inner = source.match(/<svg[^>]*>([\s\S]*?)<\/svg>/)?.[1];
  if (!inner) throw new Error(`No se pudo leer el icono Lucide: ${lucideName}`);
  const compact = inner
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s+/g, ' ')
    .replace(/> </g, '><')
    .trim();
  entries.push(`  ${semantic}: '${compact.replace(/'/g, "\\'")}', // lucide: ${lucideName}`);
}

const file = `// GENERATED FILE - do not edit by hand.
// Source: lucide-static (devDependency). Regenerate with \`npm run build:icons\`.
// Each value is the inner markup of the Lucide icon at 24x24, stroke-width 2,
// rendered by <Icon /> with currentColor.

export const ICON_PATHS = {
${entries.join('\n')}
} as const

export type IconName = keyof typeof ICON_PATHS
`;

await writeFile(outputPath, file, 'utf8');
console.log(`icon-paths.ts written: ${Object.keys(ICONS).length} icons`);
