import { randomUUID } from 'node:crypto';
import { fail, identifier } from './rentalRegistry.js';

const nameOf = p => p.business_name || [p.last_name,p.first_name].join(' ');
const code = () => 'CT-'+randomUUID();

// A linked contact has one editor for shared fields. Take the same contact lock
// as the CSV and finance endpoints, then recheck membership after any wait.
export async function lockedContact(db,company,id) {
  const {rows:[contact]}=await db.query(
    'SELECT *,xmin::text AS version FROM contacts WHERE company_id=$1 AND id=$2 FOR UPDATE',[company,id]);
  if (!contact) fail('NOT_FOUND',404);
  const {rows:[linked]}=await db.query(
    'SELECT id FROM rental_parties WHERE company_id=$1 AND contact_id=$2',[company,id]);
  return {...contact,party_id:linked?.id};
}

export async function directoryChoices(db,company) {
  const {rows}=await db.query(`SELECT c.id,c.name,c.phone,c.email,c.external_id,c.xmin::text AS version
    FROM contacts c WHERE c.company_id=$1 AND c.is_active AND NOT EXISTS
    (SELECT 1 FROM rental_parties p WHERE p.company_id=c.company_id AND p.contact_id=c.id)
    ORDER BY c.name,c.id`,[company]);
  return rows;
}

// Existing unassigned parties remain pending until an administrator explicitly
// reviews them. A disabled or stale browser must not reconcile on a normal edit.
export async function linkParty(db,company,before,party,decision,admin) {
  if (before?.contact_id) {
    if (decision?.action==='detach') {
      if (!admin || decision.id!==before.contact_id) fail('RENTAL_RESTRICTED',403);
      const used=await db.query(`SELECT 1 FROM rental_terms l
        JOIN rental_receipts r ON r.company_id=l.company_id AND r.contract_id=l.contract_id
        JOIN transactions t ON t.company_id=r.company_id AND t.id=r.movement_id
        WHERE l.company_id=$1 AND l.tenant_id=$2 AND t.contact_id=$3 LIMIT 1`,
      [company,before.id,before.contact_id]);
      if (used.rowCount) fail('RENTAL_CONTACT_USED',409);
      return {id:null,action:'detach'};
    }
    if (decision) fail('RENTAL_STALE',409);
    const old=await lockedContact(db,company,before.contact_id);
    const name=nameOf(before)===nameOf(party) ? old.name : nameOf(party);
    await db.query('UPDATE contacts SET name=$3,email=$4,phone=$5 WHERE company_id=$1 AND id=$2',
      [company,old.id,name,party.email,party.phone]);
    return {id:old.id,action:'update'};
  }
  if (before && !decision) return {id:null,action:'pending'};
  if (before && !admin) fail('RENTAL_RESTRICTED',403);
  if (decision?.action==='link') {
    const old=await lockedContact(db,company,identifier(decision.id));
    if (old.party_id || !old.is_active || decision.version!==old.version) fail('RENTAL_STALE',409);
    if (!admin && (old.email!==party.email || old.phone!==party.phone ||
        ![nameOf(party),[party.first_name,party.last_name].join(' ')].some(n=>
          n.trim().toLowerCase()===old.name.trim().toLowerCase()))) fail('RENTAL_RESTRICTED',403);
    // Keep the original display name, accounting category and external references.
    await db.query(`UPDATE contacts SET email=$3,phone=$4,
      external_id=COALESCE(NULLIF(external_id,''),$5) WHERE company_id=$1 AND id=$2`,
    [company,old.id,party.email,party.phone,code()]);
    return {id:old.id,action:'link',previous:{email:old.email,phone:old.phone}};
  }
  if (decision && decision.action!=='create') fail('RENTAL_INVALID');
  // Never pick an ID from a name, a household phone or a common inbox.
  if (!decision || !admin) {
    // A delegate cannot override a duplicate warning for an existing profile.
    if (!admin) {
      const match=await db.query(`SELECT 1 FROM rental_parties WHERE company_id=$1 AND
        (lower(COALESCE(business_name,concat_ws(' ',last_name,first_name)))=lower($2)
          OR lower(email)=lower($3) OR phone=$4) LIMIT 1`,[company,nameOf(party),party.email,party.phone]);
      if (match.rowCount) fail('RENTAL_CONTACT_REVIEW',409);
    }
    const conflict=await db.query(`SELECT 1 FROM contacts c WHERE c.company_id=$1 AND
      (lower(btrim(c.name)) IN (lower($2),lower($3)) OR lower(c.email)=lower($4) OR c.phone=$5)
      AND NOT EXISTS (SELECT 1 FROM rental_parties p WHERE p.company_id=c.company_id AND p.contact_id=c.id)
      LIMIT 1`,[company,nameOf(party),[party.first_name,party.last_name].join(' '),party.email,party.phone]);
    if (conflict.rowCount) fail('RENTAL_CONTACT_REVIEW',409);
  }
  const {rows:[contact]}=await db.query(`INSERT INTO contacts(company_id,name,email,phone,external_id)
    VALUES($1,$2,$3,$4,$5) RETURNING id`,[company,nameOf(party),party.email,party.phone,code()]);
  return {id:contact.id,action:'create'};
}
