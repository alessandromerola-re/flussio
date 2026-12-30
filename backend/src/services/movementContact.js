// Resolve the counterparty of legacy postings without altering the ledger.
// All callers use alias t. A scalar result keeps pagination, totals and CSV
// independent of the number of receipts in a settlement.
export const movementContact = `COALESCE(t.contact_id, CASE
  WHEN t.rental_code IS NULL THEN NULL
  WHEN t.type = 'income' THEN (
    SELECT p.contact_id FROM rental_receipts r
    JOIN rental_terms l ON l.company_id=r.company_id AND l.contract_id=r.contract_id
    JOIN rental_parties p ON p.company_id=l.company_id AND p.id=l.tenant_id
    WHERE r.company_id=t.company_id AND r.movement_id=t.id AND r.code=t.rental_code
  )
  WHEN t.type = 'expense' THEN (
    SELECT CASE
      WHEN o.kind='payout' THEN owner.contact_id
      WHEN o.kind IN ('reverse','refund') THEN (
        -- Every source must resolve to the same party. Missing links or
        -- mixed beneficiaries must not be assigned to an arbitrary tenant.
        SELECT CASE WHEN count(*)=count(p.contact_id) AND min(p.id)=max(p.id)
                    THEN min(p.contact_id) END
        FROM rental_outflow_items i
        LEFT JOIN rental_receipts r ON r.company_id=i.company_id AND r.id=i.receipt_id
        LEFT JOIN rental_carryovers b ON b.company_id=i.company_id AND b.id=i.carry_id AND b.status='confirmed'
        LEFT JOIN rental_terms l ON l.company_id=i.company_id AND l.contract_id=COALESCE(r.contract_id,b.contract_id)
        LEFT JOIN rental_parties p ON p.company_id=l.company_id AND p.id=l.tenant_id
        WHERE i.company_id=o.company_id AND i.outflow_id=o.id
      )
    END
    FROM rental_outflows o
    LEFT JOIN rental_parties owner ON owner.company_id=o.company_id AND owner.id=o.owner_id
    WHERE o.company_id=t.company_id AND o.movement_id=t.id AND o.code=t.rental_code
  )
END)`;
