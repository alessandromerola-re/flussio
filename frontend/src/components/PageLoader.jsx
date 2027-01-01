import { useTranslation } from 'react-i18next';
import AppIcon from './AppIcon.jsx';

export default function PageLoader({ label }) {
  const { t } = useTranslation();
  return <div className="page-loader" role="status" aria-live="polite">
    <AppIcon name="spinner-gap" size={24} className="page-loader-spinner" />
    <span>{label ?? t('common.loading')}</span>
  </div>;
}
