import assert from 'node:assert/strict';
import test from 'node:test';

// ASCII only, so string lengths are byte offsets in the PDF cross-reference table.
export function twoPagePdf() {
  const page = id => `<< /Type /Page /Parent 2 0 R /Contents ${id} 0 R >>`;
  const stream = color => {
    const paint = `${color} rg 20 20 160 210 re f`;
    return `<< /Length ${paint.length} >>\nstream\n${paint}\nendstream`;
  };
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] /MediaBox [0 0 200 250] /Resources << >> >>',
    page(5), page(6), stream('1 0 0'), stream('0 0 1'),
  ];
  let pdf = '%PDF-1.4\n';
  const count = objects.length + 1;
  let xref = `xref\n0 ${count}\n0000000000 65535 f \n`;
  objects.forEach((body, index) => {
    xref += `${String(pdf.length).padStart(10, '0')} 00000 n \n`;
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const trailer = `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
  return new TextEncoder().encode(pdf + xref + trailer);
}

test('PDF.js paints distinct pages from the same in-memory attachment', async t => {
  let canvasApi;
  try {
    canvasApi = await import('@napi-rs/canvas');
  } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND' && !error.message.includes('Cannot find native binding')) throw error;
    return t.skip('Optional PDF.js canvas binding is unavailable');
  }
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data: twoPagePdf(), stopAtErrors: true });
  t.after(() => task.destroy());
  const pdf = await task.promise;
  assert.equal(pdf.numPages, 2);
  const canvas = canvasApi.createCanvas(200, 250);
  const pixel = (x, y) => [...canvas.getContext('2d').getImageData(x, y, 1, 1).data];
  for (const [number, color] of [[1, [255, 0, 0, 255]], [2, [0, 0, 255, 255]]]) {
    const page = await pdf.getPage(number);
    await page.render({ canvas, viewport: page.getViewport({ scale: 1 }) }).promise;
    assert.deepEqual(pixel(100, 125), color);
    assert.deepEqual(pixel(5, 5), [255, 255, 255, 255]);
    page.cleanup();
  }
});
