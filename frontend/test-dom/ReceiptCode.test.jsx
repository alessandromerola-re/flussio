import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { it, expect } from 'vitest';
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

it.each(['2026-CAEMCHE7L7','2026-ABCD-EFGH','2027-89XY-3N5B'])('reads the printed SVG modules with a central logo mask for %s',code=>{
  const holder=document.createElement('div');
  holder.innerHTML=renderToStaticMarkup(<ReceiptMark code={code} logo="test.png"/>);
  const size=Number(holder.querySelector('svg').getAttribute('viewBox').split(' ')[2]);
  const scale=6, side=size*scale;
  const pixels=new Uint8ClampedArray(side*side*4).fill(255);
  const path=holder.querySelector('svg path:last-child').getAttribute('d');
  for(const [,x,y,n] of path.matchAll(/M(\d+)[, ](\d+) *h(\d+)v1/g)){
    for(let i=Number(x)*scale;i<(Number(x)+Number(n))*scale;i++)
      for(let j=Number(y)*scale;j<(Number(y)+1)*scale;j++){
        if(Math.hypot(i-side/2,j-side/2)<side*2.25/28)continue;
        const k=4*(i+j*side);
        pixels.fill(0,k,k+3);
      }
  }
  const value=jsQR(pixels,side,side)?.data;
  expect(value).toBe(code);
  expect(findReceipt([{code}],value)).toEqual({code});
  expect(findReceipt([],value)).toBeUndefined();
  expect(findReceipt([{code,carry:true}],value)).toBeUndefined();
  expect(findReceipt([],'https://example.com')).toBeNull();
});
