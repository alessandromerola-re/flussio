import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import express from 'express';
import { getClient, query } from '../db/index.js';
import { requirePermission } from '../middleware/permissions.js';
import { ACCESS_SCOPES } from '../middleware/accessScope.js';
import { writeAuditLog } from '../services/audit.js';

const VALID_ROLES = ['admin', 'editor', 'viewer', 'operatore'];

const router = express.Router();

const validScope = (scope, role, isSuperAdmin = false) => scope === undefined || (
  ACCESS_SCOPES.includes(scope) && (scope === 'all' || (role !== 'admin' && !isSuperAdmin))
);

const normalizeMemberships = (memberships) => {
  if (!Array.isArray(memberships)) {
    return null;
  }

  const normalized = memberships.map((membership) => ({
    company_id: Number(membership?.company_id),
    role: membership?.role,
    is_active: membership?.is_active,
    access_scope: membership?.access_scope,
  }));
  if (normalized.some((membership) => (
    !Number.isInteger(membership.company_id)
    || membership.company_id <= 0
    || !VALID_ROLES.includes(membership.role)
    || (membership.is_active !== undefined && typeof membership.is_active !== 'boolean')
    || !validScope(membership.access_scope, membership.role)
  ))) {
    return null;
  }

  const seen = new Set();
  for (const membership of normalized) {
    if (seen.has(membership.company_id)) return null;
    seen.add(membership.company_id);
  }
  return normalized;
};

// A legacy client can update the role or status without knowing about areas.
// Apply defaults only to new rows. Promoting to admin always enables all areas.
const saveMembership = (client, userId, membership) => client.query(
  `INSERT INTO user_companies (user_id, company_id, role, is_active, access_scope)
   VALUES ($1, $2, $3, COALESCE($4, true), COALESCE($5, 'all'))
   ON CONFLICT (user_id, company_id) DO UPDATE
     SET role = EXCLUDED.role,
         is_active = COALESCE($4, user_companies.is_active),
         access_scope = CASE WHEN EXCLUDED.role = 'admin' THEN 'all'
                             ELSE COALESCE($5, user_companies.access_scope) END`,
  [userId, membership.company_id, membership.role, membership.is_active, membership.access_scope]
);

const loadUserMemberships = async (userId, companyId = null, db = { query }) => {
  const params = [userId];
  const companyFilter = companyId == null ? '' : ` AND uc.company_id = $${params.push(companyId)}`;
  const memberships = await db.query(
    `SELECT uc.company_id, c.name AS company_name, uc.role, uc.is_active, uc.access_scope
     FROM user_companies uc
     JOIN companies c ON c.id = uc.company_id
     WHERE uc.user_id = $1
       ${companyFilter}
     ORDER BY c.name`,
    params
  );
  return memberships.rows;
};

const membershipsForCompanyAdmin = (memberships, companyId) => {
  if (!memberships) return null;
  if (memberships.length !== 1 || memberships[0].company_id !== companyId) {
    return { forbidden: true };
  }
  return { memberships };
};

router.get('/', requirePermission('users_manage'), async (req, res) => {
  try {
    const result = await query(
      `SELECT
         u.id,
         u.email,
         u.is_active,
         u.is_super_admin,
         uc.role,
         uc.access_scope,
         uc.is_active AS membership_active,
         uc.created_at
       FROM user_companies uc
       JOIN users u ON u.id = uc.user_id
       WHERE uc.company_id = $1
       ORDER BY u.id DESC`,
      [req.companyId]
    );
    return res.json(result.rows);
  } catch (error) {
    if (error?.code === '42P01') {
      try {
        const fallback = await query(
          `SELECT id, email, is_active, role, 'all' AS access_scope, is_active AS membership_active, created_at
           FROM users
           WHERE company_id = $1
           ORDER BY id DESC`,
          [req.companyId]
        );
        return res.json(fallback.rows);
      } catch (fallbackError) {
        console.error(fallbackError);
      }
    }
    console.error(error);
    return res.status(500).json({ error_code: 'SERVER_ERROR' });
  }
});

router.get('/:id', requirePermission('users_manage'), async (req, res) => {
  try {
    const userResult = await query('SELECT id, email, is_active, is_super_admin FROM users WHERE id = $1', [req.params.id]);
    if (userResult.rowCount === 0) {
      return res.status(404).json({ error_code: 'NOT_FOUND' });
    }

    const accessResult = await query(
      'SELECT 1 FROM user_companies WHERE user_id = $1 AND company_id = $2',
      [req.params.id, req.companyId]
    );

    if (accessResult.rowCount === 0 && req.user?.is_super_admin !== true) {
      return res.status(404).json({ error_code: 'NOT_FOUND' });
    }

    const memberships = await loadUserMemberships(
      req.params.id,
      req.user?.is_super_admin === true ? null : req.companyId
    );

    return res.json({
      ...userResult.rows[0],
      memberships,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error_code: 'SERVER_ERROR' });
  }
});

router.post('/', requirePermission('users_manage'), async (req, res) => {
  const { email, password, role = 'viewer', memberships, access_scope } = req.body;
  if (!email || !VALID_ROLES.includes(role) || !validScope(access_scope, role)
    || (memberships !== undefined && access_scope !== undefined)) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const parsedMemberships = normalizeMemberships(memberships);
  if (memberships !== undefined && !parsedMemberships?.length) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const isSuperAdmin = req.user?.is_super_admin === true;
  const companyAdminSelection = isSuperAdmin
    ? null
    : membershipsForCompanyAdmin(parsedMemberships, req.companyId);
  if (companyAdminSelection?.forbidden) {
    return res.status(403).json({ error_code: 'FORBIDDEN' });
  }

  const desiredMemberships = isSuperAdmin && parsedMemberships?.length > 0
    ? parsedMemberships
    : companyAdminSelection?.memberships || [{ company_id: req.companyId, role, access_scope }];

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const companiesResult = await client.query(
      'SELECT id FROM companies WHERE id = ANY($1::int[])',
      [desiredMemberships.map((membership) => membership.company_id)]
    );
    if (companiesResult.rowCount !== desiredMemberships.length) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
    }

    const existingUser = await client.query('SELECT id, email, is_active, is_super_admin FROM users WHERE email = $1 FOR UPDATE', [email]);
    if (existingUser.rows[0]?.is_super_admin && desiredMemberships.some(m => !validScope(m.access_scope, m.role, true))) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
    }

    let userId;
    let userEmail;
    let userIsActive;

    if (existingUser.rowCount === 0) {
      if (!password) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
      }

      const hash = await bcrypt.hash(password, 10);
      const primaryCompanyId = desiredMemberships[0].company_id;
      const createUser = await client.query(
        `INSERT INTO users (company_id, email, password_hash, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, email, is_active`,
        [primaryCompanyId, email, hash, desiredMemberships[0].role]
      );

      userId = createUser.rows[0].id;
      userEmail = createUser.rows[0].email;
      userIsActive = createUser.rows[0].is_active;
    } else {
      userId = existingUser.rows[0].id;
      userEmail = existingUser.rows[0].email;
      userIsActive = existingUser.rows[0].is_active;
    }

    for (const membership of desiredMemberships) {
      await saveMembership(client, userId, membership);
    }

    const saved = await loadUserMemberships(userId, isSuperAdmin ? null : req.companyId, client);

    await writeAuditLog({
      client,
      companyId: req.companyId,
      userId: req.user.user_id,
      action: existingUser.rowCount === 0 ? 'create' : 'membership_create',
      entityType: 'users',
      entityId: userId,
      meta: { memberships: saved.filter(row => desiredMemberships.some(m => m.company_id === row.company_id)) },
    });

    await client.query('COMMIT');

    const currentCompanyMembership = saved.find((membership) => membership.company_id === req.companyId) || saved[0];

    return res.status(201).json({
      id: userId,
      email: userEmail,
      is_active: userIsActive,
      role: currentCompanyMembership?.role || role,
      membership_active: currentCompanyMembership?.is_active ?? true,
      access_scope: currentCompanyMembership?.access_scope,
      memberships: saved,
    });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(error);
    return res.status(500).json({ error_code: 'SERVER_ERROR' });
  } finally {
    client.release();
  }
});

router.put('/:id', requirePermission('users_manage'), async (req, res) => {
  const { role, membership_active, memberships, email, is_active, access_scope } = req.body;

  if ((role != null && !VALID_ROLES.includes(role)) || (membership_active != null && typeof membership_active !== 'boolean')
    || !validScope(access_scope, role) || (memberships != null && access_scope !== undefined)) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const parsedMemberships = memberships == null ? null : normalizeMemberships(memberships);
  if (memberships != null && parsedMemberships == null) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
  }

  const isSuperAdmin = req.user?.is_super_admin === true;
  if (!isSuperAdmin && (email !== undefined || is_active !== undefined)) {
    return res.status(403).json({ error_code: 'FORBIDDEN' });
  }

  const companyAdminSelection = isSuperAdmin
    ? null
    : membershipsForCompanyAdmin(parsedMemberships, req.companyId);
  if (companyAdminSelection?.forbidden) {
    return res.status(403).json({ error_code: 'FORBIDDEN' });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const userResult = await client.query('SELECT id, email, is_active, is_super_admin FROM users WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (userResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error_code: 'NOT_FOUND' });
    }

    const membershipAccess = await client.query(
      'SELECT role FROM user_companies WHERE user_id = $1 AND company_id = $2',
      [req.params.id, req.companyId]
    );
    if (membershipAccess.rowCount === 0 && req.user?.is_super_admin !== true) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error_code: 'NOT_FOUND' });
    }

    const targetSuper = userResult.rows[0].is_super_admin;
    if (!validScope(access_scope, role ?? membershipAccess.rows[0]?.role, targetSuper)
        || parsedMemberships?.some(m => !validScope(m.access_scope, m.role, targetSuper))) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
    }

    if (isSuperAdmin && (email || typeof is_active === 'boolean')) {
      await client.query(
        `UPDATE users
         SET email = COALESCE($1, email),
             is_active = COALESCE($2, is_active)
         WHERE id = $3`,
        [email ?? null, is_active ?? null, req.params.id]
      );
    }

    if (isSuperAdmin && parsedMemberships) {
      if (parsedMemberships.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
      }

      const companiesResult = await client.query(
        'SELECT id FROM companies WHERE id = ANY($1::int[])',
        [parsedMemberships.map((membership) => membership.company_id)]
      );
      if (companiesResult.rowCount !== parsedMemberships.length) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error_code: 'VALIDATION_MISSING_FIELDS' });
      }

      await client.query(
        `UPDATE user_companies
         SET is_active = false
         WHERE user_id = $1
           AND company_id <> ALL($2::int[])`,
        [req.params.id, parsedMemberships.map((membership) => membership.company_id)]
      );

      for (const membership of parsedMemberships) {
        await saveMembership(client, req.params.id, membership);
      }
    } else {
      const companyMembership = companyAdminSelection?.memberships?.[0];
      const requestedRole = companyMembership?.role ?? role ?? null;
      const requestedActive = companyMembership?.is_active ?? membership_active ?? null;
      const result = await client.query(
        `UPDATE user_companies
         SET role = COALESCE($1, role),
             is_active = COALESCE($2, is_active),
             access_scope = CASE WHEN COALESCE($1, role) = 'admin' THEN 'all'
                                 ELSE COALESCE($5, access_scope) END
         WHERE user_id = $3
           AND company_id = $4
         RETURNING role, is_active AS membership_active`,
        [requestedRole, requestedActive, req.params.id, req.companyId, companyMembership?.access_scope ?? access_scope]
      );

      if (result.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error_code: 'NOT_FOUND' });
      }
    }

    const updatedUserResult = await client.query('SELECT id, email, is_active FROM users WHERE id = $1', [req.params.id]);
    const saved = await loadUserMemberships(req.params.id, isSuperAdmin ? null : req.companyId, client);

    await writeAuditLog({
      client,
      companyId: req.companyId,
      userId: req.user.user_id,
      action: 'update',
      entityType: 'users',
      entityId: req.params.id,
      meta: {
        global_fields_changed: isSuperAdmin && (email !== undefined || is_active !== undefined),
        memberships: isSuperAdmin && parsedMemberships ? saved : saved.filter(m => m.company_id === req.companyId),
      },
    });

    await client.query('COMMIT');

    const currentMembership = saved.find((membership) => membership.company_id === req.companyId) || saved[0];

    return res.json({
      id: updatedUserResult.rows[0].id,
      email: updatedUserResult.rows[0].email,
      is_active: updatedUserResult.rows[0].is_active,
      role: currentMembership?.role || 'viewer',
      membership_active: currentMembership?.is_active ?? false,
      access_scope: currentMembership?.access_scope,
      memberships: saved,
    });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(error);
    return res.status(500).json({ error_code: 'SERVER_ERROR' });
  } finally {
    client.release();
  }
});

router.post('/:id/reset-password-token', requirePermission('users_manage'), async (req, res) => {
  if (!req.user.is_super_admin) return res.status(403).json({error_code:'FORBIDDEN'});
  const resetEnabled = String(process.env.RESET_EMAIL_ENABLED || 'false').toLowerCase() === 'true';
  const client = await getClient();

  try {
    await client.query('BEGIN');
    const userResult = await client.query(
      'SELECT u.id FROM users u JOIN user_companies m ON m.user_id=u.id WHERE u.id=$1 AND m.company_id=$2 AND u.is_active AND m.is_active FOR UPDATE OF u',
      [req.params.id, req.companyId]
    );
    if (userResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error_code: 'NOT_FOUND' });
    }

    await client.query('DELETE FROM password_reset_tokens WHERE user_id=$1 AND used_at IS NULL',[req.params.id]);
    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60);

    await client.query(
      'INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)',
      [req.params.id, crypto.createHash('sha256').update(token).digest('hex'), expiresAt]
    );

    await writeAuditLog({
      client,
      companyId: req.companyId,
      userId: req.user.user_id,
      action: 'reset_password_token',
      entityType: 'users',
      entityId: req.params.id,
      meta: { delivery: resetEnabled ? 'email' : 'admin_manual', expires_at: expiresAt },
    });

    await client.query('COMMIT');

    return res.json({
      status: 'created',
      expires_at: expiresAt,
      token: resetEnabled ? null : token,
      delivery: resetEnabled ? 'email' : 'admin_manual',
    });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(error);
    return res.status(500).json({ error_code: 'SERVER_ERROR' });
  } finally {
    client.release();
  }
});

export default router;
