import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { canPermission } from '../../utils/permissions.js';
import { formatCurrency } from '../../utils/currency.js';
import AppIcon from '../AppIcon.jsx';
import StudioButton from './StudioButton.jsx';
import StudioField from './StudioField.jsx';
import StudioModal from './StudioModal.jsx';
import { ThemeSwitch } from './StudioAppearance.jsx';
import '../../styles/studio-movement-editor.css';

function FileChoice({ file, setFile, maxMb, disabled, retry }) {
  const { t } = useTranslation();
  const input = useRef(null);
  const hint = useId();
  return <div className="movement-editor__attachment">
    <AppIcon name={file ? 'file' : 'attachment'} size={24} />
    <div>
      <strong>{file ? file.name : t('pages.movements.attachments')}</strong>
      <span id={hint}>{t('pages.movements.editor.fileHint', { maxMb })}</span>
    </div>
    <label className="movement-editor__choose">
      {t(file ? 'pages.movements.editor.changeFile' : 'pages.movements.editor.chooseFile')}
      <input ref={input} type="file" accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx"
        aria-label={t('pages.movements.attachments')} aria-describedby={hint} disabled={disabled}
        onChange={event => setFile(event.target.files?.[0] || null)} />
    </label>
    {file && !retry && <StudioButton variant="quiet" icon="close" disabled={disabled}
      aria-label={t('pages.movements.editor.removeFile')}
      onClick={() => {
        input.current.value = '';
        setFile(null);
        input.current.focus();
      }} />}
  </div>;
}

export default function MovementEditor({
  movementModalOpen, closeMovementModal, returnFocusRef, handleSubmit, submitLoading, createdMovementId,
  editingMovementId, preserveAllocations, editingAllocations, form, handleChange, handleTypeChange,
  accounts, contactSearch, handleContactSearch, setShowContactResults, handleAutocompleteKeyDown,
  contactResults, contactActiveIndex, setContactActiveIndex, handleSelectContact, showContactResults,
  handleCategoryChange, movementCategoryOptions, modules, properties, jobs, selected, newAttachmentFile,
  setNewAttachmentFile, maxAttachmentMb, error, submitMessage, finishWithoutAttachment,
}) {
  const { t, i18n } = useTranslation();
  const formId = useId();
  const feedback = useRef(null);
  const activeOption = useRef(null);
  const expanded = Boolean(showContactResults && contactSearch && contactResults.length);

  useEffect(() => {
    if (expanded) activeOption.current?.scrollIntoView?.({ block: 'nearest' });
  }, [expanded, contactActiveIndex]);

  useEffect(() => {
    if (error || submitMessage) feedback.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error, submitMessage]);

  if (!movementModalOpen) return null;
  const transfer = form.type === 'transfer';
  const retry = Boolean(createdMovementId);
  // A retry only uploads the file to the saved movement. The previous fields
  // are locked to avoid implying that edits to them would be submitted again.
  const locked = retry || submitLoading;
  const fixedAmount = locked || preserveAllocations;
  const singleAccount = form.account_in || form.account_out;
  const accountName = id => accounts.find(item => String(item.id) === String(id))?.name;
  const accountSummary = preserveAllocations
    ? editingAllocations.map(item => item.account_name).join(' · ')
    : transfer && singleAccount
      ? [accountName(form.account_out) || '…', accountName(form.account_in) || '…'].join(' → ')
      : accountName(singleAccount);
  const amount = Number(form.amount_total) > 0 ? formatCurrency(form.amount_total) : null;
  const accountField = (field, label, value = form[field]) => (
    <StudioField as="select" label={t('pages.movements.' + label)} required disabled={fixedAmount}
      value={value} onChange={event => handleChange(field, event.target.value)}>
      <option value="">{t('common.none')}</option>
      {accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
    </StudioField>
  );

  const closeContacts = () => {
    setShowContactResults(false);
    setContactActiveIndex(-1);
  };

  const actions = <>
    {!retry && (accountSummary || amount) && <div className="movement-editor__summary" aria-live="polite" aria-atomic="true">
      <span title={accountSummary}>{accountSummary || t('pages.movements.' + form.type)}</span>
      {amount && <strong data-type={form.type}>
        {form.type === 'expense' ? '−' : form.type === 'income' ? '+' : ''}{amount}
      </strong>}
    </div>}
    <StudioButton onClick={retry ? finishWithoutAttachment : closeMovementModal} disabled={submitLoading}>
      {t(retry ? 'pages.movements.editor.finish' : 'buttons.cancel')}
    </StudioButton>
    {canPermission('write') && <StudioButton type="submit" form={formId} variant="primary"
      icon={retry ? 'upload-simple' : 'check'} loading={submitLoading} disabled={retry && !newAttachmentFile}>
      {t(submitLoading ? 'common.loading' : retry ? 'pages.movements.editor.retry' : editingMovementId ? 'buttons.edit' : 'buttons.save')}
    </StudioButton>}
  </>;

  return <StudioModal isOpen returnFocusRef={returnFocusRef} onClose={closeMovementModal} dismissible={!locked}
    title={editingMovementId ? `${t('buttons.edit')} #${editingMovementId}` : t('pages.movements.new')}
    closeLabel={i18n ? t('pages.movements.closeDialog') : undefined}
    className="movement-editor" actions={actions}>
    <ThemeSwitch compact />
    <form id={formId} onSubmit={handleSubmit}>
      {preserveAllocations && <div className="movement-editor__notice" role="status">
        <AppIcon name="lock-key" size={22} />
        <div>{t('pages.movements.preserveAllocations')}
          <strong>{editingAllocations.map(leg => `${leg.account_name}: ${formatCurrency(leg.amount)}`).join(' · ')}</strong>
        </div>
      </div>}
      <div className="movement-editor__primary">
        <StudioField as="select" label={t('pages.movements.type')} required disabled={fixedAmount}
          value={form.type} onChange={event => handleTypeChange(event.target.value)}>
          <option value="" disabled>{t('forms.select')}</option>
          {['income', 'expense', 'transfer'].map(type => <option key={type} value={type}>{t('pages.movements.' + type)}</option>)}
        </StudioField>
        <div className="movement-editor__amount">
          <StudioField label={t('pages.movements.amount')} type="number" step="0.01" inputMode="decimal"
            required disabled={fixedAmount} placeholder="0,00" value={form.amount_total}
            onChange={event => handleChange('amount_total', event.target.value)} />
          <span aria-hidden="true">€</span>
        </div>
        <StudioField label={t('pages.movements.date')} type="date" required disabled={locked}
          value={form.date} onChange={event => handleChange('date', event.target.value)} />
      </div>
      <div className="movement-editor__fields">
        {transfer ? <>
          {accountField('account_out', 'accountFrom')}
          {accountField('account_in', 'accountTo')}
        </> : <>
          {accountField('account_in', 'account', singleAccount)}
          <StudioField as="select" label={t('pages.movements.category')} disabled={locked}
            value={form.category_id} onChange={event => handleCategoryChange(event.target.value)}>
            <option value="">{t('common.none')}</option>
            {movementCategoryOptions.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
          </StudioField>
        </>}
        <div className="movement-editor__contacts">
          <StudioField label={t('pages.movements.contact')} type="text" autoComplete="off" disabled={locked}
            value={contactSearch} placeholder={t('placeholders.searchContacts')} role="combobox"
            aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? 'movement-contact-results' : undefined}
            aria-activedescendant={expanded && contactResults[contactActiveIndex] ? `movement-contact-${contactResults[contactActiveIndex].id}` : undefined}
            onChange={event => {
              setContactActiveIndex(-1);
              handleContactSearch(event.target.value);
            }}
            onFocus={() => contactSearch && setShowContactResults(true)}
            onBlur={closeContacts}
            onKeyDown={event => {
              if (!expanded) {
                if (contactSearch && event.key === 'ArrowDown') setShowContactResults(true);
                return;
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
              }
              handleAutocompleteKeyDown(event, contactResults, contactActiveIndex, setContactActiveIndex, handleSelectContact, closeContacts);
            }} />
          {expanded && <ul id="movement-contact-results" role="listbox" aria-label={t('pages.movements.contact')}>
            {contactResults.map((contact, index) => (
              <li key={contact.id} id={`movement-contact-${contact.id}`} role="option"
                ref={contactActiveIndex === index ? activeOption : null}
                aria-selected={contactActiveIndex >= 0 ? contactActiveIndex === index : String(form.contact_id) === String(contact.id)}
                onMouseDown={event => event.preventDefault()} onClick={() => handleSelectContact(contact)}>
                {contact.name}
              </li>
            ))}
          </ul>}
        </div>
        <StudioField label={t('pages.movements.description')} type="text" disabled={locked}
          value={form.description} placeholder={t('placeholders.description')}
          onChange={event => handleChange('description', event.target.value)} />
        {(modules.can('property_links') || form.property_id) && (
          <StudioField as="select" label={t('pages.movements.property')} disabled={locked || !modules.can('property_links', 'write')}
            value={form.property_id} onChange={event => handleChange('property_id', event.target.value)}>
            <option value="">{t('common.none')}</option>
            {form.property_id && !properties.some(item => String(item.id) === String(form.property_id)) &&
              <option value={form.property_id}>{selected?.property_name || form.property_id}</option>}
            {properties.map(property => <option key={property.id} value={property.id}>{property.name}</option>)}
          </StudioField>
        )}
        {(modules.can('job_links') || form.job_id) && (
          <StudioField as="select" label={t('pages.movements.job')} disabled={locked || !modules.can('job_links', 'write')}
            value={form.job_id} onChange={event => handleChange('job_id', event.target.value)}>
            <option value="">{t('common.none')}</option>
            {form.job_id && !jobs.some(item => String(item.id) === String(form.job_id)) &&
              <option value={form.job_id}>{selected?.job_name || form.job_id}</option>}
            {jobs.map(job => <option key={job.id} value={job.id}>{job.name || job.title}</option>)}
          </StudioField>
        )}
      </div>
      <FileChoice file={newAttachmentFile} setFile={setNewAttachmentFile} maxMb={maxAttachmentMb}
        disabled={submitLoading} retry={retry} />
      {(error || submitMessage) && <div className="movement-editor__notice" ref={feedback} role={error ? 'alert' : 'status'}>
        <AppIcon name={error ? 'warning' : 'check-circle'} size={22} />
        <div>{error}{submitMessage && <strong>{submitMessage}</strong>}</div>
      </div>}
    </form>
  </StudioModal>;
}
