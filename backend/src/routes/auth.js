import crypto from 'node:crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import { getClient } from '../db/index.js';
import {
  clearRefreshCookie,
  createRefreshSession,
  issueAccessToken,
  readRefreshToken,
  resolveAccessContext,
  revokeRefreshSession,
  rotateRefreshSession,
  setRefreshCookie,
} from '../services/authSessions.js';

const router = express.Router();

router.post('/login', async (req, res) => {
  const { email, password, remember = false } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error_code: 'VALIDATION_MISSING_CREDENTIALS' });
  }
  if (typeof remember !== 'boolean') {
    return res.status(400).json({ error_code: 'VALIDATION_INVALID_REMEMBER' });
  }

  let client;
  try {
    client = await getClient();
    await client.query('BEGIN');
    const result = await client.query(`SELECT u.*, (SELECT MAX(id) FROM password_reset_tokens WHERE user_id=u.id AND used_at IS NOT NULL) AS reset_id FROM users u WHERE email=$1 FOR SHARE OF u`, [email]);

    if (result.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(401).json({ error_code: 'AUTH_INVALID_CREDENTIALS' });
    }

    const user = result.rows[0];
    if (user.is_active === false) {
      await client.query('ROLLBACK');
      return res.status(401).json({ error_code: 'AUTH_INVALID_CREDENTIALS' });
    }

    const matches = await bcrypt.compare(password, user.password_hash);
    if (!matches) {
      await client.query('ROLLBACK');
      return res.status(401).json({ error_code: 'AUTH_INVALID_CREDENTIALS' });
    }

    const context = await resolveAccessContext(client, user);
    if (!context) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error_code: 'AUTH_NO_COMPANY_ACCESS' });
    }

    const token = issueAccessToken(user, context.default_company_id);
    const refreshToken = await createRefreshSession(client, user.id, remember);
    await client.query('COMMIT');
    setRefreshCookie(res, refreshToken, remember);

    return res.json({
      token,
      ...context,
    });
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // noop
    }
    console.error(error);
    return res.status(500).json({ error_code: 'SERVER_ERROR' });
  } finally {
    client?.release();
  }
});

// Only newly issued, hashed, single-use codes are accepted.
router.post('/reset-password', async (req,res)=>{
  const {token,password} = req.body || {};
  const invalid = ()=>res.status(400).json({error_code:'RESET_INVALID'});
  if (typeof token!=='string' || !/^[a-f0-9]{48}$/.test(token) ||
      typeof password!=='string' || password.trim().length<12 || Buffer.byteLength(password)>72) return invalid();
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  let client;
  try {
    client=await getClient();
    await client.query('BEGIN');
    const {rows:[user]}=await client.query(
      `SELECT u.id FROM users u JOIN password_reset_tokens t ON t.user_id=u.id
       WHERE t.token=$1 AND t.used_at IS NULL AND t.expires_at>NOW() AND u.is_active
       FOR UPDATE OF u`,[digest]);
    if (user) {
      const result=await client.query(
        'UPDATE password_reset_tokens SET used_at=NOW() WHERE user_id=$1 AND token=$2 AND used_at IS NULL AND expires_at>clock_timestamp()',
        [user.id,digest]);
      if (result.rowCount===1) {
        await client.query('UPDATE users SET password_hash=$1 WHERE id=$2',[await bcrypt.hash(password,10),user.id]);
        await client.query('UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL',[user.id]);
        await client.query('COMMIT');
        return res.json({status:'updated'});
      }
    }
    await client.query('ROLLBACK');
    return invalid();
  } catch {
    await client?.query('ROLLBACK').catch(()=>{});
    return res.status(500).json({error_code:'SERVER_ERROR'});
  } finally { client?.release(); }
});

router.post('/refresh', async (req, res) => {
  try {
    const refreshed = await rotateRefreshSession(readRefreshToken(req));
    if (!refreshed) {
      clearRefreshCookie(res);
      return res.status(401).json({ error_code: 'AUTH_SESSION_EXPIRED' });
    }

    setRefreshCookie(res, refreshed.refreshToken, refreshed.remember);
    return res.json({
      token: refreshed.token,
      default_company_id: refreshed.default_company_id,
      companies: refreshed.companies,
      role: refreshed.role,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error_code: 'SERVER_ERROR' });
  }
});

router.post('/logout', async (req, res) => {
  try {
    await revokeRefreshSession(readRefreshToken(req));
  } catch (error) {
    console.error(error);
  } finally {
    clearRefreshCookie(res);
  }
  return res.status(204).send();
});

export default router;
