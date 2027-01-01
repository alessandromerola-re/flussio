import { useTranslation } from 'react-i18next';
import AppIcon from '../AppIcon.jsx';
import '../../styles/studio-admin.css';

export { default as AdminNotice } from './StudioNotice.jsx';

export function AdminHeader({ icon, title, children }) {
  const { t } = useTranslation();
  return <header className="studio-core-header">
    <div>
      <div className="studio-core-kicker">
        <AppIcon name={icon} size={19} />{t('nav.administration')}
      </div>
      <h1>{title}</h1>
    </div>
    {children && <div className="studio-core-actions">{children}</div>}
  </header>;
}
