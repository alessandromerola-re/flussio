import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useCompanyCapabilities } from '../../modules/CompanyCapabilities.jsx';
import AppIcon from '../AppIcon.jsx';
import { ThemeSwitch } from './StudioAppearance.jsx';
import StudioButton from './StudioButton.jsx';
import StudioModal from './StudioModal.jsx';

function ModuleField({ capability, label, options, value, onChange }) {
  const { t } = useTranslation();
  const modules = useCompanyCapabilities();
  if (!modules.can(capability) && !value) return null;
  const historical = value && !options.some(item => String(item.id) === String(value));
  return <label>{label}
    <select value={value} onChange={onChange} disabled={!modules.can(capability, 'write')}>
      <option value="">{t('common.none')}</option>
      {historical && <option value={value}>{value}</option>}
      {options.map(item => <option key={item.id} value={item.id}>{item.title || item.name}</option>)}
    </select>
  </label>;
}

export default function RecurringEditor({
  editing, form, setForm, onSubmit, onClose, busy, error, accounts, categories, contacts, properties, jobs,
}) {
  const { t } = useTranslation();
  const id = useId();
  const field = name => ({
    value: form[name],
    onChange: event => {
      const value = event.target.value;
      setForm(previous => ({ ...previous, [name]: value }));
    },
  });
  const title = t(editing ? 'buttons.edit' : 'buttons.new');
  return <StudioModal isOpen title={title} className="recurring-dialog" closeLabel={t('pages.movements.closeDialog')} dismissible={!busy} onClose={onClose}
    actions={<>
      <StudioButton variant="quiet" disabled={busy} onClick={onClose}>{t('buttons.cancel')}</StudioButton>
      <StudioButton variant="primary" icon="floppy-disk" loading={busy} type="submit" form={id}>
        {t(busy ? 'common.loading' : 'buttons.save')}
      </StudioButton>
    </>}>
    <ThemeSwitch compact />
    <form id={id} onSubmit={onSubmit}>
      {error && <p className="studio-error" role="alert">{error}</p>}
      <fieldset disabled={busy}>
        <legend><AppIcon name="calendar" />{t('pages.recurring.schedule')}</legend>
        <label className="recurring-wide">{t('forms.name')}<input {...field('title')} required /></label>
        <label>{t('forms.frequency')}
          <select {...field('frequency')}>
            {['weekly', 'monthly', 'yearly'].map(frequency =>
              <option key={frequency} value={frequency}>{t('pages.recurring.' + frequency)}</option>)}
          </select>
        </label>
        <label>{t('forms.interval')}<input type="number" min="1" {...field('interval')} required /></label>
        {form.frequency === 'monthly' && <p className="muted recurring-wide">{t('pages.recurring.monthlyHint')}</p>}
        {form.frequency === 'weekly' && <label className="recurring-wide">{t('forms.weekday')}
          <select {...field('weekly_anchor_dow')}>
            {[1, 2, 3, 4, 5, 6, 7].map(day => <option key={day} value={day}>{t('pages.recurring.day' + day)}</option>)}
          </select>
        </label>}
        {form.frequency === 'yearly' && <>
          <label>{t('forms.month')}<input type="number" min="1" max="12" {...field('yearly_anchor_mm')} /></label>
          <label>{t('forms.day')}<input type="number" min="1" max="31" {...field('yearly_anchor_dd')} /></label>
        </>}
        <label>{t('pages.movements.dateFrom')}<input required type="date" {...field('start_date')} /></label>
        <label>{t('pages.movements.dateTo')}<input min={form.start_date || undefined} type="date" {...field('end_date')} /></label>
      </fieldset>
      <fieldset disabled={busy}>
        <legend><AppIcon name="movements" />{t('pages.recurring.details')}</legend>
        <label>{t('pages.movements.amount')}<input type="number" inputMode="decimal" step="0.01" min="0.01" {...field('amount')} required /></label>
        <label>{t('pages.movements.type')}
          <select {...field('movement_type')}>
            <option value="income">{t('pages.movements.income')}</option>
            <option value="expense">{t('pages.movements.expense')}</option>
          </select>
        </label>
        <label>{t('pages.movements.account')}
          <select {...field('account_id')} required>
            <option value="">{t('pages.recurring.selectAccount')}</option>
            {accounts.filter(item => item.is_active !== false || String(item.id) === String(form.account_id)).map(item =>
              <option key={item.id} value={item.id} disabled={item.is_active === false}>
                {item.name}{item.is_active === false ? ' (' + t('labels.inactive') + ')' : ''}
              </option>)}
          </select>
        </label>
        <label>{t('pages.movements.category')}
          <select {...field('category_id')}>
            <option value="">{t('common.none')}</option>
            {categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>{t('pages.movements.contact')}
          <select {...field('contact_id')}>
            <option value="">{t('common.none')}</option>
            {contacts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <ModuleField capability="property_links" label={t('pages.registry.properties')} options={properties} {...field('property_id')} />
        <ModuleField capability="job_links" label={t('pages.movements.job')} options={jobs} {...field('job_id')} />
        <label className="recurring-wide">{t('forms.notes')}<textarea rows={2} {...field('notes')} /></label>
      </fieldset>
    </form>
  </StudioModal>;
}
