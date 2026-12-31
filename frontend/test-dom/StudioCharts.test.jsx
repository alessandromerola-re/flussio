import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import ReportChart from '../src/components/ReportChart.jsx';
import { StudioThemeContext } from '../src/components/studio/StudioThemeContext.js';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
vi.mock('react-chartjs-2', () => {
  const Canvas = ({ data, options }) => <canvas data-value={data.datasets[0].data[0]}
    data-axis={options.scales.y.ticks.color} data-legend={options.plugins.legend.labels.color}
    data-series={data.datasets[0].borderColor} />;
  return { Bar: Canvas, Line: Canvas, Pie: Canvas };
});

it('repaints chart text and series in place without resetting the chosen report metric or kind', () => {
  const result = {
    spec: { groupBy: ['month'], metrics: ['count', 'net_sum_cents'] },
    rows: [{ bucket: '2026-01', count: 3, net_sum_cents: 8250 }],
  };
  const chart = theme => <StudioThemeContext.Provider value={theme}>
    <ReportChart result={result} />
  </StudioThemeContext.Provider>;
  const view = render(chart('light'));
  fireEvent.change(screen.getByLabelText('reportChart.kind'), { target: { value: 'bar' } });
  fireEvent.change(screen.getByLabelText('reportChart.metric'), { target: { value: 'net_sum_cents' } });
  const canvas = view.container.querySelector('canvas');
  const light = { ...canvas.dataset };

  view.rerender(chart('dark'));
  expect(view.container.querySelector('canvas')).toBe(canvas);
  expect(screen.getByLabelText('reportChart.kind').value).toBe('bar');
  expect(screen.getByLabelText('reportChart.metric').value).toBe('net_sum_cents');
  expect(canvas.dataset.value).toBe('82.5');
  expect(canvas.dataset.axis).not.toBe(light.axis);
  expect(canvas.dataset.legend).not.toBe(light.legend);
  expect(canvas.dataset.series).not.toBe(light.series);
  view.rerender(chart('light'));
  expect({ ...canvas.dataset }).toEqual(light);
});
