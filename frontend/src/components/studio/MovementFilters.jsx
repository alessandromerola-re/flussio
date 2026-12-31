import { useTranslation } from 'react-i18next';
import AppIcon from '../AppIcon.jsx';
import StudioButton from './StudioButton.jsx';
import StudioField from './StudioField.jsx';

export default function MovementFilters({
  filters, draftFilters, setDraftFilters, filtersOpen, setFiltersOpen, searchInput, setSearchInput,
  onQuickFilter, applyFilters, resetFilters, hasActiveFilters, activeFilterChips, clearFilterChip,
  accounts, categories, jobs, properties, modules, filterContactSearch, handleFilterContactSearch,
  showFilterContactResults, setShowFilterContactResults, filterContactResults, filterContactActiveIndex,
  setFilterContactActiveIndex, handleAutocompleteKeyDown, handleSelectFilterContact, exportButton,
}) {
  const { t } = useTranslation();
  const field = key => ({
    value: draftFilters[key],
    onChange: event => {
      const value = event.target.value;
      setDraftFilters(prev => ({ ...prev, [key]: value }));
    },
  });
  const quickField = key => filtersOpen ? field(key) : {
    value: filters[key], onChange: event => onQuickFilter(key, event.target.value),
  };
  const lookup = (key, label, options) => (
    <StudioField as="select" label={t('pages.movements.' + label)} {...field(key)}>
      <option value="">{t('common.all')}</option>
      {options.map(option => <option key={option.id} value={option.id}>{option.name || option.title}</option>)}
    </StudioField>
  );
  const closeContact = () => setShowFilterContactResults(false);
  return <div className="ledger-filters">
    <div className="ledger-toolbar">
      <label className="ledger-search">
        <AppIcon name="magnifying-glass" size={22} />
        <span className="sr-only">{t('pages.movements.search')}</span>
        <input type="search" value={searchInput} onChange={event => setSearchInput(event.target.value)}
          placeholder={t('pages.movements.searchPlaceholder')} />
      </label>
      <select className="ledger-quick" aria-label={t('pages.movements.type')} {...quickField('type')}>
        <option value="">{t('pages.movements.allTypes')}</option>
        {['income', 'expense', 'transfer'].map(key => (
          <option key={key} value={key}>{t('pages.movements.' + key)}</option>
        ))}
      </select>
      <select className="ledger-quick" aria-label={t('pages.movements.account')} {...quickField('account_id')}>
        <option value="">{t('pages.movements.allAccounts')}</option>
        {accounts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <StudioButton className="ledger-toggle" icon="funnel" aria-expanded={filtersOpen}
        aria-controls="movement-filters" onClick={() => setFiltersOpen(!filtersOpen)}>
        {t('pages.movements.filters')}{activeFilterChips.length > 0 && ' (' + activeFilterChips.length + ')'}
      </StudioButton>
    </div>

    {filtersOpen && (
      <div id="movement-filters" className="ledger-advanced">
        <div className="ledger-fields">
          <StudioField type="date" label={t('pages.movements.dateFrom')} {...field('date_from')} />
          <StudioField type="date" label={t('pages.movements.dateTo')} {...field('date_to')} />
          {lookup('category_id', 'category', categories)}
          <div className="ledger-contact" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) closeContact();
          }}>
            <StudioField label={t('pages.movements.contact')} type="text" value={filterContactSearch}
              hint={filterContactSearch && !draftFilters.contact_id ? t('pages.movements.chooseContact') : undefined}
              onChange={event => handleFilterContactSearch(event.target.value)}
              onFocus={() => filterContactSearch && setShowFilterContactResults(true)}
              onKeyDown={event => handleAutocompleteKeyDown(event, filterContactResults, filterContactActiveIndex,
                setFilterContactActiveIndex, handleSelectFilterContact, closeContact)}
              role="combobox" aria-autocomplete="list" autoComplete="off"
              aria-expanded={showFilterContactResults && filterContactResults.length > 0}
              aria-controls="movement-filter-contact-results"
              aria-activedescendant={showFilterContactResults && filterContactActiveIndex >= 0
                ? 'movement-filter-contact-' + filterContactResults[filterContactActiveIndex]?.id : undefined}
              placeholder={t('placeholders.searchContacts')} />
            {showFilterContactResults && filterContactResults.length > 0 && (
              <div id="movement-filter-contact-results" className="ledger-contact-options" role="listbox">
                {filterContactResults.map(contact => (
                  <button id={'movement-filter-contact-' + contact.id} key={contact.id} type="button" role="option"
                    aria-selected={String(draftFilters.contact_id) === String(contact.id)
                      || filterContactResults[filterContactActiveIndex]?.id === contact.id}
                    onMouseDown={event => event.preventDefault()} onClick={() => handleSelectFilterContact(contact)}
                  >{contact.name}</button>
                ))}
              </div>
            )}
          </div>
          {modules.can('property_links') && lookup('property_id', 'property', properties)}
          {modules.can('job_links') && lookup('job_id', 'job', jobs)}
          <StudioField as="select" label={t('pages.movements.recurrence')} {...field('is_recurring')}>
            <option value="">{t('common.all')}</option>
            <option value="1">{t('common.yes')}</option>
            <option value="0">{t('common.no')}</option>
          </StudioField>
          <StudioField as="select" label={t('pages.movements.attachments')} {...field('has_attachments')}>
            <option value="">{t('common.all')}</option>
            <option value="1">{t('pages.movements.withAttachments')}</option>
            <option value="0">{t('pages.movements.withoutAttachments')}</option>
          </StudioField>
          <StudioField type="text" label={t('pages.movements.searchText')} {...field('q')} />
          <StudioField as="select" label={t('pages.movements.sort')} {...field('sort_by')}>
            {['date', 'amount', 'description', 'type'].map(key =>
              <option key={key} value={key}>{t('pages.movements.sort.' + key)}</option>)}
          </StudioField>
          <StudioField as="select" label={t('pages.movements.direction')} {...field('sort_dir')}>
            <option value="desc">{t('pages.movements.descending')}</option>
            <option value="asc">{t('pages.movements.ascending')}</option>
          </StudioField>
        </div>
        <div className="ledger-actions">
          <StudioButton variant="primary" icon="check" disabled={Boolean(filterContactSearch && !draftFilters.contact_id)}
            onClick={applyFilters}>{t('buttons.apply')}</StudioButton>
          <StudioButton variant="quiet" icon="arrow-counter-clockwise" onClick={resetFilters}>{t('buttons.reset')}</StudioButton>
          {exportButton}
        </div>
      </div>
    )}
    {hasActiveFilters && <div className="ledger-chips" role="group" aria-label={t('pages.movements.activeFilters')}>
      {activeFilterChips.map(chip => (
        <button key={chip.key} type="button" className="ledger-chip" onClick={() => clearFilterChip(chip.key)}
          title={t('pages.movements.removeFilter')}>
          {chip.label}<AppIcon name="close" size={16} />
        </button>
      ))}
      {!filtersOpen && <StudioButton icon="arrow-counter-clockwise" variant="quiet" onClick={resetFilters}>
        {t('buttons.reset')}
      </StudioButton>}
    </div>}
  </div>;
}
