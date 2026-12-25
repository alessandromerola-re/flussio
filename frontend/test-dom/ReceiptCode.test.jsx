import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { it, expect } from 'vitest';
import { scanReceiptSheet } from '../src/utils/scanReceiptSheet.js';
import jsQR from 'jsqr';
import { ReceiptMark, printedMonths, findReceipt } from '../src/pages/ReceiptCode.jsx';
import { prioritizeUnits } from '../src/utils/rentalLocations.js';

it('renders named months by year without inventing months in gaps',()=>{
  const lines=['2025-12','2026-01','2026-02','2026-05'].map(month=>({month}));
  expect(printedMonths(lines)).toBe('Dicembre 2025 · Gennaio-Febbraio-Maggio 2026');
});

it('prioritizes the exact unit number over tenant matches',()=>{
  expect(prioritizeUnits([{unit_number:'6B'},{unit_number:'019'}],'019')[0].unit_number).toBe('019');
});

function raster(code) {
  const holder=document.createElement('div');
  holder.innerHTML=renderToStaticMarkup(<ReceiptMark code={code} logo="test.png"/>);
  const size=Number(holder.querySelector('svg').getAttribute('viewBox').split(' ')[2]);
  const scale=6, side=size*scale;
  const pixels=new Uint8ClampedArray(side*side*4).fill(255);
  const path=holder.querySelector('svg path:last-child').getAttribute('d');
  for(const [,x,y,n] of path.matchAll(/M(\d+)[, ](\d+) *h(\d+)v1/g)){
    for(let i=Number(x)*scale;i<(Number(x)+Number(n))*scale;i++)
      for(let j=Number(y)*scale;j<(Number(y)+1)*scale;j++){
        if(Math.max(Math.abs(i-side/2),Math.abs(j-side/2))<side*2.25/28)continue;
        const k=4*(i+j*side);
        pixels.fill(0,k,k+3);
      }
  }
  return {pixels,side};
}

it.each(['2026-CAEMCHE7L7','2026-ABCD-EFGH','2027-89XY-3N5B'])('reads the printed SVG modules with a central logo mask for %s',code=>{
  const {pixels,side}=raster(code);
  const value=jsQR(pixels,side,side)?.data;
  expect(value).toBe(code);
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
