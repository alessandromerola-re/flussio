import { useRef, useState } from 'react';
import { scanReceiptSheet } from '../utils/scanReceiptSheet.js';
import { QRCodeSVG } from 'qrcode.react';

const monthName = new Intl.DateTimeFormat('it-IT', {month:'long', timeZone:'UTC'});
export function printedMonths(lines) {
  const years = new Map();
  for (const {month} of lines) {
    const [year,number] = month.split('-');
    if (!years.has(year)) years.set(year,new Set());
    years.get(year).add(Number(number));
  }
  return [...years].sort(([a],[b])=>a.localeCompare(b)).map(([year,months])=>{
    const names = [...months].sort((a,b)=>a-b).map(n=>{
      const name = monthName.format(Date.UTC(2020,n-1));
      return name[0].toUpperCase()+name.slice(1);
    });
    return names.join('-')+' '+year;
  }).join(' · ');
}

export function ReceiptMark({code,logo}) {
  return <div className="receipt-mark">
    <QRCodeSVG value={code} level="H" marginSize={4} size={120}/>
    {logo && <img alt="" src={logo} onError={e=>{ e.currentTarget.hidden=true; }}/>}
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
