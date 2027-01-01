import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import AppIcon from './AppIcon.jsx';

const timeLimit = 30000;

export default function PdfPreview({ blob }) {
  const { t } = useTranslation();
  const [pdf, setPdf] = useState(null);
  const [number, setNumber] = useState(1);
  const [drawn, setDrawn] = useState(null);
  const [zoom, setZoom] = useState(false);
  const [error, setError] = useState(null);
  const canvas = useRef(null);
  const viewport = useRef(null);

  useEffect(() => {
    let disposed = false;
    let task;
    const timeout = setTimeout(() => {
      disposed = true;
      task?.destroy();
      setError('pdfUnavailable');
    }, timeLimit);

    async function load() {
      try {
        const [{ openPdf }, data] = await Promise.all([import('../utils/pdfPreview.js'), blob.arrayBuffer()]);
        if (disposed) return;
        task = openPdf(new Uint8Array(data));
        const doc = await task.promise;
        if (!disposed) setPdf(doc);
      } catch (reason) {
        if (!disposed) setError(reason?.name === 'PasswordException' ? 'pdfProtected' : 'pdfUnavailable');
      } finally {
        clearTimeout(timeout);
      }
    }
    load();
    return () => {
      clearTimeout(timeout);
      if (!disposed) task?.destroy();
      disposed = true;
    };
  }, [blob]);

  useEffect(() => {
    if (!pdf) return;
    let disposed = false;
    let render;
    let page;
    const target = canvas.current;
    const timeout = setTimeout(() => {
      disposed = true;
      render?.cancel();
      setError('pdfUnavailable');
    }, timeLimit);

    async function draw() {
      try {
        const nextPage = await pdf.getPage(number);
        if (disposed) return;
        page = nextPage;
        const { width, height } = page.getViewport({ scale: 1 });
        // Render just the selected page. Cap both dimensions and total memory
        // independently of the PDF paper size, zoom or device pixel ratio.
        const scale = Math.min(1800 / width, 4096 / height, Math.sqrt(4000000 / (width * height)));
        if (!Number.isFinite(scale) || scale <= 0) throw new Error('Invalid PDF page size');
        const view = page.getViewport({ scale });
        target.width = Math.max(1, Math.floor(view.width));
        target.height = Math.max(1, Math.floor(view.height));
        render = page.render({ canvas: target, viewport: view });
        await render.promise;
        if (!disposed) {
          viewport.current.scrollTop = 0;
          viewport.current.scrollLeft = 0;
          setDrawn(number);
        }
      } catch {
        if (!disposed) setError('pdfUnavailable');
      } finally {
        clearTimeout(timeout);
      }
    }
    draw();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      render?.cancel();
      page?.cleanup();
    };
  }, [pdf, number]);

  if (error) return <p className="error" role="alert">{t('pages.movements.' + error)}</p>;

  const pageLabel = pdf && t('pages.movements.pdfPage', { page: number, total: pdf.numPages });
  const ready = drawn === number;
  const changePage = (next) => {
    if (next < 1 || next > pdf.numPages) return;
    setDrawn(null);
    setNumber(next);
  };
  return <div className="pdf-preview">
    {pdf && <div className="pdf-preview__controls">
      <button type="button" className="ghost" aria-label={t('pages.movements.previous')}
        aria-disabled={number === 1} onClick={() => changePage(number - 1)}>
        <AppIcon name="arrow-left" />
      </button>
      <span aria-live="polite">{pageLabel}</span>
      <button type="button" className="ghost" aria-label={t('pages.movements.next')}
        aria-disabled={number === pdf.numPages} onClick={() => changePage(number + 1)}>
        <AppIcon name="arrow-right" />
      </button>
      <button type="button" className="ghost" aria-label={t('pages.movements.pdfZoom')}
        aria-pressed={zoom} onClick={() => setZoom(value => !value)}>
        <AppIcon name="magnifying-glass" /><span>{zoom ? '200%' : '100%'}</span>
      </button>
    </div>}
    {!ready && <p role="status">{t('common.loading')}</p>}
    <div className="pdf-preview__viewport" ref={viewport} tabIndex={0} hidden={!ready}
      role="region" aria-label={pageLabel}>
      <canvas key={number} ref={canvas} role="img" aria-label={pageLabel} className={zoom ? 'is-zoomed' : ''} />
    </div>
  </div>;
}
