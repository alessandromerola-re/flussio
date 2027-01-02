import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { api, setActiveCompanyId, setToken } from '../services/api.js';
import { writeCompanies } from '../utils/companyStorage.js';
import { getErrorMessage } from '../utils/errorMessages.js';
import AppIcon from '../components/AppIcon.jsx';
import StudioBadge from '../components/studio/StudioBadge.jsx';
import StudioButton from '../components/studio/StudioButton.jsx';
import StudioField from '../components/studio/StudioField.jsx';
import { DEFAULT_BRANDING } from '../utils/defaultBranding.js';
import '../styles/studio-components.css';
import '../styles/studio-login.css';

const LoginPage = ({ onLogin, brandLogoUrl }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [reset,setReset] = useState(false);
  const [changed,setChanged] = useState(false);
  const passwordId = useId();
  const loginLock = useRef(false);
  const generation = useRef(0);
  useEffect(() => () => { generation.current += 1; }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (loginLock.current) return;
    const current = generation.current;
    loginLock.current = true;
    setError(null);
    setLoading(true);
    try {
      const data = await api.login({ email: email.trim(), password, remember });
      if (current !== generation.current) return;
      setToken(data.token, data.role, remember);
      writeCompanies(data.companies);
      setActiveCompanyId(data.default_company_id);
      onLogin(data.token);
      navigate('/', { replace: true });
    } catch (err) {
      if (current === generation.current) setError(getErrorMessage(t, err));
    } finally {
      loginLock.current = false;
      if (current === generation.current) setLoading(false);
    }
  };

  async function submitReset(event) {
    event.preventDefault();
    if (loginLock.current) return;
    const fields = new FormData(event.currentTarget);
    const next = fields.get('next');
    if (next !== fields.get('repeat')) return setError(t('reset.mismatch'));
    loginLock.current=true;
    setLoading(true);
    setError(null);
    try {
      await api.resetPassword({token:fields.get('code').trim(),password:next});
      setReset(false);
      setPassword('');
      setChanged(true);
    } catch { setError(t('reset.failed')); }
    finally { loginLock.current=false; setLoading(false); }
  }

  return (
    <main className="studio-surface studio-login">
      <div className="studio-login__panel">
        <div className="studio-login__welcome">
          <div className="studio-login__identity">
            {brandLogoUrl ? <img className="studio-login__logo" src={brandLogoUrl} alt="Flussio" /> : (
              <span className="studio-login__brand">
                <img src={DEFAULT_BRANDING.variants.favicon.url} alt="" width="40" height="40" />
                Flussio
              </span>
            )}
            <StudioBadge icon="shield-check" tone="brand">{t('pages.login.protectedBadge')}</StudioBadge>
          </div>
          <div className="studio-login__intro">
            <h2>{t('pages.login.welcomeTitle')}</h2>
            <p>{t('pages.login.welcomeText')}</p>
          </div>
          <svg className="studio-login__flow" viewBox="0 0 480 185" fill="none" aria-hidden="true" focusable="false">
            <path d="M0 121 C114 121 118 46 226 70 S360 155 480 29 V185 H0Z" fill="currentColor" opacity=".07" />
            <path d="M0 121 C114 121 118 46 226 70 S360 155 480 29" stroke="currentColor" opacity=".26" strokeWidth="2" />
            <path d="M0 78 C91 78 90 149 190 139 S296 35 370 34 S440 56 480 54 V185 H0Z" fill="currentColor" opacity=".09" />
            <path d="M0 78 C91 78 90 149 190 139 S296 35 370 34 S440 56 480 54" stroke="currentColor" strokeWidth="2.5" />
            <circle cx="370" cy="34" r="13" fill="currentColor" opacity=".13" />
            <circle cx="370" cy="34" r="5" fill="var(--studio-surface)" stroke="currentColor" strokeWidth="3" />
          </svg>
        </div>

        {reset ? (
          <form key="reset" className="studio-login__form" onSubmit={submitReset} aria-busy={loading}>
            <h1>{t('reset.title')}</h1>
            <StudioField label={t('reset.code')} type="password" autoComplete="one-time-code" name="code" disabled={loading} required />
            <StudioField label={t('reset.new')} type="password" autoComplete="new-password" name="next" minLength={12} disabled={loading} required />
            <StudioField label={t('reset.repeat')} type="password" autoComplete="new-password" name="repeat" disabled={loading} required />
            {error && <div role="alert" className="studio-error"><AppIcon name="x-circle" /><span>{error}</span></div>}
            <StudioButton type="submit" variant="primary" icon="lock-key" loading={loading}>{t('reset.title')}</StudioButton>
            <StudioButton variant="quiet" icon="arrow-left" disabled={loading} onClick={() => { setReset(false); setError(null); }}>
              {t('reset.back')}
            </StudioButton>
          </form>
        ) : (
          <form key="login" className="studio-login__form" onSubmit={handleSubmit} aria-busy={loading}>
            <div className="studio-login__heading">
              <h1>{t('pages.login.title')}</h1>
              <p>{t('pages.login.subtitle')}</p>
            </div>
            <StudioField
              label={t('forms.email')}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={t('placeholders.email')}
              autoComplete="email"
              name="email"
              autoCapitalize="none"
              spellCheck={false}
              disabled={loading}
              required
            />

            <div className="studio-field">
              <label className="studio-field__label" htmlFor={passwordId}>{t('forms.password')}</label>
              <div className="studio-login__password">
                <input
                  id={passwordId}
                  className="studio-field__control"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={t('placeholders.password')}
                  autoComplete="current-password"
                  disabled={loading}
                  required
                />
                <button
                  type="button"
                  className="studio-login__visibility"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? t('forms.hidePassword') : t('forms.showPassword')}
                  aria-pressed={showPassword}
                  aria-controls={passwordId}
                  title={showPassword ? t('forms.hidePassword') : t('forms.showPassword')}
                >
                  <AppIcon name="eye" size={23} />
                </button>
              </div>
            </div>

            <label className="studio-login__remember">
              <input type="checkbox" checked={remember} disabled={loading} onChange={(event) => setRemember(event.target.checked)} />
              <span>{t('forms.rememberMe')}</span>
            </label>
            {error && <div className="studio-error" role="alert"><AppIcon name="x-circle" /><span>{error}</span></div>}
            {changed && <p className="studio-login__success" role="status">{t('reset.done')}</p>}
            <StudioButton type="submit" variant="primary" icon="arrow-right" className="studio-login__submit" loading={loading}>
              {loading ? t('common.loading') : t('buttons.login')}
            </StudioButton>
            <StudioButton variant="quiet" icon="lock-key" disabled={loading}
              onClick={() => { setReset(true); setChanged(false); setError(null); }}>
              {t('reset.haveCode')}
            </StudioButton>
            <details className="studio-login__help">
              <summary>{t('pages.login.firstAccessTitle')}<AppIcon name="caret-down" size={18} /></summary>
              <p>{t('pages.login.firstAccessText')}</p>
            </details>
          </form>
        )}
      </div>
    </main>
  );
};

export default LoginPage;
