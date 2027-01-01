import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { canPermission } from '../../utils/permissions.js';
import { formatCurrency } from '../../utils/currency.js';
import { formatDateIT } from '../../utils/date.js';
import AppIcon from '../AppIcon.jsx';
import Modal from '../Modal.jsx';
import StudioButton from './StudioButton.jsx';
import StudioBadge from './StudioBadge.jsx';
import { ThemeSwitch } from './StudioAppearance.jsx';
import { attachmentIconName, StudioAttachmentPreview } from './StudioAttachments.jsx';
import '../../styles/studio-movement-detail.css';

function DetailRow({ icon, label, children }) {
  return <div>
    <dt><AppIcon name={icon} size={18} />{label}</dt>
    <dd>{children}</dd>
  </div>;
}

function MovementAccounts({ movement }) {
  const { t } = useTranslation();
  const accounts = movement.accounts || [];
  const transfer = movement.type === 'transfer';
  const split = accounts.length > (transfer ? 2 : 1);
  if (!accounts.length) {
    return <DetailRow icon="wallet" label={t('pages.movements.account')}>{t('common.none')}</DetailRow>;
  }
  return accounts.map((leg, index) => {
    const label = transfer && ['out', 'in'].includes(leg.direction)
      ? t(leg.direction === 'out' ? 'pages.movements.accountFrom' : 'pages.movements.accountTo')
      : t(split ? 'pages.movements.detailStudio.allocations' : 'pages.movements.account');
    return <DetailRow key={index} icon="wallet" label={label}>
      <span>{leg.account_name || t('common.none')}</span>
      {split && <span className="ledger-detail__share">{formatCurrency(leg.amount)}</span>}
    </DetailRow>;
  });
}

function FilePicker({ file, setFile, onUpload, loading, maxMb }) {
  const { t } = useTranslation();
  const hint = useId();
  const input = useRef(null);
  const filename = useId();
  return <div className="ledger-detail__upload">
    <div className="ledger-detail__picker">
      <label>
        <AppIcon name={file ? 'file' : 'plus'} />
        <span id={filename} aria-live="polite">{file?.name || t('pages.movements.detailStudio.chooseFile')}</span>
        <input ref={input} type="file" accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx" disabled={loading}
          aria-label={t('pages.movements.detailStudio.chooseFile')} aria-describedby={file ? filename + ' ' + hint : hint}
          onChange={event => {
            const next = event.target.files?.[0];
            if (next) setFile(next);
            // React owns the selection. Let the native picker fire again for the same file.
            event.target.value = '';
          }} />
      </label>
      {file && <StudioButton variant="quiet" icon="x" disabled={loading}
        aria-label={t('pages.movements.detailStudio.removeFile')} aria-describedby={filename}
        onClick={() => { setFile(null); input.current?.focus(); }} />}
    </div>
    <StudioButton variant="secondary" icon="upload-simple" disabled={!file} loading={loading} onClick={onUpload}>
      {loading ? t('common.loading') : t('buttons.upload')}
    </StudioButton>
    <small id={hint}>{t('pages.movements.detailStudio.fileHint', { maxMb })}</small>
  </div>;
}

export default function MovementDetail({
  selected, returnFocusRef, attachments, attachmentsLoading, attachmentsError, onRetryAttachments,
  attachmentFile, setAttachmentFile, maxAttachmentMb, uploadLoading, uploadError, uploadMessage,
  previewAttachment, fetchPreviewBlob, onPreview, onClosePreview, onDownload,
  onUpload, onDeleteAttachment, onEdit, onDelete, canDeleteMovement, onClose,
}) {
  const { t } = useTranslation();
  const [failedDownload, setFailedDownload] = useState(null);
  const id = useId();
  const writable = canPermission('write');
  const deletable = canPermission('delete_sensitive');
  const locked = Boolean(selected.rental_code);
  const tone = selected.type === 'income' ? 'success' : selected.type === 'expense' ? 'danger' : 'brand';
  const download = async file => {
    setFailedDownload(null);
    try {
      await onDownload(file);
    } catch {
      setFailedDownload(file.id);
    }
  };
  const errorLabel = t('pages.movements.attachmentDownloadError');
  return <>
    <Modal isOpen returnFocusRef={returnFocusRef} onClose={onClose} className="studio-modal ledger-detail"
      overlayClassName="ledger-detail-overlay" title={t('pages.movements.details') + ' #' + selected.id}
      closeLabel={t('pages.movements.detailStudio.close')}>
      <header className="ledger-detail__header">
        <AppIcon name="movements" size={23} />
        <h2>{t('pages.movements.details')}</h2>
        <ThemeSwitch compact />
      </header>
      <div className="studio-modal__body">
        <div className="ledger-detail__summary">
          <span id={id}>{t('rentals.movement')} #{selected.id}</span>
          <h3>{selected.description || t('common.none')}</h3>
          <div className="ledger-detail__amount">
            <strong data-tone={tone}>{formatCurrency(selected.amount_total)}</strong>
            <StudioBadge tone={tone} icon={selected.type === 'transfer' ? 'arrows-left-right' : undefined}>
              {t('pages.movements.' + selected.type)}
            </StudioBadge>
          </div>
        </div>
        {locked && <p className="ledger-detail__locked">
          <AppIcon name="lock-key" /><span>{t('rentals.lockedMovement')} · {selected.rental_code}</span>
        </p>}
        <dl className="ledger-detail__facts">
          <DetailRow icon="calendar" label={t('pages.movements.date')}>{formatDateIT(selected.date)}</DetailRow>
          <DetailRow icon="user-circle" label={t('pages.movements.contact')}>{selected.contact_name || t('common.none')}</DetailRow>
          <DetailRow icon="tag" label={t('pages.movements.category')}>{selected.category_name || t('common.none')}</DetailRow>
          <MovementAccounts movement={selected} />
          <DetailRow icon="buildings" label={t('pages.movements.property')}>{selected.property_name || t('common.none')}</DetailRow>
          <DetailRow icon="briefcase" label={t('pages.movements.job')}>{selected.job_name || t('common.none')}</DetailRow>
          {selected.recurring_template_title && <DetailRow icon="recurring" label={t('pages.recurring.badge')}>
            {selected.recurring_template_title}
          </DetailRow>}
          <DetailRow icon="users" label={t('pages.movements.createdBy')}>{selected.created_by_name || t('common.none')}</DetailRow>
        </dl>

        <section className="ledger-detail__files" aria-labelledby={id + '-files'}>
          <h3 id={id + '-files'}><AppIcon name="attachment" />{t('pages.movements.attachments')}
            {!attachmentsLoading && !attachmentsError && <span>{attachments.length}</span>}
          </h3>
          {attachmentsLoading && <p className="studio-status" role="status">{t('common.loading')}</p>}
          {attachmentsError && <div className="studio-error" role="alert">
            <span>{attachmentsError}</span>
            <StudioButton variant="quiet" onClick={onRetryAttachments}>{t('pages.movements.retryAttachments')}</StudioButton>
          </div>}
          {!attachmentsLoading && !attachmentsError && !attachments.length && <p className="studio-muted">{t('pages.movements.noAttachments')}</p>}
          {attachments.length > 0 && <ul>
            {attachments.map(file => {
              const name = file.original_name || file.file_name;
              const reference = id + '-file-' + file.id;
              return <li key={file.id}>
                <button id={reference} type="button" className="ledger-detail__filename"
                  onClick={() => { setFailedDownload(null); onPreview(file); }}>
                  <AppIcon name={attachmentIconName(file)} size={24} />
                  <span>{name}</span>
                </button>
                <StudioButton variant="quiet" icon="download-simple" aria-label={t('buttons.download')}
                  aria-describedby={reference} title={t('buttons.download')} onClick={() => download(file)} />
                {deletable && <StudioButton variant="quiet" className="ledger-detail__remove" icon="trash"
                  aria-label={t('buttons.delete')} aria-describedby={reference} title={t('buttons.delete')}
                  disabled={uploadLoading} onClick={() => onDeleteAttachment(file.id)} />}
                {!previewAttachment && failedDownload === file.id && <p role="alert" className="studio-error">{errorLabel}</p>}
              </li>;
            })}
          </ul>}
          {writable && <FilePicker file={attachmentFile} setFile={setAttachmentFile} onUpload={onUpload}
            loading={uploadLoading} maxMb={maxAttachmentMb} />}
          {uploadMessage && <p className="ledger-detail__success" role="status">{uploadMessage}</p>}
          {uploadError && <p className="studio-error" role="alert">{uploadError}</p>}
        </section>
      </div>
      <footer className="studio-modal__actions">
        {!locked && deletable && canDeleteMovement(selected) && <StudioButton variant="danger" icon="trash"
          aria-label={t('buttons.delete')} aria-describedby={id} title={t('buttons.delete')}
          disabled={uploadLoading} onClick={() => onDelete(selected.id)}>{t('buttons.delete')}</StudioButton>}
        <StudioButton variant="secondary" onClick={onClose}>{t('buttons.close')}</StudioButton>
        {!locked && writable && <StudioButton variant="primary" icon="pencil-simple" disabled={uploadLoading}
          onClick={onEdit}>{t('buttons.edit')}</StudioButton>}
      </footer>
    </Modal>
    <StudioAttachmentPreview isOpen={Boolean(previewAttachment)} attachment={previewAttachment}
      onClose={onClosePreview} fetchPreviewBlob={fetchPreviewBlob} onDownload={download}
      downloadError={previewAttachment && failedDownload === previewAttachment.id ? errorLabel : ''} />
  </>;
}
