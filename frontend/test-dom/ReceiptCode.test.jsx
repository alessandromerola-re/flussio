import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { it, expect } from 'vitest';
import { scanReceiptSheet } from '../src/utils/scanReceiptSheet.js';
import jsQR from 'jsqr';
import { ReceiptMark, printedMonths, findReceipt } from '../src/pages/ReceiptCode.jsx';

it('prints only consecutive months as ranges in either language',()=>{
  const lines=['2026-05','2026-04','2026-04'].map(month=>({month}));
  expect(printedMonths(lines)).toBe('Aprile – Maggio 2026');
  expect(printedMonths(lines,'en-GB')).toBe('April – May 2026');
  expect(printedMonths(lines.slice(0,1))).toBe('Maggio 2026');
  expect(printedMonths([])).toBe('');
});

it('keeps gaps explicit across years without changing the source order',()=>{
  const lines=['2026-05','2025-12','2026-01','2026-02'].map(month=>({month}));
  expect(printedMonths(lines,'it-IT')).toBe('Dicembre 2025 – Febbraio 2026 · Maggio 2026');
  expect(printedMonths(lines,'en')).toBe('December 2025 – February 2026 · May 2026');
  expect(lines[0].month).toBe('2026-05');
});

it('fits 120 consecutive months in one range',()=>{
  const lines=Array.from({length:120},(_,i)=>({month:new Date(Date.UTC(2025,i)).toISOString().slice(0,7)}));
  expect(printedMonths(lines)).toBe('Gennaio 2025 – Dicembre 2034');
  expect(printedMonths(lines,'en')).toBe('January 2025 – December 2034');
});

it('prints a black QR on white without a logo and with a four-module quiet zone',()=>{
  const holder=document.createElement('div');
  holder.innerHTML=renderToStaticMarkup(<ReceiptMark code="2027-WPTC-EGE4"/>);
  expect(holder.querySelector('img, image')).toBeNull();
  const [background,modules]=holder.querySelectorAll('svg path');
  expect(background.getAttribute('fill')).toBe('#FFFFFF');
  expect(modules.getAttribute('fill')).toBe('#000000');
  expect(modules.getAttribute('d')).toMatch(/^M4[, ]4h/);
});

function raster(code,legacyLogo=false) {
  const holder=document.createElement('div');
  holder.innerHTML=renderToStaticMarkup(<ReceiptMark code={code}/>);
  const size=Number(holder.querySelector('svg').getAttribute('viewBox').split(' ')[2]);
  const scale=6, side=size*scale;
  const pixels=new Uint8ClampedArray(side*side*4).fill(255);
  const path=holder.querySelector('svg path:last-child').getAttribute('d');
  for(const [,x,y,n] of path.matchAll(/M(\d+)[, ](\d+) *h(\d+)v1/g)){
    for(let i=Number(x)*scale;i<(Number(x)+Number(n))*scale;i++)
      for(let j=Number(y)*scale;j<(Number(y)+1)*scale;j++){
        if(legacyLogo && Math.max(Math.abs(i-side/2),Math.abs(j-side/2))<side*2.25/28)continue;
        const k=4*(i+j*side);
        pixels.fill(0,k,k+3);
      }
  }
  return {pixels,side};
}

it.each(['2026-CAEMCHE7L7','2026-ABCD-EFGH','2027-89XY-3N5B'])('reads printed and legacy logo-masked codes for %s',code=>{
  const {pixels,side}=raster(code);
  const value=jsQR(pixels,side,side)?.data;
  expect(value).toBe(code);
  const legacy=raster(code,true);
  expect(jsQR(legacy.pixels,legacy.side,legacy.side)?.data).toBe(code);
  expect(findReceipt([{code}],value)).toEqual({code});
  expect(findReceipt([],value)).toBeUndefined();
  expect(findReceipt([{code,carry:true}],value)).toBeUndefined();
  expect(findReceipt([],'https://example.com')).toBeNull();
});

// Paint actual QR modules into a canvas-like fixture (jsdom has no canvas).
function sheet(rows,columns,marks) {
  const pixels=new Uint8ClampedArray(rows*columns*4).fill(255);
  for(const [x,y,code] of marks){
    const {side,pixels:qr}=raster(code);
    for(let i=0;i<side;i++) pixels.set(qr.subarray(i*side*4,(i+1)*side*4),((y+i)*columns+x)*4);
  }
  return {
    canvas:{width:columns,height:rows},
    getImageData(x,y,w,h){
      const data=new Uint8ClampedArray(w*h*4);
      for(let i=0;i<h;i++){
        const start=((y+i)*columns+x)*4;
        data.set(pixels.subarray(start,start+w*4),i*w*4);
      }
      return {data};
    }
  };
}

it('reads matching copies in portrait or landscape, including a missing copy',()=>{
  const code='2026-KZX2-5LL3';
  for(const ctx of [
    sheet(681,480,[[20,110,code],[20,450,code]]),
    sheet(480,681,[[110,20,code],[450,20,code]]),
    sheet(681,480,[[20,450,code]]),
    sheet(240,240,[[20,20,code]])
  ]) expect(scanReceiptSheet(ctx,jsQR)).toEqual({code});
});

it('does not silently select one of two different receipts',()=>{
  const ctx=sheet(680,480,[[20,110,'2026-ABCD-EFGH'],[20,450,'2026-KZX2-5LL3']]);
  expect(scanReceiptSheet(ctx,jsQR)).toEqual({ambiguous:true});
  expect(scanReceiptSheet(sheet(160,160,[]),jsQR).code).toBeUndefined();
});
