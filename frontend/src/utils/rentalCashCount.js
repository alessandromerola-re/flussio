// Denominations, balances and comparisons stay in integer cents. A blank
// count is distinct from explicitly entering zero for an empty drawer.
export const notes = [50000,20000,10000,5000,2000,1000,500];
export const coins = [200,100,50,20,10,5,2,1];

export function countCash(quantities) {
  let total=null;
  for (const cents of [...notes,...coins]) {
    const value=quantities[cents];
    if (value==null || value==='') continue;
    if (!/^\d{1,7}$/.test(value)) return {invalid:true,total:null};
    total=(total ?? 0)+Number(value)*cents;
  }
  return {invalid:false,total};
}
