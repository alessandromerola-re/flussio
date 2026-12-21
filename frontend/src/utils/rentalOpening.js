import { monthKey, monthlyPlan } from './rentalRegister.js';

// A real receipt takes precedence. Blank historical cells remain suspended,
// even if a pre-existing receipt is later reversed or the term is extended.
export function openingMark(contract,month) {
  const opening=contract?.opening;
  if (!opening || opening.status==='cancelled') return null;
  const entry=opening.entries[month];
  if (month>=opening.cutoff && !entry) return null;
  if (opening.status==='draft') return 'openingDraft';
  if (entry?.state==='paid') return month>=opening.cutoff ? 'openingAdvance' : 'openingPaid';
  return entry?.state==='due' ? null : 'toCheck';
}

export function openingPlan(contract,cutoff,receipts,entries) {
  const rows=[];
  const last=[cutoff,...Object.keys(entries)].sort().at(-1);
  const end=contract.end_date?.slice(0,7);
  for (let y=Number(contract.first_due.slice(0,4)); y<=Number((end && end<last ? end : last).slice(0,4)); y++) {
    monthlyPlan(contract,y).forEach((cents,i)=>{
      const month=monthKey(y,i+1);
      const entry=entries[month];
      if (!cents || (month>=cutoff && !entry)) return;
      const receipt=receipts.get(contract.id+'/'+month);
      const kind=receipt ? 'openingReceipt' : !entry || entry.cents!==cents ? 'openingBlank' :
        entry.state==='due' ? 'openingDue' : entry.state==='review' ? 'toCheck' :
          month>=cutoff ? 'openingAdvance' : 'openingPaid';
      rows.push({month,cents,kind,receipt,entry});
    });
  }
  return rows;
}

export function openingChanges(previous,entries) {
  return [...new Set([...Object.keys(previous),...Object.keys(entries)])].sort().flatMap(month=>{
    const before=previous[month], after=entries[month];
    return before?.state===after?.state && before?.cents===after?.cents && before?.source===after?.source
      ? [] : [{month,before,after}];
  });
}
