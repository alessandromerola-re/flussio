import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ThemeSwitch } from './StudioAppearance.jsx';
import StudioButton from './StudioButton.jsx';
import StudioField from './StudioField.jsx';
import StudioModal from './StudioModal.jsx';
import { getErrorMessage } from '../../utils/errorMessages.js';

export function RegistryEditor({
  tab, editingId, form, setForm, onSave, onClose, categories, contacts,
  linkedContact, onParentChange,
}) {
  const { t } = useTranslation();
  const id = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const field = key => ({
    value: form[key],
    onChange: event => setForm({ ...form, [key]: event.target.value }),
  });
  const submit = async event => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await onSave();
    } catch (reason) {
      setError(getErrorMessage(t, reason));
    } finally {
      setSaving(false);
    }
  };

  const categoryOptions = () => <>
    <option value="">{t('common.none')}</option>
    {categories.map(cat => <option key={cat.id} value={cat.id}>
      {`${'— '.repeat(cat.depth)}${cat.name} (${t('pages.movements.' + cat.direction)})`}
    </option>)}
  </>;
  const actions = <>
    <StudioButton disabled={saving} onClick={onClose}>{t('buttons.cancel')}</StudioButton>
    <StudioButton variant="primary" icon="check" type="submit" form={id} loading={saving}>
      {t(saving ? 'common.loading' : 'buttons.save')}
    </StudioButton>
  </>;

  return <StudioModal isOpen className="registry-modal" onClose={onClose} dismissible={!saving}
    title={t('pages.registry.' + tab) + ' · ' + t(editingId ? 'buttons.edit' : 'buttons.new')}
    closeLabel={t('pages.movements.closeDialog')} actions={actions}>
    <ThemeSwitch compact />
    <form className="registry-form" id={id} onSubmit={submit}>
      {tab === 'properties' && (editingId
        ? <StudioField label={t('forms.propertyCode')} value={form.external_id} readOnly />
        : <p className="registry-wide studio-muted">{t('forms.propertyCodeAuto')}</p>)}
      {tab !== 'jobs' && <StudioField label={t('forms.name')} type="text"
        className={tab === 'properties' && editingId ? '' : 'registry-wide'}
        required disabled={Boolean(linkedContact)} {...field('name')} />}
      {tab === 'accounts' && <>
        <StudioField as="select" label={t('forms.type')} {...field('type')}>
          {['cash', 'bank', 'card'].map(type => <option key={type} value={type}>{t('labels.' + type)}</option>)}
        </StudioField>
        <StudioField label={t('forms.openingBalance')} type="number" step="0.01" {...field('opening_balance')} />
      </>}
      {tab === 'categories' && <>
        <StudioField as="select" label={t('forms.direction')} value={form.direction}
          onChange={event => setForm({ ...form, direction: event.target.value, parent_id: '' })}>
          <option value="income">{t('pages.movements.income')}</option>
          <option value="expense">{t('pages.movements.expense')}</option>
        </StudioField>
        <StudioField as="select" label={t('forms.parentCategory')} value={form.parent_id}
          onChange={event => onParentChange(event.target.value)}>{categoryOptions()}</StudioField>
        <StudioField label={t('forms.color')} type="color" {...field('color')} />
      </>}
      {tab === 'contacts' && <>
        <StudioField label={t('forms.email')} type="email" disabled={Boolean(linkedContact)} {...field('email')} />
        <StudioField label={t('forms.phone')} type="tel" disabled={Boolean(linkedContact)} {...field('phone')} />
        <StudioField as="select" label={t('forms.defaultCategory')} {...field('default_category_id')}>
          {categoryOptions()}
        </StudioField>
      </>}
      {tab === 'jobs' && <>
        <StudioField label={t('forms.jobTitle')} className="registry-wide" required {...field('title')} />
        <StudioField label={t('forms.jobCode')} {...field('code')} />
        <StudioField as="select" label={t('forms.jobStatus')} value={form.is_closed ? 'closed' : 'open'}
          onChange={event => setForm({ ...form, is_closed: event.target.value === 'closed' })}>
          <option value="open">{t('labels.jobOpen')}</option>
          <option value="closed">{t('labels.jobClosed')}</option>
        </StudioField>
        <StudioField label={t('forms.jobExpectedRevenue')} type="number" step="0.01" min="0"
          placeholder="0,00" {...field('expectedRevenue')} />
        <StudioField label={t('forms.jobExpectedCost')} type="number" step="0.01" min="0"
          placeholder="0,00" {...field('expectedCost')} />
        <StudioField label={t('forms.jobStartDate')} type="date" {...field('start_date')} />
        <StudioField label={t('forms.jobEndDate')} type="date" {...field('end_date')} />
      </>}
      {tab === 'properties' &&
        <StudioField label={t('forms.address')} className="registry-wide" {...field('address')} />}
      {(tab === 'jobs' || tab === 'properties') &&
        <StudioField as="select" label={t('forms.referenceContact')} className={tab === 'jobs' ? 'registry-wide' : ''}
          {...field('contact_id')}>
          <option value="">{t('common.none')}</option>
          {contacts.map(contact => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
        </StudioField>}
      {tab !== 'jobs' &&
        <StudioField as="select" label={t('pages.registry.status')} disabled={Boolean(linkedContact)}
          value={form.is_active ? 'active' : 'inactive'}
          onChange={event => setForm({ ...form, is_active: event.target.value === 'active' })}>
          <option value="active">{t('labels.active')}</option>
          <option value="inactive">{t('labels.inactive')}</option>
        </StudioField>}
      {(tab === 'properties' || tab === 'jobs') &&
        <StudioField label={t('forms.notes')} as="textarea" className="registry-wide" {...field('notes')} />}
      {error && <div role="alert" className="registry-wide studio-error">{error}</div>}
    </form>
  </StudioModal>;
}
