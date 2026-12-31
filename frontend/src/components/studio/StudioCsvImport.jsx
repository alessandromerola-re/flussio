import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ThemeSwitch } from './StudioAppearance.jsx';
import StudioButton from './StudioButton.jsx';
import StudioField from './StudioField.jsx';
import StudioModal from './StudioModal.jsx';
import { getErrorMessage } from '../../utils/errorMessages.js';
import { api } from '../../services/api.js';

// Each mounting owns its selection, preview and submission state.
export default function StudioCsvImport({ entity, label, onClose, onImported }) {
  const { t } = useTranslation();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const selection = useRef(null);

  const pick = async event => {
    const next = event.target.files?.[0] || null;
    selection.current = next;
    setFile(null);
    setPreview('');
    setSummary('');
    setError('');
    if (!next) return;
    try {
      const text = await next.text();
      if (selection.current !== next) return;
      setPreview(text.split(/\r?\n/).filter(line => line.trim()).slice(0, 6).join('\n'));
      setFile(next);
    } catch {
      if (selection.current === next) setError(t('pages.registry.readError'));
    }
  };

  const submit = async () => {
    if (!file || loading) return;
    setLoading(true);
    setError('');
    try {
      const result = await api.importEntityCsv(entity, file);
      setSummary(t('pages.registry.importSummary', {
        ok: result.ok, created: result.created, updated: result.updated, errors: result.errors,
      }));
      await onImported();
    } catch (reason) {
      setError(getErrorMessage(t, reason));
    } finally {
      setLoading(false);
    }
  };

  return <StudioModal isOpen onClose={onClose} dismissible={!loading}
    closeLabel={t('pages.movements.closeDialog')}
    title={t('pages.movements.importCsv') + ' · ' + label}
    actions={<>
      <StudioButton onClick={onClose} disabled={loading}>{t('buttons.close')}</StudioButton>
      <StudioButton variant="primary" icon="upload-simple" onClick={submit} disabled={!file || Boolean(summary)} loading={loading}>
        {t('pages.registry.importConfirm')}
      </StudioButton>
    </>}>
    <ThemeSwitch compact />
    <StudioField type="file" label={t('pages.movements.selectCsv')} accept=".csv,text/csv" onChange={pick} disabled={loading} />
    {preview && <pre className="studio-csv-preview" tabIndex={0}>{preview}</pre>}
    {summary && <p role="status">{summary}</p>}
    {error && <p className="studio-error" role="alert">{error}</p>}
  </StudioModal>;
}
