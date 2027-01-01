import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Keep the worker in sync with the installed renderer. Use .js so nginx serves
// the module with a JavaScript MIME type even without an .mjs mapping.
const pdfAssets = {
  name: 'flussio-pdf-assets',
  apply: 'build',
  writeBundle({ dir }) {
    const source = fileURLToPath(new URL('./node_modules/pdfjs-dist/', import.meta.url));
    const { version } = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
    const dest = join(dir, 'pdfjs', version);
    mkdirSync(dest, { recursive: true });
    cpSync(join(source, 'legacy/build/pdf.worker.min.mjs'), join(dest, 'worker.js'));
    for (const asset of ['cmaps', 'standard_fonts', 'wasm', 'iccs', 'LICENSE']) {
      cpSync(join(source, asset), join(dest, asset), { recursive: true });
    }
  },
};

export default defineConfig({
  plugins: [react(), pdfAssets],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});
