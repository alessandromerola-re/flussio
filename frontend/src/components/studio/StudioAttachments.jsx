import AppIcon from '../AppIcon.jsx';
import MovementAttachmentsButton from '../MovementAttachmentsButton.jsx';
import AttachmentPreviewModal from '../AttachmentPreviewModal.jsx';
import StudioButton from './StudioButton.jsx';

export function attachmentIconName(file) {
  const name = file?.original_name || file?.file_name || '';
  const extension = name.split('.').at(-1)?.toLowerCase();
  const mime = file?.mime_type || '';
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(extension)) return 'image';
  if (mime === 'application/pdf' || extension === 'pdf') return 'file-pdf';
  if (['xls', 'xlsx', 'csv'].includes(extension)) return 'file-xls';
  if (['doc', 'docx', 'odt'].includes(extension)) return 'file-doc';
  if (['zip', '7z', 'rar'].includes(extension)) return 'file-zip';
  return 'file';
}

// Ready for a page migration: leave its existing request/race handling,
// single-file shortcut, download and preview logic in the established control.
export function StudioMovementAttachments({ movement, dialogHost, emptyLabel = 'Nessun allegato' }) {
  const count = Number(movement.attachment_count || movement.attachments_count || 0);
  return <span className="studio-attachments">
    {count > 0 ? <MovementAttachmentsButton movement={movement} dialogHost={dialogHost} /> : <span className="studio-attachments__empty" aria-label={emptyLabel}>—</span>}
  </span>;
}

export function StudioAttachmentPreview(props) {
  return <div className="studio-attachments"><AttachmentPreviewModal {...props} /></div>;
}

// Presentational only: the caller owns existing fetch/upload/retry/permission
// rules. Failed or unsupported previews never remove the download action.
export function StudioAttachmentList({
  files = [], loading = false, error = '', onRetry, onOpen, onDownload,
  emptyLabel = 'Nessun allegato', loadingLabel = 'Caricamento allegati…',
  retryLabel = 'Riprova', downloadLabel = 'Scarica', className = '',
}) {
  return <div className={('studio-attachment-list ' + className).trim()} aria-busy={loading || undefined}>
    {loading && <p className="studio-status" role="status"><AppIcon name="spinner-gap" className="studio-spinner" />{loadingLabel}</p>}
    {error && <div className="studio-error" role="alert"><AppIcon name="x-circle" /><span>{error}</span>{onRetry && <StudioButton variant="quiet" onClick={onRetry}>{retryLabel}</StudioButton>}</div>}
    {!loading && !error && !files.length && <p className="studio-muted">{emptyLabel}</p>}
    {!!files.length && <ul>
      {files.map(file => {
        const name = file.original_name || file.file_name || 'Documento';
        return <li key={file.id}>
          <AppIcon name={attachmentIconName(file)} size={24} />
          {onOpen ? <button className="studio-attachment-list__name" type="button" onClick={() => onOpen(file)}>{name}</button> : <span className="studio-attachment-list__name">{name}</span>}
          {onDownload && <StudioButton variant="quiet" icon="download-simple" onClick={() => onDownload(file)} aria-label={downloadLabel + ': ' + name}>{downloadLabel}</StudioButton>}
        </li>;
      })}
    </ul>}
  </div>;
}
