import { useRef, useState } from 'react';
import { scanReceiptSheet } from '../utils/scanReceiptSheet.js';
import { QRCodeSVG } from 'qrcode.react';

function monthNames(locale) {
  const formatter = new Intl.DateTimeFormat(locale, {month:'long', timeZone:'UTC'});
  return Array.from({length:12}, (_,index) => {
    const name = formatter.format(Date.UTC(2020,index));
    return name[0].toUpperCase()+name.slice(1);
  });
}
const monthsIT = monthNames('it');
const monthsEN = monthNames('en');

export function printedMonths(lines, locale = 'it') {
  const names = /^en(-|$)/i.test(locale) ? monthsEN : monthsIT;
  // Month indices keep December and January adjacent without bridging unpaid gaps.
  const months = lines.map(({month}) => {
    const [year,number] = month.split('-').map(Number);
    return year * 12 + number - 1;
  });
  const ranges = [];
  for (const month of [...new Set(months)].sort((a,b)=>a-b)) {
    const last = ranges.at(-1);
    if (last && last.to + 1 === month) last.to = month;
    else ranges.push({from:month,to:month});
  }
  return ranges.map(({from,to}) => {
    const firstYear = Math.floor(from / 12);
    const lastYear = Math.floor(to / 12);
    const end = names[to % 12] + ' ' + lastYear;
    if (from === to) return end;
    return names[from % 12] + (firstYear === lastYear ? '' : ' ' + firstYear) + ' – ' + end;
  }).join(' · ');
}

export function ReceiptMark({code}) {
  return <div className="receipt-mark">
    <QRCodeSVG value={code} level="H" marginSize={4} size={120} fgColor="#000000" bgColor="#FFFFFF"/>
  </div>;
}

export function findReceipt(rows,data) {
  if (typeof data!=='string' || !/^\d{4}-(?:[A-Z0-9]{4}-[A-Z0-9]{4}|[A-Z0-9]{10})$/.test(data)) return null;
  return rows.find(r=>!r.carry && r.code===data);
}

async function decode(file) {
  const {default:scan} = await import('jsqr');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
    canvas.width = Math.round(bitmap.width*scale);
    canvas.height = Math.round(bitmap.height*scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return scanReceiptSheet(ctx,scan);
  } finally { bitmap.close(); }
}

export function ReceiptReader({rows,open,label}) {
  const input = useRef(null);
  const [message,setMessage] = useState('');
  async function read(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setMessage('scanning');
    try {
      const {code,ambiguous} = await decode(file);
      if (!input.current) return;
      if (ambiguous) return setMessage('scanAmbiguous');
      const match = findReceipt(rows,code);
      if (!match) return setMessage(match===null?'scanFailed':'scanMissing');
      setMessage('');
      open(match);
    } catch { setMessage('scanFailed'); }
  }
  return <div>
    <input hidden style={{display:"none"}} ref={input} type="file" accept="image/*" aria-label={label('scanHint')} onChange={read}/>
    <button type="button" className="ghost" disabled={message==='scanning'}
      onClick={()=>input.current.click()}>{label('scan')}</button>
    {message && <small role="status">{label(message)}</small>}
  </div>;
}
