import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// This script lives at frontend/scripts/. Its icon source is frontend's own
// node_modules (one level up); its output stays Flask-served static/, which
// lives under backend/ at the repo root, two levels up from frontend/.
const frontendRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const repoRoot = dirname(frontendRoot);
const sourceDirectory = join(frontendRoot, 'node_modules', 'lucide-static', 'icons');
const outputPath = join(repoRoot, 'backend', 'static', 'icons', 'lucide-sprite.svg');
const iconNames = [
  'activity', 'archive', 'arrow-left', 'arrow-right', 'badge-check', 'bell',
  'briefcase-business', 'calendar-days', 'chart-no-axes-combined',
  'chevron-down', 'chevron-right', 'chevron-up', 'circle-user-round',
  'clipboard-list', 'droplet', 'ellipsis-vertical', 'eye', 'factory',
  'file-down', 'file-spreadsheet', 'file-up', 'layout-dashboard', 'log-out',
  'map-pin', 'menu', 'message-square-text', 'panel-left-close',
  'panel-left-open', 'pencil', 'plus', 'search', 'shield-check', 'truck',
  'warehouse', 'route', 'sheet', 'x',
];

const symbols = [];
for (const name of iconNames) {
  const source = await readFile(join(sourceDirectory, `${name}.svg`), 'utf8');
  const viewBox = source.match(/viewBox="([^"]+)"/)?.[1] || '0 0 24 24';
  const content = source.match(/<svg[^>]*>([\s\S]*?)<\/svg>/)?.[1]?.trim();
  if (!content) throw new Error(`No se pudo procesar el icono Lucide: ${name}`);
  symbols.push(`<symbol id="${name}" viewBox="${viewBox}">${content}</symbol>`);
}

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(
  outputPath,
  `<svg xmlns="http://www.w3.org/2000/svg">\n${symbols.join('\n')}\n</svg>\n`,
  'utf8',
);
