import { useTranslation } from 'react-i18next';
import { useCompanyCapabilities } from './CompanyCapabilities.jsx';
import StudioNotice from '../components/studio/StudioNotice.jsx';

export default function ModuleNotice({ module }) {
  const { t } = useTranslation();
  const capabilities = useCompanyCapabilities();
  return capabilities.state(module) === 'read_only' ? (
    <StudioNotice icon="eye">{t('modules.ui.readOnly')}</StudioNotice>
  ) : null;
}
export function CapabilityRoute({ capability, children }) {
  const { t } = useTranslation();
  const modules = useCompanyCapabilities();
  return modules.can(capability, 'read') ? children : (
    <StudioNotice tone="danger" icon="lock-key">{t('errors.MODULE_DISABLED')}</StudioNotice>
  );
}
