import { useContext, useSyncExternalStore } from 'react';
import { StudioThemeContext } from './StudioThemeContext.js';

// Chart.js draws onto canvas. Unlike HTML, it cannot inherit CSS variables or
// automatically return to the light palette when printing.
const light = {
  label: '#596c75', grid: 'rgba(148, 163, 184, 0.22)', surface: '#ffffff',
  income: '#16a34a', expense: '#dc2626', net: '#1d4ed8', bar: '#ef4444',
  reports: ['#2563eb', '#059669', '#d97706', '#9333ea', '#dc2626', '#0891b2', '#475569', '#be185d'],
  pie: ['#2563eb', '#16a34a', '#dc2626', '#7c3aed', '#ea580c', '#0891b2', '#65a30d',
    '#9333ea', '#0f766e', '#f59e0b', '#db2777', '#6b7280', '#111827'],
};

const dark = {
  label: '#afc2ca', grid: 'rgba(175, 194, 202, 0.20)', surface: '#12252d',
  income: '#8be0b2', expense: '#ffaaaa', net: '#a7cdff', bar: '#ff9393',
  reports: ['#8bbcff', '#77d7ce', '#f0ca80', '#c4aeff', '#ff9393', '#67d8f6', '#cbd5e1', '#ff9fc7'],
  pie: ['#8bbcff', '#8be0b2', '#ff9393', '#b69bff', '#ffab75', '#67d8f6', '#bbdf73',
    '#dc9ff7', '#52bfb4', '#f0ca80', '#ff9fc7', '#a6b6c4', '#e3eaf0'],
};

const print = typeof window !== 'undefined' && window.matchMedia?.('print');
const subscribePrint = notify => {
  print?.addEventListener?.('change', notify);
  return () => print?.removeEventListener?.('change', notify);
};
const isPrinting = () => Boolean(print?.matches);

export function useStudioChartColors() {
  const theme = useContext(StudioThemeContext);
  const printing = useSyncExternalStore(subscribePrint, isPrinting, () => false);
  return theme === 'dark' && !printing ? dark : light;
}
