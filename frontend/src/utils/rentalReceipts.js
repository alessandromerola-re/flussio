import { openingMark } from './rentalOpening.js';
import { monthKey, monthlyPlan } from './rentalRegister.js';

export const euro = cents => (cents/100).toLocaleString('it-IT',{style:'currency',currency:'EUR'});
export const monthLabel = key => key.slice(5,7)+'/'+key.slice(0,4);
export const dayLabel = date => date.split('-').reverse().join('/');
export const totalCents = lines => lines.reduce((sum,line)=>sum+line.cents,0);

export function cashCountLabel(count, includesOpening) {
  if (includesOpening) return count === 1 ? 'carryItem' : 'carryItems';
  return count === 1 ? 'receipt' : 'receipts';
}

export const balance = r => r.balance_cents ?? r.cents;
export const centsOf = text => /^\d{1,10}([.,]\d{1,2})?$/.test(text)
  ? Math.round(Number(text.replace(',','.'))*100) : 0;
export const eligibleCash = (r, registry) => r.method==='cash' && !r.pending && !r.settled &&
  !r.reversed && balance(r)>0 && (r.holder_id ?? r.operator_id)===registry.operator_id;

export function receiptIndex(receipts = []) {
  const index = new Map();
  for (const receipt of receipts) {
    if (receipt.carry || receipt.reversed || receipt.kind==='deposit') continue;
    for (const line of receipt.snapshot.lines) index.set(receipt.contract_id + '/' + line.month,receipt);
  }
  return index;
}

export function yearOptions(contract, year, index) {
  return monthlyPlan(contract,year).map((cents,i) => {
    const month = monthKey(year,i+1);
    const paid = index.has(contract.id+'/'+month);
    const mark = !paid && cents>0 && openingMark(contract,month);
    return { month,cents,paid,available:!paid && !mark && cents>0,...(mark ? {mark} : {}) };
  });
}

// Without an explicit selection propose the oldest open instalment, including past years.
export function oldestDue(contract, today, index) {
  const first = Number(contract.first_due.slice(0,4));
  const until = Math.min(Number(today.slice(0,4)),Number(contract.end_date?.slice(0,4) || 9999));
  for (let year=first;year<=until;year++) {
    const row = yearOptions(contract,year,index).find(l=>l.available && l.month<=today.slice(0,7));
    if (row) return row;
  }
  return null;
}

export function requestKey() {
  // Works on the local HTTP installation, where randomUUID may not be available.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
}

function words(n) {
  const small = ['zero','uno','due','tre','quattro','cinque','sei','sette','otto','nove',
    'dieci','undici','dodici','tredici','quattordici','quindici','sedici','diciassette','diciotto','diciannove'];
  if (n<20) return small[n];
  if (n<100) {
    const tens = ['','','venti','trenta','quaranta','cinquanta','sessanta','settanta','ottanta','novanta'];
    const ten = tens[Math.floor(n/10)];
    return ([1,8].includes(n%10) ? ten.slice(0,-1) : ten) + (n%10 ? small[n%10] : '');
  }
  if (n<1000) {
    const tail = n%100;
    return (n>=200 ? small[Math.floor(n/100)] : '') +
      (tail===8 || (tail>=80 && tail<90) ? 'cent' : 'cento') + (tail ? words(tail) : '');
  }
  for (const [size,one,many] of [[1e9,'un miliardo',' miliardi'],[1e6,'un milione',' milioni'],[1000,'mille','mila']]) {
    if (n<size) continue;
    const count = Math.floor(n/size);
    return (count===1 ? one : words(count)+many) + (n%size ? (size===1000 ? '' : ' ')+words(n%size) : '');
  }
}

export function amountInWords(cents) {
  return words(Math.floor(cents/100)).replace(/(\w)tre\b/g,'$1tré') + '/' + String(cents%100).padStart(2,'0');
}

export function periods(lines) {
  const groups = [];
  for (const {month} of lines) {
    const last = groups.at(-1);
    if (last && last.to.slice(0,4)===month.slice(0,4) && Number(last.to.slice(5))+1===Number(month.slice(5))) last.to=month;
    else groups.push({from:month,to:month});
  }
  return groups.map(({from,to}) => from===to ? monthLabel(from) : from.slice(5)+'–'+monthLabel(to)).join(', ');
}
