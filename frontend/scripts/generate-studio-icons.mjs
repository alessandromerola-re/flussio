import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../src/icons/studio/', import.meta.url));
const names = (await readdir(path.join(root, 'svg'))).filter(name => name.endsWith('-duotone.svg')).sort();
const entries = [];
for (const file of names) {
  const source = (await readFile(path.join(root, 'svg', file), 'utf8')).trim();
  const match = source.match(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 256 256" fill="currentColor">((?:<path d="[^"]+"(?: opacity="0\.2")?\/>)+)<\/svg>$/);
  if (!match) throw new Error('Unexpected SVG structure: ' + file);
  entries.push('  ' + JSON.stringify(file.replace('-duotone.svg', '')) + ': <g>' + match[1] + '</g>,');
}
const header = '// Generated from the unmodified official SVG files by scripts/generate-studio-icons.mjs.\n// Phosphor Icons, MIT. See LICENSE.txt and provenance.json in this directory.\n';
await writeFile(path.join(root, 'icons.jsx'), header + 'export const studioIcons = {\n' + entries.join('\n') + '\n};\n\nexport const studioIconNames = Object.freeze(Object.keys(studioIcons));\n');
console.log('Generated ' + entries.length + ' Studio icons.');
