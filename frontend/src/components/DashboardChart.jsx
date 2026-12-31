import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatCurrencyFromCents } from '../utils/currency.js';
import AppIcon from './AppIcon.jsx';

// Keep exact amounts and full labels reachable without hovering over a canvas.
// The table reflects only what was already loaded for this chart.
export default function DashboardChart({ chart: Chart, type, title, dimension, data, options, ranking }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const height = type === 'bar' ? Math.max(175, data.labels.length * 38 + 38) : undefined;
  return <>
    {ranking ? (
      <ol className="dash-ranking">
        {ranking.map((item, index) => (
          <li key={index}>
            <span>{item.label}</span>
            <strong>{item.value} <small>{item.percent}</small></strong>
            <div className="dash-track" aria-hidden="true"><span style={{ width: item.percent }} /></div>
          </li>
        ))}
      </ol>
    ) : (
      <div className={`dash-plot dash-plot--${type}`} style={{ height }}>
        <Chart data={data} options={options} aria-label={title} role="img" />
      </div>
    )}
    {(!ranking || ranking.length < data.labels.length) && <>
      <button type="button" className="dash-values-toggle" aria-expanded={expanded} aria-controls={id}
        onClick={() => setExpanded(open => !open)}>
        {t('pages.dashboard.chartData')}<AppIcon name={expanded ? 'caret-up' : 'caret-down'} size={17} />
      </button>
      <div id={id} hidden={!expanded}>
        {expanded && <table className="dash-values" aria-label={title}>
          <thead>
            <tr>
              <th scope="col">{dimension}</th>
              {data.datasets.map((series, index) => <th key={index} scope="col">
                {type === 'line' ? series.label : t('pages.movements.amount')}
              </th>)}
            </tr>
          </thead>
          <tbody>
            {data.labels.map((label, index) => (
              <tr key={index}>
                <th scope="row">{label}</th>
                {data.datasets.map((series, column) => <td key={column}>
                  {formatCurrencyFromCents(Math.round(series.data[index] * 100))}
                </td>)}
              </tr>
            ))}
          </tbody>
        </table>}
      </div>
    </>}
  </>;
}
