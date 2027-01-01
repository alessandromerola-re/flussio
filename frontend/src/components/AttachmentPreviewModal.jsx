import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Modal from './Modal.jsx';
import PdfPreview from './PdfPreview.jsx';

const AttachmentPreviewModal = ({ isOpen, onClose, attachment, fetchPreviewBlob, onDownload, downloadError = '' }) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);

  const mimeType = attachment?.mime_type?.split(';')[0].trim().toLowerCase() || '';
  const isImage = mimeType.startsWith('image/');
  const isPdf = mimeType === 'application/pdf';
  const previewAvailable = isImage || isPdf;

  useEffect(() => {
    let cancelled = false;
    let objectUrl = '';

    const load = async () => {
      if (!isOpen || !attachment || !previewAvailable) {
        setPreview(null);
        setError('');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError('');
      try {
        const blob = await fetchPreviewBlob(attachment);
        if (cancelled) {
          return;
        }
        if (isImage) objectUrl = URL.createObjectURL(blob);
        setPreview({ id: attachment.id, imageUrl: objectUrl, pdf: isPdf ? blob : null });
      } catch (previewError) {
        if (!cancelled) {
          setError(t('pages.movements.previewLoadError'));
          setPreview(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [isOpen, attachment?.id, mimeType]);

  if (!isOpen || !attachment) {
    return null;
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="preview-modal-content" title={t('pages.movements.attachmentPreview')}>
        <h2>{t('pages.movements.attachmentPreview')}</h2>
        <p className="muted">{attachment.original_name || attachment.file_name}</p>

        {loading && <div className="muted">{t('common.loading')}</div>}

        {!loading && error && <div role="alert" className="error">{error}</div>}

        {!loading && preview?.id === attachment.id && preview?.imageUrl && isImage && (
          <img className="attachment-preview-image" src={preview.imageUrl} alt={attachment.original_name || attachment.file_name} />
        )}

        {!loading && preview?.id === attachment.id && preview?.pdf && isPdf && (
          <PdfPreview key={attachment.id} blob={preview.pdf} />
        )}

        {!loading && !previewAvailable && (
          <div className="muted">{t('pages.movements.previewNotAvailable')}</div>
        )}

        {downloadError && <div className="error" role="alert">{downloadError}</div>}

        <div className="modal-actions">
          <button type="button" className="ghost" onClick={() => onDownload(attachment)}>
            {t('buttons.download')}
          </button>
          <button type="button" onClick={onClose}>{t('buttons.close')}</button>
        </div>
    </Modal>
  );
};

export default AttachmentPreviewModal;
