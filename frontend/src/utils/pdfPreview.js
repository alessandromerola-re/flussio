// Keep the parser, its worker and the auxiliary resources on the same origin.
// This module is imported only after an authorized attachment fetch.
import { getDocument, GlobalWorkerOptions, version } from 'pdfjs-dist/legacy/build/pdf.mjs';

const root = new URL(import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : `/pdfjs/${version}/`, document.baseURI);
GlobalWorkerOptions.workerSrc = new URL(
  import.meta.env.DEV ? 'legacy/build/pdf.worker.min.mjs' : 'worker.js', root
).href;

export function openPdf(data) {
  return getDocument({
    data,
    cMapUrl: new URL('cmaps/', root).href,
    standardFontDataUrl: new URL('standard_fonts/', root).href,
    wasmUrl: new URL('wasm/', root).href,
    iccUrl: new URL('iccs/', root).href,
    canvasMaxAreaInBytes: 16 * 1024 * 1024,
    stopAtErrors: true,
  });
}
