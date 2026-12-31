import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, Line, Pie } from 'react-chartjs-2';
import { Chart as ChartJS, ArcElement, BarElement, CategoryScale, Legend, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js';
import { useStudioChartColors } from './studio/useStudioChartColors.js';
import { StudioField } from './studio/index.js';
import AppIcon from './AppIcon.jsx';
import { buildReportChart } from '../utils/reportChart.js';
import { formatCurrency } from '../utils/currency.js';

ChartJS.register(ArcElement, BarElement, CategoryScale, Legend, LineElement, LinearScale, PointElement, Tooltip);

export default function ReportChart({ result, suggestion }) {
  const { t } = useTranslation();
  const { reports: colors, label, grid, surface } = useStudioChartColors();
  const { reportKind, groupBy, metrics } = result.spec;
  const standard = !reportKind || reportKind === 'standard';
  const suggested = standard && groupBy?.includes(suggestion?.x);
  const [type, setType] = useState(suggested ? suggestion.type : 'auto');
  const [metric, setMetric] = useState(suggested ? suggestion.series?.[0] || '' : '');
  const [budgetMeasure, setBudgetMeasure] = useState('cost');
  const model = useMemo(() => buildReportChart(result, { type, metric, budgetMeasure }, t), [result, type, metric, budgetMeasure, t]);
  const pie = model.type === 'pie';
  const stacked = model.type === 'stacked_bar';
  const Chart = pie ? Pie : model.type === 'line' ? Line : Bar;
  const data = {
    labels: model.labels,
    datasets: model.datasets.map((dataset, i) => ({
      ...dataset,
      borderColor: pie ? surface : colors[i % colors.length],
      backgroundColor: pie ? model.labels.map((_, j) => colors[j % colors.length]) : colors[i % colors.length],
      borderWidth: 2, pointRadius: 3, pointHoverRadius: 5, pointHitRadius: 10, spanGaps: false,
      borderRadius: stacked ? 0 : 4, maxBarThickness: 54,
    })),
  };
  const options = {
    responsive: true, maintainAspectRatio: false, animation: false,
    plugins: {
      legend: { position: 'bottom', labels: { color: label, usePointStyle: true, boxHeight: 8, padding: 14 } },
      tooltip: {
        callbacks: {
          label: context => {
            const value = pie ? context.parsed : context.parsed.y;
            return `${context.dataset.label}: ${model.money ? formatCurrency(value) : value}`;
          },
        },
      },
    },
    ...(!pie && { scales: {
      x: {
        stacked, grid: { display: false },
        ticks: {
          color: label, maxRotation: 45, autoSkip: true,
          // Preserve full category names in tooltips and in the result table.
          callback(value) {
            const text = this.getLabelForValue(value);
            return text?.length > 24 ? text.slice(0, 23) + '…' : text;
          },
        },
      },
      y: {
        stacked, beginAtZero: true, grid: { color: grid }, ticks: { color: label },
        title: { display: true, color: label, text: model.money ? 'EUR' : t('pages.reportsAdvanced.metrics.count') },
      },
    } }),
  };
  return <section className="rp-chart" aria-label={t('reportChart.title')}>
    <h3><AppIcon name="chart-line-up" />{t('reportChart.title')}</h3>
    <div className="rp-field-grid">
      <StudioField as="select" label={t('reportChart.kind')} value={type} onChange={e => setType(e.target.value)}>
        {['auto', 'line', 'bar', 'stacked_bar', 'pie'].map(k => <option key={k} value={k}>{t(`reportChart.kind.${k}`)}</option>)}
      </StudioField>
      {standard && <StudioField as="select" label={t('reportChart.metric')} value={metrics.includes(metric) ? metric : metrics[0] || ''}
        onChange={e => setMetric(e.target.value)}>
        {metrics.map(k => <option key={k} value={k}>{t(`pages.reportsAdvanced.metrics.${k}`)}</option>)}
      </StudioField>}
      {reportKind === 'budget' && <StudioField as="select" label={t('reportChart.measure')} value={budgetMeasure}
        onChange={e => setBudgetMeasure(e.target.value)}>
        {['cost', 'revenue', 'margin'].map(k => <option key={k} value={k}>{t(`reportChart.${k}`)}</option>)}
      </StudioField>}
    </div>
    {result.truncated && <p className="rp-note rp-warning">{t('reportChart.partial')}</p>}
    {model.reason
      ? <p className="rp-note" role="status">{t(`reportChart.${model.reason}`)}</p>
      : <div className="rp-canvas"><Chart data={data} options={options} role="img" aria-label={t('reportChart.title')} /></div>}
    <p className="studio-muted">{t('reportChart.tableHint')}</p>
  </section>;
}
