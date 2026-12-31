import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import { useStudioChartColors } from '../components/studio/useStudioChartColors.js';
import AppIcon from '../components/AppIcon.jsx';
import StudioButton from '../components/studio/StudioButton.jsx';
import StudioCard from '../components/studio/StudioCard.jsx';
import StudioField from '../components/studio/StudioField.jsx';
import DashboardChart from '../components/DashboardChart.jsx';
import '../styles/studio-dashboard.css';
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
  Filler,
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

ChartJS.register(LineElement, BarElement, ArcElement, CategoryScale, LinearScale, PointElement, Tooltip, Legend, Filler);

const centsToEuro = (cents) => formatCurrencyFromCents(Number(cents || 0)) || formatCurrencyFromCents(0);
const absCents = (value) => Math.abs(Number(value || 0));
const shortenLabel = (label, max) => label?.length > max ? label.slice(0, max - 1) + '…' : label;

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

function DashboardMetric({ to, label, amount, icon, tone, delta, inverse, action }) {
  const deltaText = deltaLabel(delta, inverse);
  return <Link className={`dash-metric dash-metric--${tone}`} to={to} aria-label={action}
    aria-description={`${label} ${centsToEuro(amount)}. ${deltaText}`}>
    <span className="dash-metric-title"><AppIcon name={icon} size={22} />{label}</span>
    <strong>{centsToEuro(amount)}</strong>
    <small className={deltaClassName(delta, inverse)} aria-label={deltaText} title={deltaText}>
      {formatDelta(delta)}
    </small>
    <span className="dash-open">{action}<AppIcon name="arrow-right" size={18} /></span>
  </Link>;
}

function DashboardError({ message, retry }) {
  const { t } = useTranslation();
  return <div className="studio-error" role="alert">
    <AppIcon name="warning" />
    <span>{message}</span>
    <StudioButton variant="danger" icon="arrows-clockwise" onClick={retry}>{t('buttons.retry')}</StudioButton>
  </div>;
}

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

  const commonLineOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      elements: { line: { borderWidth: 2.5 }, point: { radius: 3, hoverRadius: 5, hitRadius: 8 } },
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
            label: ({ dataset, parsed }) => `${dataset.label}: ${centsToEuro(Math.round(parsed.y * 100))}`,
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
      animation: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color: colors.label, boxWidth: 10, usePointStyle: true, padding: 12,
            generateLabels(chart) {
              const items = ChartJS.overrides.pie.plugins.legend.labels.generateLabels(chart);
              return items.map(item => ({ ...item, text: shortenLabel(item.text, 22) }));
            },
          },
        },
        tooltip: {
          callbacks: {
            label: ({ label, parsed }) => `${label}: ${centsToEuro(Math.round(parsed * 100))}`,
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
          backgroundColor: `${colors.income}18`,
          fill: true,
          tension: 0.35,
        },
        {
          label: t('pages.dashboard.expense'),
          data: bucketSeries.map((row) => absCents(row.expense_sum_cents) / 100),
          borderColor: colors.expense,
          backgroundColor: `${colors.expense}18`,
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
          backgroundColor: `${colors.net}18`,
          fill: true,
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
          borderRadius: 5,
          maxBarThickness: 26,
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
      animation: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: colors.label, boxWidth: 12, usePointStyle: true, padding: 12 },
        },
        tooltip: {
          callbacks: {
            label: ({ parsed }) => centsToEuro(Math.round(parsed.x * 100)),
          },
        },
      },
      scales: {
        x: { beginAtZero: true, grid: { color: colors.grid }, ticks: { color: colors.label, maxTicksLimit: isMobile ? 5 : 8, font: { size: isMobile ? 10 : 12 } } },
        y: {
          ticks: {
            color: colors.label, autoSkip: false, font: { size: isMobile ? 11 : 12 },
            callback(value) { return shortenLabel(this.getLabelForValue(value), isMobile ? 13 : 32); },
          },
          grid: { display: false },
        },
      },
    }),
    [isMobile, colors]
  );

  const renderBreakdown = (kind, title, source, selected, onChange) => {
    const data = pieToChartData(source);
    const group = t(`pages.dashboard.dim.${selected}`);
    const caption = title + ' ' + group;
    const restricted = !modules.can('job_reports');
    const ranked = isMobile || shouldFallbackPieToList(source);
    return <StudioCard className={`dash-breakdown dash-breakdown--${kind}`} title={title}>
      <div className="dash-dimensions" role="group" aria-label={title}>
        {dimensionOptions.map(dimension => (
          <button key={dimension} type="button" aria-pressed={selected === dimension}
            disabled={dimension === 'job' && restricted}
            title={dimension === 'job' && restricted ? t('modules.ui.unavailable') : undefined}
            onClick={() => onChange(dimension)}>
            {t(`pages.dashboard.dim.${dimension}`)}
          </button>
        ))}
      </div>
      {sectionErrors[kind] ? (
        <DashboardError message={sectionErrors[kind]} retry={() => retrySection(kind)} />
      ) : data?.labels.length && data.datasets[0].data.some(value => value !== 0) ? (
        <DashboardChart chart={Pie} type="pie" title={caption} dimension={group}
          data={data} options={pieOptions} ranking={ranked ? buildPieTopList(source) : null} />
      ) : <p className="dash-empty">{t('pages.dashboard.emptyPeriod')}</p>}
    </StudioCard>;
  };

  const renderTrend = (title, data) => (
    <StudioCard title={title}>
      {hasBucketData ? (
        <DashboardChart chart={Line} type="line" title={title} dimension={t('pages.dashboard.period')}
          data={data} options={commonLineOptions} />
      ) : <p className="dash-empty">{t('pages.dashboard.emptyPeriod')}</p>}
    </StudioCard>
  );

  const selectPeriod = event => {
    if (event.target.value === 'custom') {
      setCustomRange(activeRange);
      setDraftRange(activeRange);
    }
    setPeriod(event.target.value);
  };

  return (
    <div className="studio-core studio-surface studio-dashboard">
      <header className="studio-core-header">
        <div>
          <div className="studio-core-kicker"><AppIcon name="dashboard" size={18} />{t('pages.movements.overview')}</div>
          <h1>{t('pages.dashboard.title')}</h1>
        </div>
        <div className="studio-core-actions dash-controls">
          <StudioField as="select" id="period" className="dash-period" label={t('pages.dashboard.period')}
            value={period} onChange={selectPeriod}>
            <option value="last30days">{t('pages.dashboard.last30days')}</option>
            <option value="currentmonth">{t('pages.dashboard.currentMonth')}</option>
            <option value="last6months">{t('pages.dashboard.last6months')}</option>
            <option value="currentyear">{t('pages.dashboard.currentYear')}</option>
            <option value="custom">{t('pages.dashboard.custom')}</option>
          </StudioField>
          <StudioButton icon="arrows-clockwise" disabled={loading} className="dash-refresh"
            title={t('pages.dashboard.refresh')} onClick={() => setRefresh(value => value + 1)}>
            {t('pages.dashboard.refresh')}
          </StudioButton>
        </div>
      </header>

      {period === 'custom' && (
        <form className="dash-dates" onSubmit={event => {
          event.preventDefault();
          if (!invalidCustomRange) setCustomRange({ ...draftRange });
        }}>
          <StudioField label={t('pages.movements.dateFrom')} type="date" required value={draftRange.from}
            onChange={event => setDraftRange({ ...draftRange, from: event.target.value })} />
          <StudioField label={t('pages.movements.dateTo')} type="date" required value={draftRange.to}
            min={draftRange.from || undefined} onChange={event => setDraftRange({ ...draftRange, to: event.target.value })} />
          <StudioButton variant="primary" icon="check" disabled={invalidCustomRange} type="submit">{t('buttons.apply')}</StudioButton>
          {invalidCustomRange && <p className="studio-error" role="alert">{t('pages.property.invalidPeriod')}</p>}
        </form>
      )}

      <div className="dash-range">
        <span><AppIcon name="calendar" size={19} />{t('pages.jobs.appliedPeriod')} <b>{formatDateIT(activeRange.from)} – {formatDateIT(activeRange.to)}</b></span>
        {!loading && !loadError && previous.from && previous.to && (
          <span><AppIcon name="clock-counter-clockwise" size={19} />{t('pages.dashboard.comparedWith')} <b>{formatDateIT(previous.from)} – {formatDateIT(previous.to)}</b></span>
        )}
      </div>

      {loading && (
        <div className="dash-loading" role="status">
          <span className="sr-only">{t('pages.dashboard.loading')}</span>
          <div className="dash-metrics" aria-hidden="true">
            {[0, 1, 2].map(item => <div key={item} className="dash-placeholder" />)}
          </div>
          <div className="dash-charts" aria-hidden="true">
            <div className="dash-placeholder" />
            <div className="dash-placeholder" />
          </div>
        </div>
      )}
      {loadError && <DashboardError message={loadError} retry={loadDashboard} />}

      {!loading && !loadError && summary && <>
        <div>
          <div className="dash-metrics">
            <DashboardMetric tone="income" icon="hand-coins" label={t('pages.dashboard.income')}
              amount={summary.income_sum_cents} delta={kpiDeltas.income}
              to={movementUrl('income')} action={t('pages.dashboard.open.income')} />
            <DashboardMetric tone="expense" icon="receipt" label={t('pages.dashboard.expense')}
              amount={absCents(summary.expense_sum_cents)} delta={kpiDeltas.expense} inverse
              to={movementUrl('expense')} action={t('pages.dashboard.open.expense')} />
            <DashboardMetric tone="net" icon="chart-line-up" label={t('pages.dashboard.net')}
              amount={summary.net_sum_cents} delta={kpiDeltas.net}
              to={movementUrl()} action={t('pages.dashboard.open.net')} />
          </div>
          <p className="dash-hint"><AppIcon name="info" size={18} />{t('pages.dashboard.cashflowHint')}</p>
        </div>

        <div className="dash-charts">
          {renderTrend(t('pages.dashboard.cashflowTrend'), trendData)}
          {renderTrend(t('pages.dashboard.netTrend'), netTrendData)}
          {renderBreakdown('income', t('pages.dashboard.incomeBy'), incomePie, incomeDimension, setIncomeDimension)}
          {renderBreakdown('expense', t('pages.dashboard.expenseBy'), expensePie, expenseDimension, setExpenseDimension)}
        </div>

        <StudioCard title={t('pages.dashboard.topExpensesByCategory')}
          actions={isMobile && topExpenses?.slices?.length > 5 && (
            <StudioButton variant="quiet" icon={showAllTopExpenses ? 'caret-up' : 'caret-down'}
              aria-expanded={showAllTopExpenses} onClick={() => setShowAllTopExpenses(prev => !prev)}>
              {showAllTopExpenses ? t('pages.dashboard.showLess') : t('pages.dashboard.showAll')}
            </StudioButton>
          )}>
          {sectionErrors.top ? (
            <DashboardError message={sectionErrors.top} retry={() => retrySection('top')} />
          ) : topExpensesBarData.labels.length ? (
            <DashboardChart chart={Bar} type="bar" title={t('pages.dashboard.topExpensesByCategory')}
              dimension={t('pages.dashboard.dim.category')} data={topExpensesBarData} options={topExpensesOptions} />
          ) : <p className="dash-empty">{t('pages.dashboard.emptyPeriod')}</p>}
        </StudioCard>
      </>}
    </div>
  );
};

export default DashboardPage;
