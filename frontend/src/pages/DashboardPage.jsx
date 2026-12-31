import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import { useStudioChartColors } from '../components/studio/useStudioChartColors.js';
import { getErrorMessage } from '../utils/errorMessages.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { buildDashboardRange } from '../utils/dashboardRange.js';
import { useTranslation } from 'react-i18next';
import { Bar, Line, Pie } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  CategoryScale,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { api } from '../services/api.js';
import { formatCurrencyFromCents } from '../utils/currency.js';
import { formatDateIT } from '../utils/date.js';
import { financialDeltaClass, financialDeltaLabel } from '../utils/financialSemantics.js';

ChartJS.register(LineElement, BarElement, ArcElement, CategoryScale, LinearScale, PointElement, Tooltip, Legend);

const centsToEuro = (cents) => formatCurrencyFromCents(Number(cents || 0)) || formatCurrencyFromCents(0);
const absCents = (value) => Math.abs(Number(value || 0));

const computeDelta = (current, previousValue) => {
  const currentNumber = Number(current || 0);
  const previousNumber = Number(previousValue || 0);
  if (previousNumber === 0) return null;
  return ((currentNumber - previousNumber) / Math.abs(previousNumber)) * 100;
};

const formatDelta = (delta) => (delta == null ? '—' : `${delta > 0 ? '+' : ''}${delta.toFixed(1)}%`);
const deltaClassName = financialDeltaClass;
const deltaLabel = (delta, inverse = false) => financialDeltaLabel(delta, formatDelta(delta), inverse);

const dimensionOptions = ['category', 'contact', 'account', 'job'];

const DashboardPage = () => {
  const { t } = useTranslation();
  const modules = useCompanyCapabilities();
  const colors = useStudioChartColors();

  const [period, setPeriod] = useState('last6months');
  const [customRange, setCustomRange] = useState(() => buildDashboardRange('last6months'));
  const [draftRange, setDraftRange] = useState(() => buildDashboardRange('last6months'));
  const [refresh, setRefresh] = useState(0);
  const [incomeDimension, setIncomeDimension] = useState('category');
  const [expenseDimension, setExpenseDimension] = useState('category');

  const [summary, setSummary] = useState({
    income_sum_cents: 0,
    expense_sum_cents: 0,
    net_sum_cents: 0,
    by_bucket: [],
    previous: {
      income_sum_cents: 0,
      expense_sum_cents: 0,
      net_sum_cents: 0,
    },
  });

  const [incomePie, setIncomePie] = useState(null);
  const [expensePie, setExpensePie] = useState(null);
  const [topExpenses, setTopExpenses] = useState(null);
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth <= 768 : false);
  const [showAllTopExpenses, setShowAllTopExpenses] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [sectionErrors, setSectionErrors] = useState({});
  const requestIdRef = useRef(0);
  const sectionRequestIdsRef = useRef({ income: 0, expense: 0, top: 0 });
  const mountedRef = useRef(true);

  const activeRange = useMemo(() => period === 'custom' ? customRange : buildDashboardRange(period), [period, customRange, refresh]);
  const movementUrl = (type = '') => `/movements?${new URLSearchParams({ date_from: activeRange.from, date_to: activeRange.to, ...(type ? { type } : {}) })}`;
  const invalidCustomRange = !draftRange.from || !draftRange.to || draftRange.from > draftRange.to;


  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const sectionRequests = {
    income: () => api.getDashboardPie({ ...activeRange, kind: 'income', dimension: incomeDimension, topN: 12 }),
    expense: () => api.getDashboardPie({ ...activeRange, kind: 'expense', dimension: expenseDimension, topN: 12 }),
    top: () => api.getDashboardPie({ ...activeRange, kind: 'expense', dimension: 'category', topN: 10 }),
  };

  const sectionError = error => error?.code?.startsWith('MODULE_') ? getErrorMessage(t, error) : t('pages.dashboard.sectionError');
  const sectionSetters = { income: setIncomePie, expense: setExpensePie, top: setTopExpenses };

  const retrySection = async (key) => {
    const sectionRequestId = ++sectionRequestIdsRef.current[key];
    setSectionErrors((previous) => ({ ...previous, [key]: '' }));
    try {
      const value = await sectionRequests[key]();
      if (!mountedRef.current || sectionRequestId !== sectionRequestIdsRef.current[key]) return;
      sectionSetters[key](value);
    } catch (error) {
      if (!mountedRef.current || sectionRequestId !== sectionRequestIdsRef.current[key]) return;
      sectionSetters[key](null);
      setSectionErrors((previous) => ({ ...previous, [key]: sectionError(error) }));
    }
  };

  const loadDashboard = async () => {
    const requestId = ++requestIdRef.current;
    Object.keys(sectionRequestIdsRef.current).forEach((key) => {
      sectionRequestIdsRef.current[key] += 1;
    });
    setLoading(true);
    setLoadError('');
    setSectionErrors({});
    const results = await Promise.allSettled([
        api.getDashboardSummary({ ...activeRange, period }),
        sectionRequests.income(),
        sectionRequests.expense(),
        sectionRequests.top(),
      ]);
    if (!mountedRef.current || requestId !== requestIdRef.current) return;
    const [summaryResult, incomeResult, expenseResult, topResult] = results;
    if (summaryResult.status === 'rejected') {
      setSummary(null);
      setLoadError(t('pages.dashboard.loadError'));
    } else {
      setSummary(summaryResult.value);
    }
    const errors = {};
    const applySection = (result, key, setter) => {
      if (result.status === 'fulfilled') setter(result.value);
      else { setter(null); errors[key] = sectionError(result.reason); }
    };
    applySection(incomeResult, 'income', setIncomePie);
    applySection(expenseResult, 'expense', setExpensePie);
    applySection(topResult, 'top', setTopExpenses);
    setSectionErrors(errors);
    setShowAllTopExpenses(false);
    setLoading(false);
  };

  useEffect(() => {
    mountedRef.current = true;
    loadDashboard();

    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      Object.keys(sectionRequestIdsRef.current).forEach((key) => {
        sectionRequestIdsRef.current[key] += 1;
      });
    };
  }, [activeRange.from, activeRange.to, period, incomeDimension, expenseDimension, refresh]);

  const bucketSeries = summary?.by_bucket || [];

  const currencyTooltip = (context) => {
    const value = Number(context?.parsed?.y ?? context?.parsed ?? 0);
    return centsToEuro(Math.round(value * 100));
  };

  const commonLineOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            color: colors.label,
            maxTicksLimit: isMobile ? 5 : 8,
            font: { size: isMobile ? 10 : 12 },
          },
          grid: { color: colors.grid },
        },
        x: {
          ticks: { color: colors.label, maxTicksLimit: isMobile ? 6 : 12, font: { size: isMobile ? 10 : 12 } },
          grid: { display: false },
        },
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: colors.label, boxWidth: 12, usePointStyle: true, padding: isMobile ? 12 : 18 },
        },
        tooltip: {
          callbacks: {
            label: (context) => `${context.dataset.label}: ${currencyTooltip(context)}`,
          },
        },
      },
    }),
    [isMobile, colors]
  );


  const pieOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: colors.label, boxWidth: 12, usePointStyle: true, padding: 14 },
        },
        tooltip: {
          callbacks: {
            label: (context) => `${context.label}: ${currencyTooltip(context)}`,
          },
        },
      },
    }),
    [colors]
  );

  const hasBucketData = useMemo(() => {
    if (!bucketSeries.length) return false;
    return bucketSeries.some((row) => absCents(row.income_sum_cents) > 0 || absCents(row.expense_sum_cents) > 0 || absCents(row.net_sum_cents) > 0);
  }, [bucketSeries]);

  const shouldFallbackPieToList = (pieData) => {
    if (!pieData || !Array.isArray(pieData.slices) || pieData.slices.length <= 1) {
      return true;
    }

    const total = pieData.slices.reduce((sum, slice) => sum + absCents(slice.value_cents), 0) + absCents(pieData.others_cents);
    if (total <= 0) {
      return true;
    }

    const firstValue = absCents(pieData.slices[0]?.value_cents);
    return (firstValue / total) > 0.8;
  };

  const buildPieTopList = (pieData, maxItems = 5) => {
    if (!pieData || !Array.isArray(pieData.slices)) return [];
    const sorted = [...pieData.slices].sort((a, b) => absCents(b.value_cents) - absCents(a.value_cents));
    const total = sorted.reduce((sum, slice) => sum + absCents(slice.value_cents), 0) + absCents(pieData.others_cents);
    if (total <= 0) return [];

    return sorted.slice(0, maxItems).map((slice) => {
      const cents = absCents(slice.value_cents);
      return {
        label: slice.label,
        value: centsToEuro(cents),
        percent: `${((cents / total) * 100).toFixed(1)}%`,
      };
    });
  };

  const trendData = useMemo(
    () => ({
      labels: bucketSeries.map((row) => row.label),
      datasets: [
        {
          label: t('pages.dashboard.income'),
          data: bucketSeries.map((row) => Number(row.income_sum_cents || 0) / 100),
          borderColor: colors.income,
          backgroundColor: 'rgba(22,163,74,0.2)',
          fill: true,
          tension: 0.35,
        },
        {
          label: t('pages.dashboard.expense'),
          data: bucketSeries.map((row) => absCents(row.expense_sum_cents) / 100),
          borderColor: colors.expense,
          backgroundColor: 'rgba(220,38,38,0.2)',
          fill: true,
          tension: 0.35,
        },
      ],
    }),
    [bucketSeries, t, colors]
  );

  const netTrendData = useMemo(
    () => ({
      labels: bucketSeries.map((row) => row.label),
      datasets: [
        {
          label: t('pages.dashboard.netMonthlyTrend'),
          data: bucketSeries.map((row) => Number(row.net_sum_cents || 0) / 100),
          borderColor: colors.net,
          backgroundColor: 'rgba(29,78,216,0.2)',
          tension: 0.35,
        },
      ],
    }),
    [bucketSeries, t, colors]
  );

  const pieToChartData = (pieData) => {
    if (!pieData) return null;

    const labels = pieData.slices.map((slice) => slice.label);
    const values = pieData.slices.map((slice) => Number(slice.value_cents || 0) / 100);

    if (pieData.others_cents > 0) {
      labels.push(t('pages.dashboard.other'));
      values.push(Number(pieData.others_cents || 0) / 100);
    }

    return {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: colors.pie,
          borderColor: colors.surface,
        },
      ],
    };
  };

  const topExpensesBarData = useMemo(() => {
    if (!topExpenses) return { labels: [], datasets: [] };

    const sortedSlices = [...topExpenses.slices].sort((a, b) => Number(b.value_cents || 0) - Number(a.value_cents || 0));
    const visibleSlices = isMobile && !showAllTopExpenses ? sortedSlices.slice(0, 5) : sortedSlices;

    return {
      labels: visibleSlices.map((slice) => slice.label),
      datasets: [
        {
          label: t('pages.dashboard.topExpensesByCategory'),
          data: visibleSlices.map((slice) => Number(slice.value_cents || 0) / 100),
          backgroundColor: colors.bar,
        },
      ],
    };
  }, [isMobile, showAllTopExpenses, topExpenses, t, colors]);

  const previous = summary?.previous || {};

  const kpiDeltas = useMemo(() => {
    return {
      income: computeDelta(summary?.income_sum_cents, previous.income_sum_cents),
      expense: computeDelta(absCents(summary?.expense_sum_cents), absCents(previous.expense_sum_cents)),
      net: computeDelta(summary?.net_sum_cents, previous.net_sum_cents),
    };
  }, [
    summary?.income_sum_cents,
    summary?.expense_sum_cents,
    summary?.net_sum_cents,
    previous.income_sum_cents,
    previous.expense_sum_cents,
    previous.net_sum_cents,
  ]);

  const topExpensesOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: 'y',
      plugins: {
        legend: { labels: { color: colors.label } },
        tooltip: {
          callbacks: {
            label: (context) => `${context.label}: ${currencyTooltip(context)}`,
          },
        },
      },
      scales: {
        x: { beginAtZero: true, grid: { color: colors.grid }, ticks: { color: colors.label, maxTicksLimit: isMobile ? 5 : 8, font: { size: isMobile ? 10 : 12 } } },
        y: { ticks: { color: colors.label, autoSkip: false, font: { size: isMobile ? 10 : 12 } }, grid: { display: false } },
      },
    }),
    [isMobile, colors]
  );

  const renderDimensionTabs = (selected, onChange) => (
    <div className="dashboard-tabs" role="group">
      {dimensionOptions.map((dimension) => (
        <button
          key={dimension}
          disabled={dimension === 'job' && !modules.can('job_reports')}
          title={dimension === 'job' && !modules.can('job_reports') ? t('modules.ui.unavailable') : undefined}
          type="button"
          className={`dashboard-tab ${selected === dimension ? 'active' : ''}`.trim()}
          onClick={() => onChange(dimension)}
          aria-pressed={selected === dimension}
        >
          {t(`pages.dashboard.dim.${dimension}`)}
        </button>
      ))}
    </div>
  );

  return (
    <div className="page">
      <div className="page-header dashboard-page-header">
        <h1>{t('pages.dashboard.title')}</h1>
        <div className="dashboard-period">
          <label htmlFor="period" className="muted">
            {t('pages.dashboard.period')}
          </label>
          <select id="period" value={period} onChange={(event) => { if (event.target.value === 'custom') { setCustomRange(activeRange); setDraftRange(activeRange); } setPeriod(event.target.value); }}>
            <option value="last30days">{t('pages.dashboard.last30days')}</option>
            <option value="currentmonth">{t('pages.dashboard.currentMonth')}</option>
            <option value="last6months">{t('pages.dashboard.last6months')}</option>
            <option value="currentyear">{t('pages.dashboard.currentYear')}</option>
            <option value="custom">{t('pages.dashboard.custom')}</option>
          </select>
        </div>
      </div>

      {period === 'custom' && <form className="card property-period dashboard-custom-period" onSubmit={(event) => { event.preventDefault(); if (!invalidCustomRange) setCustomRange({ ...draftRange }); }}>
        <label>{t('pages.movements.dateFrom')}<input type="date" required value={draftRange.from} onChange={(event) => setDraftRange({ ...draftRange, from: event.target.value })} /></label>
        <label>{t('pages.movements.dateTo')}<input type="date" required min={draftRange.from || undefined} value={draftRange.to} onChange={(event) => setDraftRange({ ...draftRange, to: event.target.value })} /></label>
        <button disabled={invalidCustomRange} type="submit">{t('buttons.apply')}</button>
        {invalidCustomRange && <p role="alert">{t('pages.property.invalidPeriod')}</p>}
      </form>}
      <div className="dashboard-range-summary"><span>{t('pages.jobs.appliedPeriod')}: {formatDateIT(activeRange.from)} – {formatDateIT(activeRange.to)}</span><button type="button" className="secondary" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>{t('pages.dashboard.refresh')}</button></div>

      <div aria-live="polite">
        {loading && (
          <div className="dashboard-loading" role="status">
            <span className="sr-only">{t('pages.dashboard.loading')}</span>
            <div className="kpi-grid" aria-hidden="true">
              {[0, 1, 2].map((item) => <div className="card kpi dashboard-skeleton-card" key={item}><span /><strong /></div>)}
            </div>
            <div className="grid-two" aria-hidden="true">
              <div className="card dashboard-skeleton-chart" />
              <div className="card dashboard-skeleton-chart" />
            </div>
          </div>
        )}
        {loadError && <div className="error" role="alert">{loadError} <button type="button" onClick={loadDashboard}>{t('buttons.retry')}</button></div>}
      </div>

      {!loading && !loadError && summary && <>

      <p className="muted">{t('pages.dashboard.cashflowHint')}</p>
      {summary.previous?.from && summary.previous?.to && <p className="muted">{t('pages.dashboard.comparedWith')}: {formatDateIT(summary.previous.from)} – {formatDateIT(summary.previous.to)}</p>}
      <div className="kpi-grid">
        <div className="card kpi kpi-income">
          <span>{t('pages.dashboard.income')}</span>
          <small className={deltaClassName(kpiDeltas.income)} aria-label={deltaLabel(kpiDeltas.income)} title={deltaLabel(kpiDeltas.income)}>{formatDelta(kpiDeltas.income)}</small>
          <strong className="positive">{centsToEuro(summary.income_sum_cents)}</strong>
          <Link className="dashboard-kpi-link" to={movementUrl('income')}>{t('pages.dashboard.open.' + 'income')}</Link>
        </div>

        <div className="card kpi kpi-expense">
          <span>{t('pages.dashboard.expense')}</span>
          <small className={deltaClassName(kpiDeltas.expense, true)} aria-label={deltaLabel(kpiDeltas.expense, true)} title={deltaLabel(kpiDeltas.expense, true)}>{formatDelta(kpiDeltas.expense)}</small>
          <strong className="negative">{centsToEuro(absCents(summary.expense_sum_cents))}</strong>
          <Link className="dashboard-kpi-link" to={movementUrl('expense')}>{t('pages.dashboard.open.' + 'expense')}</Link>
        </div>

        <div className="card kpi kpi-net">
          <span>{t('pages.dashboard.net')}</span>
          <small className={deltaClassName(kpiDeltas.net)} aria-label={deltaLabel(kpiDeltas.net)} title={deltaLabel(kpiDeltas.net)}>{formatDelta(kpiDeltas.net)}</small>
          <strong>{centsToEuro(summary.net_sum_cents)}</strong>
          <Link className="dashboard-kpi-link" to={movementUrl('')}>{t('pages.dashboard.open.' + 'net')}</Link>
        </div>
      </div>

      <div className="grid-two">
        <div className="card dashboard-chart-card">
          <h2>{t('pages.dashboard.cashflowTrend')}</h2>
          <div className="dashboard-chart-wrap dashboard-chart-wrap--line">
            {hasBucketData ? <Line data={trendData} options={commonLineOptions} /> : <p className="muted dashboard-empty-chart">{t('pages.dashboard.emptyPeriod')}</p>}
          </div>
        </div>

        <div className="card dashboard-chart-card">
          <h2>{t('pages.dashboard.netTrend')}</h2>
          <div className="dashboard-chart-wrap dashboard-chart-wrap--line">
            {hasBucketData ? <Line data={netTrendData} options={commonLineOptions} /> : <p className="muted dashboard-empty-chart">{t('pages.dashboard.emptyPeriod')}</p>}
          </div>
        </div>
      </div>

      <div className="grid-two dashboard-section-grid">
        <div className="card dashboard-chart-card">
          <h2>{t('pages.dashboard.incomeBy')}</h2>
          {renderDimensionTabs(incomeDimension, setIncomeDimension)}
          <div className="dashboard-chart-wrap dashboard-chart-wrap--pie">
            {sectionErrors.income && <div className="error" role="alert">{sectionErrors.income} <button type="button" onClick={() => retrySection('income')}>{t('buttons.retry')}</button></div>}
            {!sectionErrors.income && (pieToChartData(incomePie) ? (
              isMobile || shouldFallbackPieToList(incomePie) ? (
                <ul className="list dashboard-pie-fallback-list">
                  {buildPieTopList(incomePie).map((item) => (
                    <li key={item.label} className="list-item-row">
                      <span>{item.label}</span>
                      <strong>{item.value} <small className="muted">({item.percent})</small></strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <Pie data={pieToChartData(incomePie)} options={pieOptions} />
              )
            ) : <p className="muted">{t('common.none')}</p>)}
          </div>
        </div>

        <div className="card dashboard-chart-card">
          <h2>{t('pages.dashboard.expenseBy')}</h2>
          {renderDimensionTabs(expenseDimension, setExpenseDimension)}
          <div className="dashboard-chart-wrap dashboard-chart-wrap--pie">
            {sectionErrors.expense && <div className="error" role="alert">{sectionErrors.expense} <button type="button" onClick={() => retrySection('expense')}>{t('buttons.retry')}</button></div>}
            {!sectionErrors.expense && (pieToChartData(expensePie) ? (
              isMobile || shouldFallbackPieToList(expensePie) ? (
                <ul className="list dashboard-pie-fallback-list">
                  {buildPieTopList(expensePie).map((item) => (
                    <li key={item.label} className="list-item-row">
                      <span>{item.label}</span>
                      <strong>{item.value} <small className="muted">({item.percent})</small></strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <Pie data={pieToChartData(expensePie)} options={pieOptions} />
              )
            ) : <p className="muted">{t('common.none')}</p>)}
          </div>
        </div>
      </div>

      <div className="card dashboard-chart-card dashboard-top-expenses">
        <h2>{t('pages.dashboard.topExpensesByCategory')}</h2>
        {isMobile && topExpenses?.slices?.length > 5 && (
          <div className="row-actions dashboard-show-all">
            <button type="button" className="ghost" onClick={() => setShowAllTopExpenses((prev) => !prev)}>
              {showAllTopExpenses ? t('pages.dashboard.showLess') : t('pages.dashboard.showAll')}
            </button>
          </div>
        )}
        <div className={`dashboard-chart-wrap dashboard-chart-wrap--bar ${showAllTopExpenses ? 'dashboard-chart-wrap--scroll' : ''}`}>
          {sectionErrors.top ? <div className="error" role="alert">{sectionErrors.top} <button type="button" onClick={() => retrySection('top')}>{t('buttons.retry')}</button></div> : (topExpensesBarData.labels.length ? <Bar data={topExpensesBarData} options={topExpensesOptions} /> : <p className="muted dashboard-empty-chart">{t('pages.dashboard.emptyPeriod')}</p>)}
        </div>
      </div>
      </>}
    </div>
  );
};

export default DashboardPage;
