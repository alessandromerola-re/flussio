import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import Modal from '../components/Modal.jsx';
import AppIcon from '../components/AppIcon.jsx';
import { ReceiptSheet } from './ReceiptDocument.jsx';
import '../styles/receiptOutput.css';

function Options({ title, choices, selected, change }) {
  return <div role="group" aria-label={title} className="receipt-options">
    {choices.map((name, index) => <button key={name} type="button" className="ghost"
      aria-pressed={selected === Boolean(index)} onClick={() => change(Boolean(index))}>{name}</button>)}
  </div>;
}

// Scale a real-size layout only on screen. On narrow phones the user can
// choose 1:1 with horizontal scrolling, without changing printed dimensions.
function Preview({ label, ...props }) {
  const viewport = useRef(null);
  const sheet = useRef(null);
  const [zoom, setZoom] = useState(false);
  const [fit, setFit] = useState({ scale: 1, height: undefined });
  useLayoutEffect(() => {
    const paper = sheet.current;
    const frame = viewport.current;
    function resize() {
      if (!paper.offsetWidth || !frame.clientWidth) return;
      const scale = Math.min(1, frame.clientWidth / paper.offsetWidth);
      setFit({ scale, height: Math.ceil(paper.offsetHeight * scale) });
    }
    resize();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(resize);
    observer.observe(frame);
    observer.observe(paper);
    return () => observer.disconnect();
  }, []);
  const canZoom = fit.scale < .95;
  const enlarged = zoom && canZoom;
  return <>
    <div className="receipt-tip">
      <span>{label(props.archive ? 'receiptArchiveHint' : 'receiptHint')}</span>
      {canZoom && <button className="rent-text" type="button" aria-pressed={zoom}
        onClick={() => setZoom(value => !value)}>{label(zoom ? 'receiptFit' : 'receiptZoom')}</button>}
    </div>
    <div className="receipt-canvas">
      <div ref={viewport} className="receipt-viewport" tabIndex={enlarged ? 0 : undefined}
        role="region" aria-label={label('receiptPreview')} data-zoom={enlarged || undefined}>
        <div className="receipt-scale" style={enlarged ? undefined :
          { height: fit.height, '--paper-scale': fit.scale }}>
          <ReceiptSheet {...props} label={label} preview sheetRef={sheet}/>
        </div>
      </div>
    </div>
  </>;
}

export default function ReceiptOutput({ receipt, label, previewOpen, back }) {
  const { i18n } = useTranslation();
  const [archive, setArchive] = useState(true);
  const [monochrome, setMonochrome] = useState(false);
  const [extended, setExtended] = useState(false);
  const sheet = useRef(null);
  const locale = i18n?.language || 'it';
  const props = { receipt, label, locale, archive, monochrome, extended };

  useLayoutEffect(() => {
    const copies = [...sheet.current.querySelectorAll('.rent-copy')];
    function measure() {
      if (window.matchMedia?.('print').matches) return;
      // The hidden print portal keeps its standard proportions on screen even
      // when the visible preview reflows. Allow for fractional CSS pixels.
      setExtended(copies.some(copy => {
        const { width, height } = copy.getBoundingClientRect();
        return width > 0 && height > width * 130.3 / 190;
      }));
    }
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    copies.forEach(copy => observer.observe(copy));
    return () => observer.disconnect();
  }, [archive, monochrome, receipt, locale]);

  return <>
    {createPortal(<ReceiptSheet {...props} sheetRef={sheet}/>, document.body)}
    {previewOpen && <Modal isOpen title={label('receiptPreview')} onClose={back} className="rent-modal receipt-output">
      <h2>{label('receiptPreview')}</h2>
      <div className="receipt-controls">
        <Options title={label('receiptCopies')} choices={[label('receiptClient'), label('receiptBoth')]}
          selected={archive} change={setArchive}/>
        <Options title={label('receiptLook')} choices={[label('receiptColor'), label('receiptMono')]}
          selected={monochrome} change={setMonochrome}/>
      </div>
      {extended && <p className="rent-warning" role="status">{label('receiptExtended')}</p>}
      <Preview {...props}/>
      <div className="modal-actions">
        <button type="button" className="ghost" onClick={back}>
          <AppIcon name="arrow-left" size={18}/>{label('receiptBack')}
        </button>
        <button type="button" className="rent-primary" onClick={() => window.print()}>
          <AppIcon name="printer" size={18}/>{label('receiptOutput')}
        </button>
      </div>
    </Modal>}
  </>;
}
