import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, getActiveCompanyId, getIsSuperAdmin } from '../services/api.js';
import { canPermission } from '../utils/permissions.js';
import { getErrorMessage } from '../utils/errorMessages.js';
import AppIcon from '../components/AppIcon.jsx';
import { AdminHeader, AdminNotice } from '../components/studio/StudioAdmin.jsx';
import { ThemeSwitch } from '../components/studio/StudioAppearance.jsx';
import StudioButton from '../components/studio/StudioButton.jsx';
import StudioField from '../components/studio/StudioField.jsx';
import StudioModal from '../components/studio/StudioModal.jsx';
import StudioBadge from '../components/studio/StudioBadge.jsx';
import StudioCard from '../components/studio/StudioCard.jsx';
import PageLoader from '../components/PageLoader.jsx';
import '../styles/studio-users.css';

const scopes = ['all', 'finance', 'real_estate'];
const unrestricted = (membership, user) => user.is_super_admin || membership.role === 'admin';
const areaOf = (membership, user = membership) => unrestricted(membership, user) ? 'all' : membership.access_scope ?? 'all';
const emptyMembership = { company_id: '', role: 'viewer', is_active: true, access_scope: 'all' };
const initialForm = { id: null, email: '', password: '', is_active: true, memberships: [emptyMembership] };

const UsersAdminPage = () => {
  const { t } = useTranslation();
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [message, setMessage] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [companies, setCompanies] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const generation = useRef(0);
  const mounted = useRef(false);
  const originalAccess = useRef([]);
  const editTriggerRef = useRef(null);
  const [resetResult, setResetResult] = useState(null);
  const [showToken, setShowToken] = useState(false);
  const [query, setQuery] = useState('');
  const [access, setAccess] = useState('');
  const formId = useId();

  const isSuperAdmin = getIsSuperAdmin();
  const activeCompanyId = Number(getActiveCompanyId());

  const availableCompanies = useMemo(() => {
    if (isSuperAdmin) return companies;
    return companies.filter((company) => Number(company.id) === activeCompanyId);
  }, [companies, isSuperAdmin, activeCompanyId]);

  const loadUsers = async () => {
    if (!mounted.current || !canPermission('users_manage')) return;
    const current = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const [list, companyList] = await Promise.all([
        api.getUsers(),
        isSuperAdmin ? api.getCompanies() : Promise.resolve(JSON.parse(localStorage.getItem('flussio_companies') || '[]')),
      ]);
      if (current !== generation.current) return;
      setUsers(list);
      setCompanies(companyList || []);
    } catch (loadError) {
      if (current === generation.current) setError(getErrorMessage(t, loadError));
    } finally {
      if (current === generation.current) setLoading(false);
    }
  };

  useEffect(() => {
    mounted.current = true;
    loadUsers();
    return () => { mounted.current = false; generation.current += 1; };
  }, []);

  const runAction = async (action) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try { await action(); }
    catch (actionError) { if (mounted.current) setError(getErrorMessage(t, actionError)); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  };

  const unusedCompanies = availableCompanies.filter((company) => !form.memberships.some((membership) => Number(membership.company_id) === Number(company.id)));

  if (!canPermission('users_manage')) {
    return <div className="studio-core studio-surface studio-admin studio-users">
      <AdminHeader icon="users" title={t('pages.users.title')} />
      <AdminNotice tone="danger" icon="lock-key">{t('errors.FORBIDDEN')}</AdminNotice>
    </div>;
  }

  const closeModal = () => {
    setError('');
    setForm(initialForm);
    setModalOpen(false);
  };

  const toPayloadMemberships = () => form.memberships
    .filter((membership) => membership.company_id)
    .map((membership) => {
      const companyId = Number(membership.company_id);
      const original = form.id && originalAccess.current.find(old => Number(old.company_id) === companyId);
      const scope = areaOf(membership, form);
      // Saving unrelated edits must not reset a restriction changed in another session.
      return {
        company_id: companyId,
        role: membership.role,
        is_active: membership.is_active,
        ...(scope !== (original?.access_scope ?? 'all') ? { access_scope: scope } : {}),
      };
    });

  const openCreate = () => {
    if (busy || loading || error) return;
    const defaultCompanyId = activeCompanyId || availableCompanies[0]?.id || '';
    setForm({
      ...initialForm,
      memberships: [{ ...emptyMembership, company_id: defaultCompanyId }],
    });
    setModalOpen(true);
  };

  const openEdit = async (userId, trigger) => {
    setMessage('');
    try {
      const detail = await api.getUser(userId);
      if (!mounted.current) return;
      const memberships = (detail.memberships || []).map((membership) => ({
        company_id: String(membership.company_id),
        role: membership.role,
        access_scope: areaOf(membership, detail),
        is_active: membership.is_active !== false,
      }));

      editTriggerRef.current = trigger;
      originalAccess.current = memberships;
      setForm({
        id: detail.id,
        is_super_admin: detail.is_super_admin === true,
        email: detail.email,
        password: '',
        is_active: detail.is_active !== false,
        memberships: memberships.length > 0 ? memberships : [{ ...emptyMembership, company_id: activeCompanyId || '' }],
      });
      setModalOpen(true);
    } catch (error) {
      setError(getErrorMessage(t, error));
    }
  };

  const submit = async () => {
    setMessage('');

    const memberships = toPayloadMemberships();
    if (memberships.length === 0) {
      setError(t('errors.VALIDATION_MISSING_FIELDS'));
      return;
    }

    if (form.id && isSuperAdmin && !form.is_active && !window.confirm(t('adminUx.globalDisableConfirm'))) return;
    const removesAccess = form.id && originalAccess.current.some((old) => old.is_active && !memberships.some((next) => Number(next.company_id) === Number(old.company_id) && next.is_active));
    if (removesAccess && !window.confirm(t('adminUx.accessChangesConfirm'))) return;

    try {
      if (form.id) {
        await api.updateUser(form.id, isSuperAdmin
          ? { email: form.email, is_active: form.is_active, memberships }
          : { memberships });
        setMessage(t('pages.users.updated'));
      } else {
        await api.createUser({
          email: form.email,
          ...(form.password ? { password: form.password } : {}),
          memberships,
        });
        setMessage(t('pages.users.created'));
      }

      closeModal();
      await loadUsers();
    } catch (error) {
      setError(getErrorMessage(t, error));
    }
  };

  const handleToggleMembership = async (user) => {
    if (user.membership_active && !window.confirm(t('adminUx.disableAccessConfirm', { email: user.email }))) return;
    setMessage('');
    try {
      await api.updateUser(user.id, { membership_active: !user.membership_active });
      await loadUsers();
    } catch (error) {
      setError(getErrorMessage(t, error));
    }
  };

  const setMembershipAt = (index, key, value) => {
    setForm((prev) => {
      const next = [...prev.memberships];
      next[index] = { ...next[index], [key]: value };
      return { ...prev, memberships: next };
    });
  };

  const addMembership = () => {
    const fallbackCompanyId = unusedCompanies[0]?.id;
    if (!fallbackCompanyId) return;
    setForm((prev) => ({
      ...prev,
      memberships: [...prev.memberships, { ...emptyMembership, company_id: fallbackCompanyId }],
    }));
  };

  const removeMembership = (index) => {
    setForm((prev) => ({
      ...prev,
      memberships: prev.memberships.filter((_, currentIndex) => currentIndex !== index),
    }));
  };

  // Match the role as it is displayed. The account and company switches remain independent.
  const needle = query.trim().toLocaleLowerCase();
  const visibleUsers = users.filter(user => {
    if (access === 'enabled' && !user.membership_active) return false;
    if (access === 'disabled' && user.membership_active) return false;
    if (access === 'global' && user.is_active !== false) return false;
    return !needle || [user.email, t('adminUx.roles.' + user.role), t('pages.users.scope.' + areaOf(user))].some(value =>
      value?.toLocaleLowerCase().includes(needle));
  });
  const clearFilters = () => { setQuery(''); setAccess(''); };
  const dismissReset = () => { setResetResult(null); setShowToken(false); };
  const resetPassword = async user => {
    if (!window.confirm(t('adminUx.resetConfirm', { email: user.email }))) return;
    const out = await api.createResetToken(user.id);
    if (!mounted.current) return;
    setShowToken(false);
    setResetResult({ ...out, email: user.email });
  };

  return <div className="studio-core studio-surface studio-admin studio-users">
    <AdminHeader icon="users" title={t('pages.users.title')}>
      <StudioButton variant="primary" icon="plus" aria-haspopup="dialog" onClick={openCreate}
        disabled={busy || loading || Boolean(error)}>{t('buttons.new')}</StudioButton>
    </AdminHeader>
    {message && <AdminNotice tone="success">{message}</AdminNotice>}
    {error && !modalOpen && <AdminNotice tone="danger" action={
      <StudioButton icon="arrows-clockwise" disabled={busy || loading} onClick={loadUsers}>
        {t('buttons.retry')}
      </StudioButton>
    }>{error}</AdminNotice>}
    {loading && <PageLoader label={t('common.loading')} />}

    {!loading && (!error || users.length > 0) && <StudioCard className="access-directory" as="div">
      <fieldset className="studio-admin-fields" disabled={busy} aria-label={t('pages.users.title')}>
        <div className="access-tools">
          <div className="access-search">
            <AppIcon name="magnifying-glass" size={21} />
            <input type="search" aria-label={t('pages.users.search')} placeholder={t('pages.users.search')}
              value={query} onChange={event => setQuery(event.target.value)} />
          </div>
          <StudioField as="select" aria-label={t('pages.users.filterStatus')} value={access}
            onChange={event => setAccess(event.target.value)}>
            <option value="">{t('pages.users.allStatuses')}</option>
            <option value="enabled">{t('pages.users.companyOn')}</option>
            <option value="disabled">{t('pages.users.companyOff')}</option>
            <option value="global">{t('pages.users.accountOff')}</option>
          </StudioField>
          <span className="access-count" role="status">
            {t('pages.users.resultCount', { shown: visibleUsers.length, total: users.length })}
          </span>
          {(query || access) && <StudioButton icon="arrow-counter-clockwise" variant="quiet" onClick={clearFilters}>
            {t('pages.users.clearFilters')}
          </StudioButton>}
        </div>
        <p className="access-hint"><AppIcon name="info" size={19} />{t('adminUx.membershipHint')}</p>
        {visibleUsers.length === 0 ? <div className="access-empty">
          <AppIcon name={users.length ? 'magnifying-glass' : 'users'} size={34} />
          <strong>{t(users.length ? 'pages.users.noMatches' : 'adminUx.noUsers')}</strong>
        </div> : <>
          <div className="access-columns" aria-hidden="true">
            <span>{t('forms.email')}</span>
            <span>{t('forms.role')}</span>
            <span>{t('pages.users.status')}</span>
            <span>{t('pages.users.actions')}</span>
          </div>
          <ul className="access-list">
            {visibleUsers.map(user => <li key={user.id} className="access-entry">
              <div className="access-identity"><AppIcon name="user-circle" size={30} /><strong>{user.email}</strong></div>
              <div className="access-role">
                <strong>{t('adminUx.roles.' + user.role)}</strong>
                <StudioBadge tone={areaOf(user) === 'all' ? 'neutral' : 'brand'}>
                  {t('pages.users.scope.' + areaOf(user))}
                </StudioBadge>
                <small>{t('adminUx.roleHints.' + user.role)}</small>
              </div>
              <div className="access-status">
                <StudioBadge icon={user.membership_active ? 'check-circle' : 'x-circle'}
                  tone={user.membership_active ? 'success' : 'neutral'}>
                  {t(user.membership_active ? 'adminUx.accessActive' : 'adminUx.accessInactive')}
                </StudioBadge>
                {user.is_active === false && <StudioBadge tone="danger" icon="lock-key">
                  {t('adminUx.globalInactive')}
                </StudioBadge>}
              </div>
              <div className="access-actions" role="group" aria-label={user.email}>
                <StudioButton icon="pencil-simple" aria-haspopup="dialog"
                  onClick={({ currentTarget }) => runAction(() => openEdit(user.id, currentTarget))}>
                  {t('buttons.edit')}
                </StudioButton>
                <StudioButton icon={user.membership_active ? 'x-circle' : 'check-circle'}
                  onClick={() => runAction(() => handleToggleMembership(user))}>
                  {t(user.membership_active ? 'buttons.deactivate' : 'buttons.activate')}
                </StudioButton>
                {isSuperAdmin && <StudioButton variant="quiet" icon="lock-key" aria-haspopup="dialog"
                  onClick={() => runAction(() => resetPassword(user))}>{t('pages.users.generateReset')}</StudioButton>}
              </div>
            </li>)}
          </ul>
        </>}
      </fieldset>
    </StudioCard>}

    <StudioModal isOpen={modalOpen} title={t(form.id ? 'pages.users.editUser' : 'pages.users.addUser')}
      returnFocusRef={form.id ? editTriggerRef : undefined}
      dismissible={!busy} onClose={closeModal} className="access-dialog"
      actions={<>
        <StudioButton onClick={closeModal} disabled={busy}>{t('buttons.close')}</StudioButton>
        <StudioButton variant="primary" icon="floppy-disk" type="submit" form={formId} loading={busy}>
          {t('buttons.save')}
        </StudioButton>
      </>}>
      <ThemeSwitch compact />
      <form id={formId} onSubmit={event => { event.preventDefault(); runAction(submit); }}>
        <fieldset className="studio-admin-fields access-form" disabled={busy}>
          {error && <AdminNotice tone="danger">{error}</AdminNotice>}
          <div className="access-credentials">
            <StudioField type="email" autoComplete="off" label={t('forms.email')} value={form.email}
              onChange={event => setForm(prev => ({ ...prev, email: event.target.value }))}
              disabled={Boolean(form.id) && !isSuperAdmin} required />
            {!form.id && <StudioField type="password" autoComplete="new-password" label={t('forms.password')}
              value={form.password} required
              onChange={event => setForm(prev => ({ ...prev, password: event.target.value }))} />}
          </div>
          {form.id && isSuperAdmin && <label className="access-toggle access-global">
            <input type="checkbox" checked={form.is_active}
              onChange={event => setForm(prev => ({ ...prev, is_active: event.target.checked }))} />
            {t('adminUx.globalActive')}
          </label>}
          <h3 className="studio-admin-title"><AppIcon name="buildings" />{t('pages.users.companyAccess')}</h3>
          {form.memberships.map((membership, index) => (
            <section key={index} className="access-membership"
              aria-label={t('pages.users.companyAccess') + ' ' + (index + 1)}>
              <div className="access-credentials">
                <StudioField as="select" label={t('common.company')}
                  aria-label={t('pages.users.selectCompany') + ' ' + (index + 1)}
                  value={membership.company_id} disabled={!isSuperAdmin} required
                  onChange={event => setMembershipAt(index, 'company_id', event.target.value)}>
                  <option value="">{t('pages.users.selectCompany')}</option>
                  {availableCompanies.map(company => (
                    <option key={company.id} value={company.id}
                      disabled={form.memberships.some((other, otherIndex) =>
                        otherIndex !== index && Number(other.company_id) === Number(company.id))}>
                      {company.name}
                    </option>
                  ))}
                </StudioField>
                <StudioField as="select" label={t('forms.role')} aria-label={t('forms.role') + ' ' + (index + 1)}
                  value={membership.role} hint={t('adminUx.roleHints.' + membership.role)}
                  onChange={event => setMembershipAt(index, 'role', event.target.value)}>
                  {['admin', 'editor', 'operatore', 'viewer'].map(role =>
                    <option key={role} value={role}>{t('adminUx.roles.' + role)}</option>)}
                </StudioField>
              </div>
              <StudioField as="select" label={t('pages.users.scope.label')}
                aria-label={t('pages.users.scope.label') + ' ' + (index + 1)}
                value={areaOf(membership, form)} disabled={unrestricted(membership, form)}
                hint={t(unrestricted(membership, form) ? 'pages.users.scope.adminHint' : 'pages.users.scope.hint')}
                onChange={event => setMembershipAt(index, 'access_scope', event.target.value)}>
                {scopes.map(scope => <option key={scope} value={scope}>{t('pages.users.scope.' + scope)}</option>)}
              </StudioField>
              <div className="access-options">
                <label className="access-toggle">
                  <input type="checkbox" checked={membership.is_active}
                    onChange={event => setMembershipAt(index, 'is_active', event.target.checked)} />
                  {t('adminUx.accessActive')}
                </label>
                {isSuperAdmin && form.memberships.length > 1 &&
                  <StudioButton variant="danger" icon="trash" onClick={() => removeMembership(index)}>
                    {t('buttons.remove')}
                  </StudioButton>}
              </div>
            </section>
          ))}
          {isSuperAdmin && unusedCompanies.length > 0 &&
            <StudioButton icon="plus" onClick={addMembership}>{t('pages.users.addCompanyAccess')}</StudioButton>}
        </fieldset>
      </form>
    </StudioModal>

    <StudioModal isOpen={Boolean(resetResult)} title={t('pages.users.generateReset')} onClose={dismissReset}
      className="access-reset" actions={<StudioButton onClick={dismissReset}>{t('buttons.close')}</StudioButton>}>
      <ThemeSwitch compact />
      {resetResult && <div className="access-form">
        <strong>{resetResult.email}</strong>
        <AdminNotice tone="warning" icon="lock-key">
          {t(resetResult.token ? 'adminUx.resetPrivate' : 'adminUx.resetDeliveryUnconfirmed')}
        </AdminNotice>
        {resetResult.token && <>
          <StudioField type={showToken ? 'text' : 'password'} value={resetResult.token}
            label={t('pages.users.resetToken')} readOnly autoComplete="off" />
          <StudioButton icon={showToken ? 'lock-key' : 'eye'} onClick={() => setShowToken(!showToken)}>
            {t(showToken ? 'adminUx.hideToken' : 'adminUx.showToken')}
          </StudioButton>
        </>}
        {resetResult.expires_at && <p className="muted">{t('adminUx.expiresAt')}{' '}
          <time dateTime={resetResult.expires_at}>
            {new Date(resetResult.expires_at).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })}
          </time>
        </p>}
      </div>}
    </StudioModal>
  </div>;
};

export default UsersAdminPage;
