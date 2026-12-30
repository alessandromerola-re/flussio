import { once } from 'node:events';
import express from 'express';
import { assertModuleLinkChanges, parseModuleLinks, requireTransactionFilterModules } from '../modules/access.js';
import { lockCompanyModules } from '../modules/registry.js';
import { canRole, getRole } from '../middleware/permissions.js';
import { getClient, query } from '../db/index.js';
import { writeAuditLog } from '../services/audit.js';
import { validMovementAllocation } from '../utils/movementValidation.js';
import { formatDateISO, isValidISODate } from '../utils/dateParse.js';
import { movementContact } from '../services/movementContact.js';

const router = express.Router();
const contactJoin = `LEFT JOIN contacts ct ON ct.company_id=t.company_id AND ct.id=${movementContact}`;

const isValidDirection = (direction) => direction === 'in' || direction === 'out';

const getAccountDelta = (direction, amount) => (direction === 'in' ? amount : -amount);

const parseInteger = (value) => {
  if (value == null || value === '') {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    return null;
  }
  return parsed;
};

const parseOptionalForeignKey = (value) => {
  if (value == null || value === '') {
    return { value: null, valid: true };
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return { value: null, valid: false };
  }

  return { value: parsed, valid: true };
};

const parseLimit = (value, fallback, max) => {
  if (value == null || value === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > max) {
    return null;
  }
  return parsed;
};

const buildTransactionsFilters = (filters = {}, companyId, options = {}) => {
  const maxLimit = options.maxLimit ?? 200;
  const defaultLimit = options.defaultLimit ?? 30;
  const maxOffset = options.maxOffset ?? 5000;

  const where = ['t.company_id = $1'];
  const params = [companyId];
  for (const key of ['cashflow_only','include_category_children','missing_account','missing_category','missing_contact','missing_job','missing_property']) {
    if (filters[key] != null && filters[key] !== '' && !['0','1'].includes(String(filters[key]))) return { error: true };
  }
  if (String(filters.cashflow_only) === '1') where.push("t.type IN ('income','expense')");
  for (const dimension of ['category','contact','job','property']) {
    if (String(filters[`missing_${dimension}`]) === '1') where.push(dimension==='contact' ? `ct.id IS NULL` : `t.${dimension}_id IS NULL`);
  }
  if (String(filters.missing_account) === '1') where.push('NOT EXISTS (SELECT 1 FROM transaction_accounts missing_ta JOIN accounts missing_a ON missing_a.id = missing_ta.account_id AND missing_a.company_id = t.company_id WHERE missing_ta.transaction_id = t.id)');
  if (filters.description_q != null && filters.description_q !== '') {
    if (typeof filters.description_q !== 'string') return { error: true };
    params.push(`%${filters.description_q.trim()}%`);
    where.push(`COALESCE(t.description,'') ILIKE $${params.length}`);
  }

  if (filters.date_from) {
    if (!isValidISODate(filters.date_from)) {
      return { error: true };
    }
    params.push(filters.date_from);
    where.push(`t.date >= $${params.length}`);
  }

  if (filters.date_to) {
    if (!isValidISODate(filters.date_to)) {
      return { error: true };
    }
    params.push(filters.date_to);
    where.push(`t.date <= $${params.length}`);
  }

  if (filters.type) {
    if (!['income', 'expense', 'transfer'].includes(filters.type)) {
      return { error: true };
    }
    params.push(filters.type);
    where.push(`t.type = $${params.length}`);
  }

  const accountId = parseInteger(filters.account_id);
  if (filters.account_id != null && filters.account_id !== '' && accountId == null) {
    return { error: true };
  }
  if (accountId != null) {
    params.push(accountId);
    where.push(
      `EXISTS (SELECT 1 FROM transaction_accounts ta2 JOIN accounts account_filter ON account_filter.id = ta2.account_id AND account_filter.company_id = t.company_id WHERE ta2.transaction_id = t.id AND ta2.account_id = $${params.length})`
    );
  }

  const categoryId = parseInteger(filters.category_id);
  if (filters.category_id != null && filters.category_id !== '' && categoryId == null) {
    return { error: true };
  }
  if (categoryId != null) {
    params.push(categoryId);
    where.push(String(filters.include_category_children) === '1' ? `t.category_id IN (
      WITH RECURSIVE report_categories AS (
        SELECT id FROM categories WHERE company_id = $1 AND id = $${params.length}
        UNION
        SELECT child.id FROM categories child JOIN report_categories parent ON parent.id = child.parent_id WHERE child.company_id = $1
      ) SELECT id FROM report_categories
    )` : `t.category_id = $${params.length}`);
  }

  const contactId = parseInteger(filters.contact_id);
  if (filters.contact_id != null && filters.contact_id !== '' && contactId == null) {
    return { error: true };
  }
  if (contactId != null) {
    params.push(contactId);
    where.push(`ct.id = $${params.length}`);
  }

  const propertyId = parseInteger(filters.property_id);
  if (filters.property_id != null && filters.property_id !== '' && propertyId == null) {
    return { error: true };
  }
  if (propertyId != null) {
    params.push(propertyId);
    where.push(`t.property_id = $${params.length}`);
  }

  const jobId = parseInteger(filters.job_id);
  if (filters.job_id != null && filters.job_id !== '' && jobId == null) {
    return { error: true };
  }
  if (jobId != null) {
    params.push(jobId);
    where.push(`t.job_id = $${params.length}`);
  }

  for (const [key, column] of [['recurring_template_id', 'recurring_template_id'], ['transaction_id', 'id']]) {
    if (filters[key] == null || filters[key] === '') continue;
    const id = parseInteger(filters[key]);
    if (id == null || id <= 0 || id > 2147483647) return { error: true };
    params.push(id);
    where.push(`t.${column} = $${params.length}`);
  }

  if (filters.q != null && filters.q !== '') {
    if (typeof filters.q !== 'string') {
      return { error: true };
    }
    const searchValue = filters.q.trim();
    if (searchValue) {
      params.push(`%${searchValue}%`);
      const searchParam = `$${params.length}`;
      where.push(`(
        COALESCE(t.description, '') ILIKE ${searchParam}
        OR EXISTS (SELECT 1 FROM categories c2 WHERE c2.id = t.category_id AND c2.company_id = t.company_id AND c2.name ILIKE ${searchParam})
        OR ct.name ILIKE ${searchParam}
        OR EXISTS (SELECT 1 FROM properties p2 WHERE p2.id = t.property_id AND p2.company_id = t.company_id AND p2.name ILIKE ${searchParam})
        OR EXISTS (
          SELECT 1 FROM jobs j2
          WHERE j2.id = t.job_id AND j2.company_id = t.company_id
            AND (COALESCE(j2.title, '') ILIKE ${searchParam} OR COALESCE(j2.name, '') ILIKE ${searchParam})
        )
        OR EXISTS (
          SELECT 1
          FROM transaction_accounts ta3
          JOIN accounts a3 ON a3.id = ta3.account_id
          WHERE ta3.transaction_id = t.id
            AND a3.company_id = t.company_id
            AND a3.name ILIKE ${searchParam}
        )
      )`);
    }
  }


  if (filters.is_recurring != null && filters.is_recurring !== '') {
    if (!['0', '1', 0, 1, 'true', 'false', true, false].includes(filters.is_recurring)) {
      return { error: true };
    }
    where.push(
      String(filters.is_recurring) === '1' || String(filters.is_recurring) === 'true'
        ? 't.recurring_template_id IS NOT NULL'
        : 't.recurring_template_id IS NULL'
    );
  }

  if (filters.has_attachments != null && filters.has_attachments !== '') {
    if (!['0', '1', 0, 1, 'true', 'false', true, false].includes(filters.has_attachments)) {
      return { error: true };
    }
    where.push(
      String(filters.has_attachments) === '1' || String(filters.has_attachments) === 'true'
        ? 'EXISTS (SELECT 1 FROM attachments att WHERE att.transaction_id = t.id)'
        : 'NOT EXISTS (SELECT 1 FROM attachments att WHERE att.transaction_id = t.id)'
    );
  }

  const limit = parseLimit(filters.limit, defaultLimit, maxLimit);
  if (limit == null) {
    return { error: true };
  }

  const offset = parseLimit(filters.offset, 0, maxOffset);
  if (offset == null) {
    return { error: true };
  }

  const sortFields = {
    date: 't.date',
    amount: 'ABS(t.amount_total)',
    description: "COALESCE(t.description, '')",
    type: 't.type',
  };
  const sortBy = filters.sort_by || 'date';
  const sortDirection = String(filters.sort_dir || 'desc').toLowerCase();
  if (!Object.hasOwn(sortFields, sortBy) || !['asc', 'desc'].includes(sortDirection)) {
    return { error: true };
  }

  return {
    whereSql: where.join(' AND '),
    params,
    limit,
    offset,
    orderBySql: `${sortFields[sortBy]} ${sortDirection.toUpperCase()}, t.id ${sortDirection.toUpperCase()}`,
  };
};

const getTransactionsQuery = ({ whereSql, orderBySql, includePagination = true, limitParamIndex, offsetParamIndex }) => `
  SELECT
    t.*,
    ct.id AS contact_id,
    c.name AS category_name,
    ct.name AS contact_name,
    p.name AS property_name,
    p.external_id AS property_external_id,
    COALESCE(j.title, j.name) AS job_name,
    rt.title AS recurring_template_title,
    (
      SELECT u.email
      FROM audit_log al
      LEFT JOIN users u ON u.id = al.user_id
      WHERE al.company_id = t.company_id
        AND al.entity_type = 'movements'
        AND al.action = 'create'
        AND al.entity_id = t.id::text
      ORDER BY al.created_at ASC
      LIMIT 1
    ) AS created_by_name,
    (
      SELECT COUNT(*)::int
      FROM attachments att
      WHERE att.transaction_id = t.id
    ) AS attachment_count,
    COALESCE(
      json_agg(
        json_build_object(
          'account_id', ta.account_id,
          'direction', ta.direction,
          'amount', ta.amount,
          'account_name', a.name
        ) ORDER BY ta.id
      ) FILTER (WHERE ta.id IS NOT NULL),
      '[]'::json
    ) AS accounts
  FROM transactions t
  LEFT JOIN categories c ON t.category_id = c.id AND c.company_id = t.company_id
  ${contactJoin}
  LEFT JOIN properties p ON t.property_id = p.id AND p.company_id = t.company_id
  LEFT JOIN jobs j ON t.job_id = j.id AND j.company_id = t.company_id
  LEFT JOIN recurring_templates rt ON t.recurring_template_id = rt.id AND rt.company_id = t.company_id
  LEFT JOIN transaction_accounts ta ON t.id = ta.transaction_id
  LEFT JOIN accounts a ON ta.account_id = a.id AND a.company_id = t.company_id
  WHERE ${whereSql}
  GROUP BY t.id, c.name, ct.id, ct.name, p.name, p.external_id, j.title, j.name, rt.title
  ORDER BY ${orderBySql}
  ${includePagination ? `LIMIT $${limitParamIndex} OFFSET $${offsetParamIndex}` : ''}
`;

const csvEscape = (value) => {
  const stringValue = value == null ? '' : String(value);
  if (/[;"\n\r]/.test(stringValue)) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }
  return stringValue;
};

const lockCompanyAccounts = async (client, companyId, accountIds) => {
  if (accountIds.length === 0) {
    return;
  }

  const accountResult = await client.query(
    `
    SELECT id
    FROM accounts
    WHERE company_id = $1 AND id = ANY($2::int[])
    ORDER BY id
    FOR UPDATE
    `,
    [companyId, accountIds]
  );

  if (accountResult.rowCount !== accountIds.length) {
    const error = new Error('Account not found in company');
    error.status = 400;
    error.error_code = 'VALIDATION_MISSING_FIELDS';
    throw error;
  }
};

const validateTransactionRefs = async (client, companyId, { category_id, contact_id, property_id, job_id }) => {
  const checks = [
    { key: 'category_id', value: category_id, table: 'categories' },
    { key: 'contact_id', value: contact_id, table: 'contacts' },
    { key: 'property_id', value: property_id, table: 'properties' },
    { key: 'job_id', value: job_id, table: 'jobs' },
  ];

  for (const check of checks) {
    if (check.value == null) {
      continue;
    }
    const result = await client.query(
      `SELECT id FROM ${check.table} WHERE id = $1 AND company_id = $2`,
      [check.value, companyId]
    );
    if (result.rowCount === 0) {
      const error = new Error(`Invalid ${check.key}`);
      error.status = 400;
      error.error_code = 'VALIDATION_MISSING_FIELDS';
      throw error;
    }
  }
};

const csvHeader = 'date;type;amount_total;account_names;category;contact;property_code;property;commessa;description;account_allocations';
const csvRow = (movement) => {
  const accountNames = (movement.accounts || [])
    .map((account) => account?.account_name)
    .filter(Boolean)
    .join(' → ');

  return [
    csvEscape(formatDateISO(movement.date)),
    csvEscape(movement.type),
    csvEscape(movement.amount_total),
    csvEscape(accountNames),
    csvEscape(movement.category_name),
    csvEscape(movement.contact_name),
    csvEscape(movement.property_external_id),
    csvEscape(movement.property_name),
    csvEscape(movement.job_name),
    csvEscape(movement.description),
    csvEscape(JSON.stringify((movement.accounts || []).map(({ account_name, direction, amount }) => ({ account_name, direction, amount })))),
  ].join(';');
};

router.get('/export', requireTransactionFilterModules, async (req, res) => {
  // Pagination belongs to the interactive list, including for older clients
  // which send the current page size and offset with the export request.
  const filters = buildTransactionsFilters({ ...req.query, limit: undefined, offset: undefined }, req.companyId);
  if (filters.error) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const aborted = new AbortController();
  const cancel = () => aborted.abort();
  res.once('close', cancel);
  let client;
  let discard = false;
  try {
    client = await getClient();
    await client.query('BEGIN READ ONLY');
    // One snapshot and deterministic order across batches. Never buffer the
    // entire ledger on the NAS or rerun a query with a moving OFFSET.
    const sql = getTransactionsQuery({ ...filters, includePagination: false });
    await client.query('DECLARE movement_csv NO SCROLL CURSOR FOR ' + sql, filters.params);
    const datePart = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="flussio_movimenti_${datePart}.csv"`);
    res.setHeader('Cache-Control', 'no-store');
    const batchSize = 500;
    let firstBatch = true;
    while (true) {
      aborted.signal.throwIfAborted();
      const { rows } = await client.query(`FETCH FORWARD ${batchSize} FROM movement_csv`);
      aborted.signal.throwIfAborted();
      if (!rows.length && !firstBatch) break;
      const prefix = firstBatch ? `\uFEFF${csvHeader}\n` : '\n';
      if (!res.write(prefix + rows.map(csvRow).join('\n'))) {
        await once(res, 'drain', { signal: aborted.signal });
      }
      if (rows.length < batchSize) break;
      firstBatch = false;
    }
    await client.query('COMMIT');
    res.end();
  } catch (error) {
    if (client) {
      try { await client.query('ROLLBACK'); } catch { discard = true; }
    }
    if (!res.destroyed) {
      console.error(error);
      // A broken stream must fail the download, never end as a valid partial CSV.
      if (res.headersSent) return res.destroy();
      res.removeHeader('Content-Disposition');
      res.status(500).type('json').json({ error_code: 'SERVER_ERROR' });
    }
  } finally {
    res.off('close', cancel);
    client?.release(discard);
  }
});

router.get('/', requireTransactionFilterModules, async (req, res) => {
  const filters = buildTransactionsFilters(req.query, req.companyId);
  if (filters.error) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  try {
    // Fetch one sentinel row internally: the public limit remains 200 while
    // clients can determine whether another page exists.
    const params = [...filters.params, filters.limit + 1, filters.offset];
    const [result, countResult] = await Promise.all([
      query(
        getTransactionsQuery({
          whereSql: filters.whereSql,
          orderBySql: filters.orderBySql,
          includePagination: true,
          limitParamIndex: params.length - 1,
          offsetParamIndex: params.length,
        }),
        params
      ),
      query(`SELECT COUNT(*)::int AS total FROM transactions t ${contactJoin} WHERE ${filters.whereSql}`, filters.params),
    ]);
    const hasMore = result.rows.length > filters.limit;
    res.setHeader('X-Has-More', String(hasMore));
    res.setHeader('X-Total-Count', String(countResult.rows[0]?.total || 0));
    res.setHeader('Access-Control-Expose-Headers', 'X-Has-More, X-Total-Count');
    return res.json(result.rows.slice(0, filters.limit));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error_code: 'SERVER_ERROR' });
  }
});

router.post('/', async (req, res) => {
  const {
    date,
    type,
    amount_total,
    description = null,
    category_id: categoryIdInput = null,
    categoryId = null,
    contact_id: contactIdInput = null,
    contactId = null,
    accounts = [],
  } = req.body;

  const categoryParse = parseOptionalForeignKey(categoryIdInput ?? categoryId);
  const contactParse = parseOptionalForeignKey(contactIdInput ?? contactId);
  let links;
  try { links = parseModuleLinks(req.body); }
  catch (error) { return res.status(error.status || 400).json({ error_code: error.code || 'VALIDATION_MISSING_FIELDS', field: error.field }); }

  if (!categoryParse.valid || !contactParse.valid) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const category_id = categoryParse.value;
  const contact_id = contactParse.value;
  let property_id = links.property_id ?? null;
  let job_id = links.job_id ?? null;

  if (!isValidISODate(date) || !validMovementAllocation(type, amount_total, accounts)) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  if (!['income', 'expense', 'transfer'].includes(type)) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const parsedAmountTotal = Number(amount_total);
  if (!Number.isFinite(parsedAmountTotal) || parsedAmountTotal <= 0) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const normalizedAmountTotal = type === 'expense'
    ? -Math.abs(parsedAmountTotal)
    : Math.abs(parsedAmountTotal);

  const parsedAccounts = accounts.map((account) => ({
    account_id: Number(account.account_id),
    direction: account.direction,
    amount: Number(account.amount),
  }));

  const hasInvalidAccount = parsedAccounts.some(
    (account) =>
      !Number.isInteger(account.account_id) ||
      !isValidDirection(account.direction) ||
      !(account.amount > 0)
  );
  if (hasInvalidAccount) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const uniqueAccountIds = [...new Set(parsedAccounts.map((account) => account.account_id))].sort(
    (a, b) => a - b
  );

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const moduleState = await lockCompanyModules(client, req.companyId);
    assertModuleLinkChanges(moduleState.states, {}, { property_id, job_id }, { permissionGranted: canRole(getRole(req), 'write') });
    await validateTransactionRefs(client, req.companyId, {
      category_id,
      contact_id,
      property_id,
      job_id,
    });
    await lockCompanyAccounts(client, req.companyId, uniqueAccountIds);

    const transactionResult = await client.query(
      `
      INSERT INTO transactions (company_id, date, type, amount_total, description, category_id, contact_id, property_id, job_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
      `,
      [
        req.companyId,
        date,
        type,
        normalizedAmountTotal,
        description,
        category_id,
        contact_id,
        property_id,
        job_id,
      ]
    );

    const transaction = transactionResult.rows[0];

    for (const account of parsedAccounts) {
      await client.query(
        `
        INSERT INTO transaction_accounts (transaction_id, account_id, direction, amount)
        VALUES ($1, $2, $3, $4)
        `,
        [transaction.id, account.account_id, account.direction, account.amount]
      );

      await client.query(
        `
        UPDATE accounts
        SET balance = balance + $1
        WHERE id = $2 AND company_id = $3
        `,
        [getAccountDelta(account.direction, account.amount), account.account_id, req.companyId]
      );
    }

    await writeAuditLog({ client, companyId: req.companyId, userId: req.user.user_id, action: 'create', entityType: 'movements', entityId: transaction.id, meta: { type: transaction.type } });
    await client.query('COMMIT');
    return res.status(201).json(transaction);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(error);
    if (error.status) {
      return res.status(error.status).json({ error_code: error.error_code || error.code });
    }
    return res.status(500).json({ error_code: 'SERVER_ERROR' });
  } finally {
    client.release();
  }
});


router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const {
    date,
    type,
    amount_total,
    description = null,
    category_id: categoryIdInput = null,
    categoryId = null,
    contact_id: contactIdInput = null,
    contactId = null,
    accounts = [],
  } = req.body;

  const categoryParse = parseOptionalForeignKey(categoryIdInput ?? categoryId);
  const contactParse = parseOptionalForeignKey(contactIdInput ?? contactId);
  let links;
  try { links = parseModuleLinks(req.body); }
  catch (error) { return res.status(error.status || 400).json({ error_code: error.code || 'VALIDATION_MISSING_FIELDS', field: error.field }); }

  if (!categoryParse.valid || !contactParse.valid) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const category_id = categoryParse.value;
  const contact_id = contactParse.value;
  let property_id = links.property_id ?? null;
  let job_id = links.job_id ?? null;

  if (!isValidISODate(date) || !validMovementAllocation(type, amount_total, accounts)) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  if (!['income', 'expense', 'transfer'].includes(type)) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const parsedAmountTotal = Number(amount_total);
  if (!Number.isFinite(parsedAmountTotal) || parsedAmountTotal <= 0) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const normalizedAmountTotal = type === 'expense'
    ? -Math.abs(parsedAmountTotal)
    : Math.abs(parsedAmountTotal);

  const parsedAccounts = accounts.map((account) => ({
    account_id: Number(account.account_id),
    direction: account.direction,
    amount: Number(account.amount),
  }));

  const hasInvalidAccount = parsedAccounts.some(
    (account) =>
      !Number.isInteger(account.account_id) ||
      !isValidDirection(account.direction) ||
      !(account.amount > 0)
  );
  if (hasInvalidAccount) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const moduleState = await lockCompanyModules(client, req.companyId);

    const transactionResult = await client.query(
      'SELECT * FROM transactions WHERE id = $1 AND company_id = $2 FOR UPDATE',
      [id, req.companyId]
    );
    if (transactionResult.rows[0]?.rental_code) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error_code: 'RENTAL_MOVEMENT_LOCKED' });
    }
    if (transactionResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error_code: 'NOT_FOUND' });
    }

    const current = transactionResult.rows[0];
    property_id = Object.hasOwn(links, 'property_id') ? links.property_id : current.property_id;
    job_id = Object.hasOwn(links, 'job_id') ? links.job_id : current.job_id;
    assertModuleLinkChanges(moduleState.states, current, { property_id, job_id }, { permissionGranted: canRole(getRole(req), 'write') });

    const currentEntriesResult = await client.query(
      `
      SELECT ta.account_id, ta.direction, ta.amount
      FROM transaction_accounts ta
      JOIN accounts a ON a.id = ta.account_id
      WHERE ta.transaction_id = $1 AND a.company_id = $2
      ORDER BY ta.account_id
      `,
      [id, req.companyId]
    );

    const oldAccountIds = currentEntriesResult.rows.map((entry) => entry.account_id);
    const newAccountIds = parsedAccounts.map((entry) => entry.account_id);
    const allAccountIds = [...new Set([...oldAccountIds, ...newAccountIds])].sort((a, b) => a - b);

    await validateTransactionRefs(client, req.companyId, {
      category_id,
      contact_id,
      property_id,
      job_id,
    });
    await lockCompanyAccounts(client, req.companyId, allAccountIds);

    for (const entry of currentEntriesResult.rows) {
      await client.query(
        `
        UPDATE accounts
        SET balance = balance - $1
        WHERE id = $2 AND company_id = $3
        `,
        [getAccountDelta(entry.direction, Number(entry.amount)), entry.account_id, req.companyId]
      );
    }

    const updatedResult = await client.query(
      `
      UPDATE transactions
      SET date = $1,
          type = $2,
          amount_total = $3,
          description = $4,
          category_id = $5,
          contact_id = $6,
          property_id = $7,
          job_id = $8
      WHERE id = $9 AND company_id = $10
      RETURNING *
      `,
      [
        date,
        type,
        normalizedAmountTotal,
        description,
        category_id,
        contact_id,
        property_id,
        job_id,
        id,
        req.companyId,
      ]
    );

    await client.query('DELETE FROM transaction_accounts WHERE transaction_id = $1', [id]);

    for (const account of parsedAccounts) {
      await client.query(
        `
        INSERT INTO transaction_accounts (transaction_id, account_id, direction, amount)
        VALUES ($1, $2, $3, $4)
        `,
        [id, account.account_id, account.direction, account.amount]
      );

      await client.query(
        `
        UPDATE accounts
        SET balance = balance + $1
        WHERE id = $2 AND company_id = $3
        `,
        [getAccountDelta(account.direction, account.amount), account.account_id, req.companyId]
      );
    }

    await writeAuditLog({ client, companyId: req.companyId, userId: req.user.user_id, action: 'update', entityType: 'movements', entityId: id, meta: { type } });
    await client.query('COMMIT');
    return res.json(updatedResult.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(error);
    if (error.status) {
      return res.status(error.status).json({ error_code: error.error_code || error.code });
    }
    return res.status(500).json({ error_code: 'SERVER_ERROR' });
  } finally {
    client.release();
  }
});

router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const moduleState = await lockCompanyModules(client, req.companyId);

    const transactionResult = await client.query(
      'SELECT * FROM transactions WHERE id = $1 AND company_id = $2 FOR UPDATE',
      [id, req.companyId]
    );
    if (transactionResult.rows[0]?.rental_code) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error_code: 'RENTAL_MOVEMENT_LOCKED' });
    }
    if (transactionResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error_code: 'NOT_FOUND' });
    }

    assertModuleLinkChanges(moduleState.states, transactionResult.rows[0], {}, { permissionGranted: canRole(getRole(req), 'delete_sensitive') });

    const entriesResult = await client.query(
      `
      SELECT ta.account_id, ta.direction, ta.amount
      FROM transaction_accounts ta
      JOIN accounts a ON a.id = ta.account_id
      WHERE ta.transaction_id = $1 AND a.company_id = $2
      ORDER BY ta.account_id
      `,
      [id, req.companyId]
    );

    const accountIds = [...new Set(entriesResult.rows.map((entry) => entry.account_id))];
    await lockCompanyAccounts(client, req.companyId, accountIds);

    await client.query('DELETE FROM transactions WHERE id = $1 AND company_id = $2', [
      id,
      req.companyId,
    ]);

    for (const entry of entriesResult.rows) {
      await client.query(
        `
        UPDATE accounts
        SET balance = balance - $1
        WHERE id = $2 AND company_id = $3
        `,
        [getAccountDelta(entry.direction, Number(entry.amount)), entry.account_id, req.companyId]
      );
    }

    await writeAuditLog({ client, companyId: req.companyId, userId: req.user.user_id, action: 'delete', entityType: 'movements', entityId: id, meta: {} });
    await client.query('COMMIT');
    return res.status(204).send();
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.status) return res.status(error.status).json({ error_code: error.error_code || error.code });
    console.error(error);
    return res.status(500).json({ error_code: 'SERVER_ERROR' });
  } finally {
    client.release();
  }
});

export default router;
