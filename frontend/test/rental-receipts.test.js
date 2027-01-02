import test from 'node:test';
import assert from 'node:assert/strict';
import { amountInWords, periods, oldestDue, receiptIndex, yearOptions } from '../src/utils/rentalReceipts.js';

test('proposes oldest open month, honours holidays and keeps each contract distinct',()=>{
  const contract = {id:1,first_due:'2024-12-01',monthly_rent:'60.20',end_date:'2025-03-15',
    prices:[{month:'2025-01',kind:'exception',amount:'0'},{month:'2025-02',kind:'rate',amount:'80'}]};
  const index = receiptIndex([{contract_id:1,snapshot:{lines:[{month:'2024-12'}]}},
    {contract_id:2,snapshot:{lines:[{month:'2025-02'}]}}]);
  assert.equal(oldestDue(contract,'2025-01-30',index),null);
  const next=oldestDue(contract,'2027-01-01',index);
  assert.equal(next.month,'2025-02');
  assert.equal(next.cents,8000);
  assert.equal(yearOptions(contract,2025,index).filter(l=>l.available).length,2);
  assert.equal(periods(['2024-12','2025-01','2025-02','2025-05'].map(month=>({month}))),'12/2024, 01–02/2025, 05/2025');
});

test('Italian amount on the two signed copies includes cents',()=>{
  assert.equal(amountInWords(6050),'sessanta/50');
  assert.equal(amountInWords(18001),'centottanta/01');
  assert.equal(amountInWords(102300),'milleventitré/00');
  assert.equal(amountInWords(200000000),'due milioni/00');
  assert.equal(amountInWords(14_000),'centoquaranta/00');
  assert.equal(amountInWords(1),'zero/01');
  assert.equal(amountInWords(100_100_000_003),'un miliardo un milione/03');
  assert.equal(amountInWords(999_999_999_999),
    'nove miliardi novecentonovantanove milioni novecentonovantanovemilanovecentonovantanove/99');
});
