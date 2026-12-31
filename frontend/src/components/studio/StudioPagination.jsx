import { useTranslation } from 'react-i18next';
import StudioButton from './StudioButton.jsx';

export default function StudioPagination({ label, offset, pageSize, hasMore, setOffset }) {
  const { t } = useTranslation();
  return <nav className="studio-pagination" aria-label={label}>
    <StudioButton disabled={!offset} icon="arrow-left" onClick={() => setOffset(value => Math.max(0, value - pageSize))}>
      {t('pages.property.previous')}
    </StudioButton>
    <span>{t('pages.property.page')} {offset / pageSize + 1}</span>
    <StudioButton disabled={!hasMore} icon="arrow-right" onClick={() => setOffset(value => value + pageSize)}>
      {t('pages.property.next')}
    </StudioButton>
  </nav>;
}
