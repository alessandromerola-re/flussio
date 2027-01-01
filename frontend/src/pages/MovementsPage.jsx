import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api.js';
import { canPermission } from '../utils/permissions.js';
import { getErrorMessage } from '../utils/errorMessages.js';
import { formatDateInTimeZone } from '../utils/date.js';
import { previousPageAfterDelete } from '../utils/pagination.js';
import { saveMovementWithAttachment } from '../utils/saveMovement.js';
import AppIcon from '../components/AppIcon.jsx';
import StudioButton from '../components/studio/StudioButton.jsx';
import MovementOverview from '../components/studio/MovementOverview.jsx';
import MovementFilters from '../components/studio/MovementFilters.jsx';
import MovementList from '../components/studio/MovementList.jsx';
import MovementEditor from '../components/studio/MovementEditor.jsx';
import MovementDetail from '../components/studio/MovementDetail.jsx';
import '../styles/studio-components.css';
import '../styles/studio-ledger.css';

const emptyForm = {
  date: formatDateInTimeZone(new Date()),
  type: 'expense',
  amount_total: '',
  description: '',
  account_in: '',
  account_out: '',
  category_id: '',
  contact_id: '',
  property_id: '',
  job_id: '',
};

const maxAttachmentMb = 20;

const defaultFilters = {
  cashflow_only: '',
  description_q: '',
  include_category_children: '',
  missing_account: '',
  missing_category: '',
  missing_contact: '',
  missing_job: '',
  missing_property: '',
  recurring_template_id: '',
  transaction_id: '',
  date_from: '',
  date_to: '',
  type: '',
  account_id: '',
  category_id: '',
  contact_id: '',
  property_id: '',
  job_id: '',
  q: '',
  is_recurring: '',
  has_attachments: '',
  sort_by: 'date',
  sort_dir: 'desc',
  limit: 30,
  offset: 0,
};

const MovementsPage = () => {
  const { t } = useTranslation();
  const modules = useCompanyCapabilities();
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const filtersAllowed = value => (!(value.job_id || String(value.missing_job) === '1') || modules.can('job_links')) && (!(value.property_id || String(value.missing_property) === '1') || modules.can('property_links'));
  const canDeleteMovement = value => (!value?.job_id || modules.can('job_links', 'delete')) && (!value?.property_id || modules.can('property_links', 'delete'));
  const [searchParams, setSearchParams] = useSearchParams();
  const localQuery = useRef(null);
  const newPropertyId = searchParams.get('new') === '1' && canPermission('write') && modules.can('property_links', 'write') ? searchParams.get('property_id') || '' : '';
  const newJobId = searchParams.get('new') === '1' && canPermission('write') && modules.can('job_links', 'write') ? searchParams.get('job_id') || '' : '';
  const [form, setForm] = useState(() => ({ ...emptyForm, date: formatDateInTimeZone(new Date()), property_id: newPropertyId, job_id: newJobId }));
  const [accounts, setAccounts] = useState([]);
  const [accountsUnavailable, setAccountsUnavailable] = useState(false);
  const listRef = useRef(null);
  const movementTrigger = useRef(null);
  const [categories, setCategories] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [properties, setProperties] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [movements, setMovements] = useState([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [movementsLoading, setMovementsLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [attachments, setAttachments] = useState([]);
  const [error, setError] = useState('');
  const [submitMessage, setSubmitMessage] = useState('');
  const [pageMessage, setPageMessage] = useState('');
  const [movementLoadError, setMovementLoadError] = useState('');
  const [lookupLoadError, setLookupLoadError] = useState('');
  const [contactSearch, setContactSearch] = useState('');
  const [contactResults, setContactResults] = useState([]);
  const [showContactResults, setShowContactResults] = useState(false);
  const [contactActiveIndex, setContactActiveIndex] = useState(-1);
  const [attachmentFile, setAttachmentFile] = useState(null);
  const [newAttachmentFile, setNewAttachmentFile] = useState(null);
  const [editingMovementId, setEditingMovementId] = useState(null);
  const [editingAllocations, setEditingAllocations] = useState(null);
  const preserveAllocations = Boolean(editingMovementId && editingAllocations);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [previewAttachment, setPreviewAttachment] = useState(null);
  const [importFile, setImportFile] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [editingSource, setEditingSource] = useState(null);
  const [importMessage, setImportMessage] = useState('');
  const [importError, setImportError] = useState('');
  const [importLoading, setImportLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState('');
  const [filters, setFilters] = useState(defaultFilters);
  const [draftFilters, setDraftFilters] = useState(defaultFilters);
  const [filterContactSearch, setFilterContactSearch] = useState('');
  const [filterContactResults, setFilterContactResults] = useState([]);
  const [showFilterContactResults, setShowFilterContactResults] = useState(false);
  const [filterContactActiveIndex, setFilterContactActiveIndex] = useState(-1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [movementModalOpen, setMovementModalOpen] = useState(Boolean(newPropertyId || newJobId));
  const [submitLoading, setSubmitLoading] = useState(false);
  const [createdMovementId, setCreatedMovementId] = useState(null);
  const [searchInput, setSearchInput] = useState('');
  const movementRequestId = useRef(0);
  const filtersRef = useRef(defaultFilters);

  const loadLookupData = async () => {
    setLookupLoadError('');
    const results = await Promise.allSettled([
      api.getAccounts(),
      api.getCategories(),
      api.getContacts(),
      modules.can('properties') ? api.getProperties() : Promise.resolve([]),
      modules.can('jobs') ? api.getJobs({ active: 0, include_closed: 1 }) : Promise.resolve([]),
    ]);

    const [accountsResult, categoriesResult, contactsResult, propertiesResult, jobsResult] = results;

    setAccountsUnavailable(accountsResult.status !== 'fulfilled');
    if (accountsResult.status === 'fulfilled') setAccounts(accountsResult.value);
    if (categoriesResult.status === 'fulfilled') setCategories(categoriesResult.value);
    if (contactsResult.status === 'fulfilled') setContacts(contactsResult.value);
    if (propertiesResult.status === 'fulfilled') setProperties(propertiesResult.value);
    if (jobsResult.status === 'fulfilled') setJobs(jobsResult.value);

    if (results.some((result) => result.status === 'rejected')) {
      setLookupLoadError(t('pages.movements.lookupError'));
    }
  };

  const loadMovements = async (activeFilters = defaultFilters) => {
    const requestId = ++movementRequestId.current;
    if (!filtersAllowed(activeFilters)) {
      setMovements([]);
      setTotalCount(0);
      setHasNextPage(false);
      setMovementLoadError(t('errors.MODULE_DISABLED'));
      setMovementsLoading(false);
      return { rows: [], hasNext: false };
    }
    setMovementLoadError('');
    setMovementsLoading(true);
    try {
      const pageSize = Number(activeFilters.limit || 30);
      const response = await api.getTransactions({ ...activeFilters, limit: pageSize });
      const rows = response?.data ?? response;
      const page = { rows, hasNext: response?.headers?.get('X-Has-More') === 'true' };
      if (requestId !== movementRequestId.current) return page;
      setMovements(rows);
      setHasNextPage(page.hasNext);
      setTotalCount(Number(response?.headers?.get('X-Total-Count') || rows.length));
      return page;
    } catch (loadMovementsError) {
      if (requestId !== movementRequestId.current) return null;
      setMovements([]);
      setHasNextPage(false);
      setTotalCount(0);
      setMovementLoadError(t('pages.movements.listError'));
    } finally {
      if (requestId === movementRequestId.current) setMovementsLoading(false);
    }
  };

  useEffect(() => { loadLookupData(); }, []);

  useEffect(() => {
    // Our own URL cleanup already loaded the selected rows.
    const local = localQuery.current === searchParams.toString();
    localQuery.current = null;
    if (local) return;
    const nextFilters = {
      ...defaultFilters,
      ...Object.fromEntries(['cashflow_only','description_q','include_category_children','missing_account','missing_category','missing_contact','missing_job','missing_property'].map((key) => [key, searchParams.get(key) || ''])),
      recurring_template_id: searchParams.get('recurring_template_id') || '',
      transaction_id: searchParams.get('transaction_id') || '',
      date_from: searchParams.get('date_from') || '',
      date_to: searchParams.get('date_to') || '',
      type: searchParams.get('type') || '',
      account_id: searchParams.get('account_id') || '',
      category_id: searchParams.get('category_id') || '',
      contact_id: searchParams.get('contact_id') || '',
      property_id: searchParams.get('property_id') || '',
      job_id: searchParams.get('job_id') || '',
      q: searchParams.get('q') || '',
      is_recurring: searchParams.get('is_recurring') || '',
      has_attachments: searchParams.get('has_attachments') || '',
      sort_by: searchParams.get('sort_by') || defaultFilters.sort_by,
      sort_dir: searchParams.get('sort_dir') || defaultFilters.sort_dir,
      limit: Number(searchParams.get('limit') || defaultFilters.limit),
      offset: Number(searchParams.get('offset') || defaultFilters.offset),
    };

    setFilters(nextFilters);
    setDraftFilters(nextFilters);
    setSearchInput(nextFilters.q);
    setFilterContactSearch('');
    setFilterContactResults([]);
    setShowFilterContactResults(false);
    loadMovements(nextFilters);
  }, [searchParams.toString()]);

  // Keep unrelated parameters and avoid putting new free-text searches into the URL.
  const replaceLinkedFilters = (next) => {
    const params = new URLSearchParams(searchParams);
    for (const [key, fallback] of Object.entries(defaultFilters)) {
      if (!params.has(key)) continue;
      if (next[key] === fallback || (key === 'q' && next.q !== params.get(key))) params.delete(key);
      else params.set(key, String(next[key]));
    }
    params.delete('new');
    if (params.toString() === searchParams.toString()) return;
    localQuery.current = params.toString();
    setSearchParams(params, { replace: true });
  };

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const currentFilters = filtersRef.current;
      if (searchInput.trim() === currentFilters.q) return;
      const nextFilters = { ...currentFilters, q: searchInput.trim(), offset: 0 };
      replaceLinkedFilters(nextFilters);
      setFilters(nextFilters);
      setDraftFilters((previous) => ({ ...previous, q: nextFilters.q, offset: 0 }));
      loadMovements(nextFilters);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const normalizeDirection = (value) => {
    const normalized = String(value || '').trim().toLowerCase();
    if (['income', 'in', 'entrata'].includes(normalized)) {
      return 'income';
    }
    if (['expense', 'out', 'uscita'].includes(normalized)) {
      return 'expense';
    }
    return normalized;
  };

  const [attachmentsLoading, setAttachmentsLoading] = useState(false);
  const [attachmentsError, setAttachmentsError] = useState('');
  const attachmentRequest = useRef(0);
  const attachmentMutation = useRef(0);

  const closeDetail = () => {
    attachmentRequest.current++;
    attachmentMutation.current++;
    setSelected(null);
    setPreviewAttachment(null);
    setAttachmentFile(null);
    setUploadError('');
    setUploadMessage('');
    setUploadLoading(false);
  };

  // Responses from a closed drawer must never populate the next movement.
  const loadAttachments = async id => {
    const current = ++attachmentRequest.current;
    setAttachmentsError('');
    setAttachmentsLoading(true);
    try {
      const files = await api.getAttachments(id);
      if (current !== attachmentRequest.current) return;
      setAttachments(files);
      updateAttachmentCount(id, files.length);
    } catch {
      if (current === attachmentRequest.current) setAttachmentsError(t('pages.movements.attachmentsLoadError'));
    } finally {
      if (current === attachmentRequest.current) setAttachmentsLoading(false);
    }
  };

  useEffect(() => {
    setAttachments([]);
    if (selected) loadAttachments(selected.id);
    return () => { attachmentRequest.current++; };
  }, [selected]);

  const movementCategories = useMemo(() => {
    if (form.type === 'transfer') {
      return [];
    }

    if (form.type === 'income' || form.type === 'expense') {
      return categories.filter((cat) => normalizeDirection(cat.direction) === form.type);
    }

    return categories.filter((cat) => ['income', 'expense'].includes(normalizeDirection(cat.direction)));
  }, [categories, form.type]);

  const movementCategoryOptions = useMemo(() => {
    const byParentId = new Map();

    for (const category of movementCategories) {
      const parentId = category.parent_id == null ? null : category.parent_id;
      if (!byParentId.has(parentId)) {
        byParentId.set(parentId, []);
      }
      byParentId.get(parentId).push(category);
    }

    const options = [];
    const visited = new Set();

    const appendBranch = (category, depth) => {
      if (visited.has(category.id)) {
        return;
      }

      visited.add(category.id);
      const direction = normalizeDirection(category.direction);
      const directionLabel = direction === 'income' || direction === 'expense'
        ? ` (${t(`pages.movements.${direction}`)})`
        : '';

      options.push({
        id: category.id,
        label: `${'— '.repeat(depth)}${category.name}${directionLabel}`,
      });

      const children = byParentId.get(category.id) || [];
      for (const child of children) {
        appendBranch(child, depth + 1);
      }
    };

    const roots = byParentId.get(null) || [];
    for (const root of roots) {
      appendBranch(root, 0);
    }

    for (const category of movementCategories) {
      if (!visited.has(category.id)) {
        appendBranch(category, 0);
      }
    }

    return options;
  }, [movementCategories, t]);

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleCategoryChange = (value) => {
    if (!value) {
      handleChange('category_id', '');
      return;
    }

    const selectedCategory = categories.find((cat) => String(cat.id) === String(value));
    const selectedDirection = normalizeDirection(selectedCategory?.direction);

    setForm((prev) => ({
      ...prev,
      category_id: value,
      type: selectedDirection === 'income' || selectedDirection === 'expense' ? selectedDirection : prev.type,
    }));
  };

  const handleTypeChange = (value) => {
    setForm((prev) => {
      const next = { ...prev, type: value };
      if (value === 'transfer') {
        next.category_id = '';
        return next;
      }

      if (value === 'income' || value === 'expense') {
        const selectedCategory = categories.find((cat) => String(cat.id) === String(prev.category_id));
        if (selectedCategory && normalizeDirection(selectedCategory.direction) !== value) {
          next.category_id = '';
        }
      }

      return next;
    });
  };

  const handleContactSearch = (value) => {
    setContactSearch(value);
    setContactResults([]);
    handleChange('contact_id', '');
    if (!value) {
      setContactResults([]);
      setShowContactResults(false);
      return;
    }
    setShowContactResults(true);
  };

  const handleFilterContactSearch = (value) => {
    setFilterContactSearch(value);
    setFilterContactResults([]);
    setFilterContactActiveIndex(-1);
    setDraftFilters((prev) => ({ ...prev, contact_id: '' }));
    if (!value) {
      setFilterContactResults([]);
      setShowFilterContactResults(false);
      return;
    }

    setShowFilterContactResults(true);
  };

  useEffect(() => {
    if (!contactSearch.trim()) return undefined;
    let active = true;
    const timer = window.setTimeout(async () => {
      const results = await api.getContacts(contactSearch.trim()).catch(() =>
        contacts.filter(item => item.name?.toLowerCase().includes(contactSearch.trim().toLowerCase())));
      if (active) {
        setContactResults(results);
        setContactActiveIndex(-1);
      }
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [contactSearch]);

  useEffect(() => {
    if (!filterContactSearch.trim()) return undefined;
    let active = true;
    const timer = window.setTimeout(async () => {
      const results = await api.getContacts(filterContactSearch.trim()).catch(() =>
        contacts.filter(item => item.name?.toLowerCase().includes(filterContactSearch.trim().toLowerCase())));
      if (active) {
        setFilterContactResults(results);
        setFilterContactActiveIndex(-1);
      }
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [filterContactSearch]);

  const handleSelectContact = (contact) => {
    handleChange('contact_id', contact.id);
    setContactSearch(contact.name);
    setShowContactResults(false);
    if (contact.default_category_id && form.type !== 'transfer') {
      const match = categories.find((cat) => cat.id === contact.default_category_id);
      if (match && normalizeDirection(match.direction) === form.type) {
        handleChange('category_id', contact.default_category_id);
      }
    }
  };

  const handleSelectFilterContact = (contact) => {
    setDraftFilters((prev) => ({ ...prev, contact_id: contact.id }));
    setFilterContactSearch(contact.name);
    setShowFilterContactResults(false);
  };

  const handleAutocompleteKeyDown = (event, results, activeIndex, setActiveIndex, selectResult, closeResults) => {
    if (!results.length) {
      if (event.key === 'Escape') closeResults();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((activeIndex + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(activeIndex <= 0 ? results.length - 1 : activeIndex - 1);
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      selectResult(results[activeIndex]);
    } else if (event.key === 'Escape') {
      closeResults();
    }
  };

  const validate = () => {
    // Historical rows can contain a label without a link. An unchanged label
    // must not prevent editing other fields or imply a new contact assignment.
    const historicalLabel = !editingSource?.contact_id && contactSearch === editingSource?.contact_name;
    if (contactSearch && !form.contact_id && !historicalLabel) return t('pages.movements.chooseContact');
    if (!form.amount_total || Number(form.amount_total) <= 0) {
      return t('errors.VALIDATION_MISSING_AMOUNT');
    }
    if (form.type === 'transfer') {
      if (!form.account_out || !form.account_in) {
        return t('errors.VALIDATION_ACCOUNT_REQUIRED');
      }
      if (form.account_out === form.account_in) {
        return t('errors.VALIDATION_TRANSFER_ACCOUNTS');
      }
    } else if (!form.account_in && !form.account_out) {
      return t('errors.VALIDATION_ACCOUNT_REQUIRED');
    }
    return '';
  };

  const hasActiveFilters = useMemo(
    () =>
      Object.entries(filters).some(([key, value]) => {
        if (key === 'limit') {
          return Number(value) !== 30;
        }
        if (key === 'offset') {
          return Number(value) !== 0;
        }
        if (key === 'sort_by') return value !== defaultFilters.sort_by;
        if (key === 'sort_dir') return value !== defaultFilters.sort_dir;
        return value !== '' && value != null;
      }),
    [filters]
  );

  const activeFilterChips = useMemo(() => {
    const labels = [];
    for (const key of ['cashflow_only','include_category_children','missing_account','missing_category','missing_contact','missing_job','missing_property']) {
      if (filters[key] === '1') labels.push({ key, label: t(`reportDetail.${key}`) });
    }
    if (filters.description_q) labels.push({ key: 'description_q', label: `${t('reportDetail.description_q')}: ${filters.description_q}` });
    if (filters.recurring_template_id) labels.push({ key: 'recurring_template_id', label: `${t('pages.recurring.title')} #${filters.recurring_template_id}` });
    if (filters.transaction_id) labels.push({ key: 'transaction_id', label: `${t('pages.movements.details')} #${filters.transaction_id}` });

    if (filters.date_from) labels.push({ key: 'date_from', label: `${t('pages.movements.dateFrom')}: ${filters.date_from}` });
    if (filters.date_to) labels.push({ key: 'date_to', label: `${t('pages.movements.dateTo')}: ${filters.date_to}` });
    if (filters.type) labels.push({ key: 'type', label: `${t('pages.movements.type')}: ${t(`pages.movements.${filters.type}`)}` });

    const account = accounts.find((a) => String(a.id) === String(filters.account_id));
    if (filters.account_id) labels.push({ key: 'account_id', label: `${t('pages.movements.account')}: ${account?.name || '#' + filters.account_id}` });

    const category = categories.find((c) => String(c.id) === String(filters.category_id));
    if (filters.category_id) labels.push({ key: 'category_id', label: `${t('pages.movements.category')}: ${category?.name || '#' + filters.category_id}` });

    const contact = contacts.find((c) => String(c.id) === String(filters.contact_id));
    if (filters.contact_id) labels.push({ key: 'contact_id', label: `${t('pages.movements.contact')}: ${contact?.name || '#' + filters.contact_id}` });

    const property = properties.find((p) => String(p.id) === String(filters.property_id));
    if (filters.property_id) labels.push({ key: 'property_id', label: `${t('pages.movements.property')}: ${property?.name || '#' + filters.property_id}` });

    const job = jobs.find((j) => String(j.id) === String(filters.job_id));
    if (filters.job_id) labels.push({ key: 'job_id', label: `${t('pages.movements.job')}: ${job?.name || job?.title || '#' + filters.job_id}` });

    if (filters.q) labels.push({ key: 'q', label: `${t('pages.movements.searchText')}: ${filters.q}` });
    if (filters.is_recurring !== '') labels.push({ key: 'is_recurring', label: t('pages.movements.recurrence') + ': ' + t(filters.is_recurring === '1' ? 'common.yes' : 'common.no') });
    if (filters.has_attachments !== '') labels.push({ key: 'has_attachments', label: t(filters.has_attachments === '1' ? 'pages.movements.withAttachments' : 'pages.movements.withoutAttachments') });
    if (filters.sort_by !== defaultFilters.sort_by || filters.sort_dir !== defaultFilters.sort_dir) {
      labels.push({ key: 'sort', label: `${t('pages.movements.sort')}: ${t(`pages.movements.sort.${filters.sort_by}`)} (${filters.sort_dir === 'asc' ? '↑' : '↓'})` });
    }

    return labels;
  }, [filters, accounts, categories, contacts, properties, jobs, t]);

  const clearFilterChip = async (key) => {
    const nextFilters = key === 'sort'
      ? { ...filters, sort_by: defaultFilters.sort_by, sort_dir: defaultFilters.sort_dir, offset: 0 }
      : { ...filters, [key]: defaultFilters[key], offset: 0 };
    replaceLinkedFilters(nextFilters);
    setFilters(nextFilters);
    setDraftFilters(nextFilters);
    if (key === 'q') setSearchInput('');

    if (key === 'contact_id') {
      setFilterContactSearch('');
      setFilterContactResults([]);
      setShowFilterContactResults(false);
    }

    await loadMovements(nextFilters);
  };

  const onQuickFilter = (key, value) => {
    const next = { ...filters, [key]: value, q: searchInput.trim(), offset: 0 };
    replaceLinkedFilters(next);
    setFilters(next);
    setDraftFilters(next);
    loadMovements(next);
  };

  const onPage = offset => {
    const next = { ...filters, offset };
    setFilters(next);
    setDraftFilters(previous => ({ ...previous, offset }));
    replaceLinkedFilters(next);
    loadMovements(next);
    listRef.current?.focus({ preventScroll: true });
    listRef.current?.scrollIntoView?.({ block: 'start' });
  };

  const toggleFilters = open => {
    setDraftFilters(filters);
    setFilterContactSearch(contacts.find(contact => String(contact.id) === String(filters.contact_id))?.name || '');
    setShowFilterContactResults(false);
    setFiltersOpen(open);
  };

  const applyFilters = async () => {
    const nextFilters = {
      ...draftFilters,
      q: draftFilters.q !== filters.q ? draftFilters.q.trim() : searchInput.trim(),
      offset: 0,
    };
    replaceLinkedFilters(nextFilters);
    setFilters(nextFilters);
    setSearchInput(nextFilters.q);
    setFiltersOpen(false);
    await loadMovements(nextFilters);
  };

  const resetFilters = async () => {
    replaceLinkedFilters(defaultFilters);
    setDraftFilters(defaultFilters);
    setFilters(defaultFilters);
    setSearchInput('');
    setFilterContactSearch('');
    setFilterContactResults([]);
    setShowFilterContactResults(false);
    await loadMovements(defaultFilters);
  };

  const closeMovementModal = () => {
    if (submitLoading || createdMovementId) return;
    setMovementModalOpen(false);
    setEditingSource(null);
    setEditingMovementId(null);
    setForm(emptyForm);
    setContactSearch('');
    setNewAttachmentFile(null);
    setError('');
    setSubmitMessage('');
    setCreatedMovementId(null);
  };

  const finishWithoutAttachment = async () => {
    if (!createdMovementId || submitLoading) return;
    setSubmitLoading(true);
    try {
      await loadMovements(filters);
      await loadLookupData();
      setMovementModalOpen(false);
      setEditingMovementId(null);
      setForm(emptyForm);
      setContactSearch('');
      setNewAttachmentFile(null);
      setError('');
      setSubmitMessage('');
      setCreatedMovementId(null);
      setPageMessage(t('pages.movements.savedWithoutFile'));
    } finally {
      setSubmitLoading(false);
    }
  };

  const openDetail = (row, trigger) => {
    movementTrigger.current = trigger;
    setSelected(row);
  };

  const openNewMovementModal = async (event) => {
    const trigger = event.currentTarget;
    await loadLookupData();
    movementTrigger.current = trigger;
    setEditingSource(null);
    setEditingMovementId(null);
    setForm({ ...emptyForm, date: formatDateInTimeZone(new Date()), property_id: modules.can('property_links', 'write') ? filters.property_id : '', job_id: modules.can('job_links', 'write') ? filters.job_id : '' });
    setContactSearch('');
    setNewAttachmentFile(null);
    setError('');
    setSubmitMessage('');
    setMovementModalOpen(true);
  };

  const exportDisabled = exportLoading || movementsLoading || !filtersAllowed(filters) || searchInput.trim() !== filters.q.trim();
  const handleExportCsv = async () => {
    if (exportDisabled) return;
    setExportError('');
    setExportLoading(true);
    try {
      const { limit, offset, ...selection } = filters;
      const { blob, headers } = await api.exportTransactions(selection);
      if (!mounted.current) return;
      const disposition = headers.get('content-disposition') || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const filename = match?.[1] || `flussio_movimenti_${new Date().toISOString().slice(0, 10)}.csv`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (failure) {
      if (mounted.current) setExportError(getErrorMessage(t, failure));
    } finally {
      if (mounted.current) setExportLoading(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitLoading) return;

    if (newAttachmentFile && newAttachmentFile.size > maxAttachmentMb * 1024 * 1024) {
      setError(t('errors.FILE_TOO_LARGE', { maxMb: maxAttachmentMb }));
      setSubmitMessage('');
      return;
    }

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      setSubmitMessage('');
      return;
    }

    setError('');
    setSubmitMessage('');

    setSubmitLoading(true);
    try {
      const accountsPayload = [];
      if (form.type === 'transfer') {
        accountsPayload.push({ account_id: Number(form.account_out), direction: 'out', amount: Number(form.amount_total) });
        accountsPayload.push({ account_id: Number(form.account_in), direction: 'in', amount: Number(form.amount_total) });
      } else {
        const direction = form.type === 'income' ? 'in' : 'out';
        const accountId = Number(form.account_in || form.account_out);
        accountsPayload.push({ account_id: accountId, direction, amount: Number(form.amount_total) });
      }

      const payload = {
        date: form.date,
        type: form.type,
        amount_total: Number(form.amount_total),
        description: form.description,
        category_id: form.category_id ? Number(form.category_id) : null,
        contact_id: form.contact_id ? Number(form.contact_id) : null,
        property_id: form.property_id ? Number(form.property_id) : null,
        job_id: form.job_id ? Number(form.job_id) : null,
        accounts: preserveAllocations ? editingAllocations.map(({ account_id, direction, amount }) => ({ account_id, direction, amount })) : accountsPayload,
      };

      if (!modules.can('property_links', 'write')) delete payload.property_id;
      if (!modules.can('job_links', 'write')) delete payload.job_id;
      const movementId = await saveMovementWithAttachment({
        existingId: createdMovementId,
        saveMovement: async () => editingMovementId
          ? api.updateTransaction(editingMovementId, payload)
          : api.createTransaction(payload),
        uploadAttachment: api.uploadAttachment,
        attachment: newAttachmentFile,
        onMovementSaved: id => { setCreatedMovementId(id); setRevision(value => value + 1); },
      });

      setForm(emptyForm);
      setNewAttachmentFile(null);
      setContactSearch('');
      setEditingMovementId(null);
      setCreatedMovementId(null);
      await loadMovements(filters);
      await loadLookupData();
      setSubmitMessage('');
      setPageMessage(t(newAttachmentFile ? 'pages.movements.savedWithFile' : 'pages.movements.createSuccess'));
      setMovementModalOpen(false);
    } catch (submitError) {
      setError(getErrorMessage(t, submitError));
      setSubmitMessage(submitError.movementId || createdMovementId
        ? t('pages.movements.retryUpload')
        : t('pages.movements.createError'));
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleStartEdit = () => {
    if (!selected) {
      return;
    }

    const selectedAccounts = selected.accounts || [];
    setEditingAllocations(selectedAccounts.length > (selected.type === 'transfer' ? 2 : 1) ? selectedAccounts : null);
    const outEntry = selectedAccounts.find((entry) => entry.direction === 'out');
    const inEntry = selectedAccounts.find((entry) => entry.direction === 'in');
    const singleEntry = selectedAccounts[0];

    setForm({
      date: selected.date ? String(selected.date).slice(0, 10) : emptyForm.date,
      type: selected.type || 'income',
      amount_total: String(Math.abs(Number(selected.amount_total) || 0)),
      description: selected.description || '',
      account_in:
        selected.type === 'transfer'
          ? String(inEntry?.account_id || '')
          : String(singleEntry?.account_id || inEntry?.account_id || outEntry?.account_id || ''),
      account_out: selected.type === 'transfer' ? String(outEntry?.account_id || '') : '',
      category_id: selected.category_id ? String(selected.category_id) : '',
      contact_id: selected.contact_id ? String(selected.contact_id) : '',
      property_id: selected.property_id ? String(selected.property_id) : '',
      job_id: selected.job_id ? String(selected.job_id) : '',
    });

    setContactSearch(selected.contact_name || '');
    setEditingMovementId(selected.id);
    setNewAttachmentFile(null);
    setMovementModalOpen(true);
    setEditingSource(selected);
    closeDetail();
    setError('');
    setSubmitMessage('');
  };


  const updateAttachmentCount = (movementId, count) => {
    setMovements(rows => rows.map(row => row.id === movementId
      ? { ...row, attachment_count: count, attachments_count: count } : row));
  };

  const changeAttachment = async (action, isUpload) => {
    if (!selected || uploadLoading) return;
    const current = ++attachmentMutation.current;
    setUploadLoading(true);
    setUploadMessage('');
    setUploadError('');
    try {
      await action();
      if (current !== attachmentMutation.current) return;
      if (isUpload) {
        setAttachmentFile(null);
        setUploadMessage(t('pages.movements.uploadSuccess'));
      }
      await loadAttachments(selected.id);
    } catch (failure) {
      if (current === attachmentMutation.current) setUploadError(getErrorMessage(t, failure));
    } finally {
      if (current === attachmentMutation.current) setUploadLoading(false);
    }
  };

  const handleUploadAttachment = () => {
    if (!attachmentFile) return;
    if (attachmentFile.size > maxAttachmentMb * 1024 * 1024) {
      setUploadError(t('errors.FILE_TOO_LARGE', { maxMb: maxAttachmentMb }));
      setUploadMessage('');
      return;
    }
    return changeAttachment(() => api.uploadAttachment(selected.id, attachmentFile), true);
  };

  const handleDeleteAttachment = id => {
    if (window.confirm(t('pages.movements.confirmDeleteFile'))) {
      return changeAttachment(() => api.deleteAttachment(id), false);
    }
  };

  const handleDownloadAttachment = async attachment => {
    const blob = await api.downloadAttachment(attachment.id);
    if (!mounted.current) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    try {
      link.href = url;
      link.download = attachment.original_name || attachment.file_name;
      document.body.appendChild(link);
      link.click();
    } finally {
      link.remove();
      URL.revokeObjectURL(url);
    }
  };

  const handleImportCsv = async () => {
    if (!importFile || importLoading) return;
    setImportLoading(true);
    setImportMessage('');
    setImportError('');
    try {
      const out = await api.importMovementsCsv(importFile);
      const errors = out.errors || [];
      setImportMessage(t('pages.movements.importDone', { imported: out.imported, skipped: out.skipped, errors: errors.length }));
      if (errors.length) {
        setImportError(errors.slice(0, 3).map(entry => t('pages.movements.importLine', entry)).join(' · '));
      }
      setImportOpen(false);
      setImportFile(null);
      setRevision(value => value + 1);
      await Promise.all([loadMovements(filtersRef.current), loadLookupData()]);
    } catch (failure) {
      setImportError(t('pages.movements.importFailed', { message: getErrorMessage(t, failure) }));
    } finally {
      setImportLoading(false);
    }
  };

  const handleDelete = async id => {
    if (!window.confirm(t('modals.confirmDelete'))) return;
    try {
      await api.deleteTransaction(id);
    } catch (failure) {
      setUploadError(getErrorMessage(t, failure));
      return;
    }
    closeDetail();
    const offset = previousPageAfterDelete({
      offset: filters.offset, pageSize: filters.limit, remainingRows: Math.max(0, movements.length - 1),
    });
    setRevision(value => value + 1);
    onPage(offset);
    loadLookupData();
  };

  const exportButton = canPermission('export') && (
    <StudioButton className="ledger-export" icon="download-simple" onClick={handleExportCsv}
      disabled={exportDisabled} loading={exportLoading}>
      {t(exportLoading ? 'common.loading' : 'buttons.exportCsv')}
    </StudioButton>
  );

  return (
    <div className="studio-ledger studio-surface" data-focus-scope="">
      <header className="ledger-heading">
        <div>
          <div className="ledger-kicker"><AppIcon name="movements" size={18} />{t('pages.movements.title')}</div>
          <h1>{t('pages.movements.headline')}</h1>
        </div>
        <div className="ledger-actions">
          {canPermission('import_movements') &&
            <StudioButton variant="quiet" icon="upload-simple" className="ledger-import-toggle"
              aria-expanded={importOpen} aria-controls="ledger-import" disabled={importLoading}
              onClick={() => { setImportOpen(!importOpen); setImportFile(null); setImportMessage(''); setImportError(''); }}>
              {t('pages.movements.importCsv')}
            </StudioButton>}
          {exportButton}
          {canPermission('write') &&
            <StudioButton className="ledger-create" data-focus-peer="new-movement" icon="plus" variant="primary" onClick={openNewMovementModal}>
              {t('pages.movements.new')}
            </StudioButton>}
        </div>
      </header>

      {importOpen && canPermission('import_movements') &&
        <section id="ledger-import" className="ledger-import">
          <label>{t('pages.movements.selectCsv')}
            <input type="file" accept=".csv,text/csv" disabled={importLoading} onChange={event => {
              setImportFile(event.target.files?.[0] || null);
              setImportError('');
            }} />
          </label>
          <StudioButton variant="primary" icon="upload-simple" onClick={handleImportCsv}
            loading={importLoading} disabled={!importFile}>
            {t(importLoading ? 'common.loading' : 'pages.movements.import')}
          </StudioButton>
        </section>}

      {lookupLoadError && <div className="ledger-notice is-error" role="alert">
        <AppIcon name="warning" />{lookupLoadError}
        <StudioButton onClick={loadLookupData}>{t('buttons.retry')}</StudioButton>
      </div>}
      {exportError && <div className="ledger-notice is-error" role="alert"><AppIcon name="warning" />{exportError}</div>}
      {importMessage && <div className="ledger-notice" role="status"><AppIcon name="file-xls" />{importMessage}</div>}
      {importError && <div className="ledger-notice is-error" role="alert"><AppIcon name="warning" />{importError}</div>}
      {pageMessage && <div className="ledger-notice" role="status"><AppIcon name="check-circle" />{pageMessage}</div>}

      <MovementOverview accounts={accountsUnavailable ? null : accounts} revision={revision} />

      <section className="ledger-results" ref={listRef} tabIndex={-1} aria-label={t('pages.movements.title')}>
        <MovementFilters {...{
          filters, draftFilters, setDraftFilters, filtersOpen, setFiltersOpen: toggleFilters, searchInput, setSearchInput,
          onQuickFilter, applyFilters, resetFilters, hasActiveFilters, activeFilterChips, clearFilterChip,
          accounts, categories, jobs, properties, modules, filterContactSearch, handleFilterContactSearch,
          showFilterContactResults, setShowFilterContactResults, filterContactResults, filterContactActiveIndex,
          setFilterContactActiveIndex, handleAutocompleteKeyDown, handleSelectFilterContact, exportButton,
        }} />
        {movementLoadError ? (
          <div className="ledger-notice is-error" role="alert">
            <AppIcon name="warning" /><span>{movementLoadError}</span>
            {filtersAllowed(filters) && <StudioButton onClick={() => loadMovements(filters)}>{t('buttons.retry')}</StudioButton>}
          </div>
        ) : <>
          <div className="ledger-count" role="status">
            {movementsLoading && <AppIcon name="spinner-gap" className="studio-spinner" />}
            <span>{movementsLoading ? t('common.loading') : t('pages.movements.results', { count: totalCount })}</span>
            {hasActiveFilters && <small>{t('pages.movements.summaryScope')}</small>}
          </div>
          {!movementsLoading && movements.length === 0 && (
            <div className="ledger-empty">
              <AppIcon name={hasActiveFilters ? 'magnifying-glass' : 'movements'} size={38} />
              <h2>{t('pages.movements.emptyTitle')}</h2>
              {(hasActiveFilters || canPermission('write')) &&
                <p>{t(hasActiveFilters ? 'pages.movements.emptyFiltered' : 'pages.movements.emptyDescription')}</p>}
              {!hasActiveFilters && canPermission('write') &&
                <StudioButton variant="primary" icon="plus" onClick={openNewMovementModal}>{t('pages.movements.new')}</StudioButton>}
            </div>
          )}
          <MovementList rows={movements} selectedId={selected?.id} onOpen={openDetail} total={totalCount}
            filters={filters} hasNext={hasNextPage} onPage={onPage} loading={movementsLoading} />
        </>}
      </section>

      <MovementEditor returnFocusRef={movementTrigger} {...{
        movementModalOpen, closeMovementModal, handleSubmit, submitLoading, createdMovementId,
        editingMovementId, preserveAllocations, editingAllocations, form, handleChange, handleTypeChange,
        accounts, contactSearch, handleContactSearch, setShowContactResults, handleAutocompleteKeyDown,
        contactResults, contactActiveIndex, setContactActiveIndex, handleSelectContact, showContactResults,
        handleCategoryChange, movementCategoryOptions, modules, properties, jobs, selected: editingSource, newAttachmentFile,
        setNewAttachmentFile, maxAttachmentMb, error, submitMessage, finishWithoutAttachment,
      }} />

      {selected && <MovementDetail key={selected.id} returnFocusRef={movementTrigger} selected={selected} attachments={attachments}
        attachmentsLoading={attachmentsLoading} attachmentsError={attachmentsError} onRetryAttachments={() => loadAttachments(selected.id)}
        attachmentFile={attachmentFile} setAttachmentFile={setAttachmentFile} maxAttachmentMb={maxAttachmentMb}
        uploadError={uploadError} uploadMessage={uploadMessage} uploadLoading={uploadLoading}
        previewAttachment={previewAttachment} fetchPreviewBlob={item => api.downloadAttachment(item.id)}
        onPreview={setPreviewAttachment} onClosePreview={() => setPreviewAttachment(null)}
        onDownload={handleDownloadAttachment} onUpload={handleUploadAttachment} onDeleteAttachment={handleDeleteAttachment}
        onEdit={handleStartEdit} onDelete={handleDelete} canDeleteMovement={canDeleteMovement} onClose={closeDetail} />}

      {canPermission('write') && <StudioButton className="ledger-fab" data-focus-peer="new-movement" variant="primary" icon="plus"
        onClick={openNewMovementModal} aria-label={t('pages.movements.new')} />}
    </div>
  );
};

export default MovementsPage;
