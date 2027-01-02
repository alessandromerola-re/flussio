import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import UnitKindIcon, { unitKinds } from '../src/icons/studio/UnitKindIcon.jsx';
import itLabels from '../src/i18n/it.json';
import enLabels from '../src/i18n/en.json';

it('uses distinct outlines, with the same geometry for screen and monochrome output', () => {
  expect(unitKinds).toHaveLength(9);
  const outlines = new Set();
  for (const kind of unitKinds) {
    for (const labels of [itLabels, enLabels]) expect(labels['rentals.' + kind]).toBeTruthy();
    const { container } = render(<><UnitKindIcon kind={kind}/><UnitKindIcon kind={kind} monochrome/></>);
    const [colour, ink] = container.querySelectorAll('svg');
    expect(colour.dataset.unitKind).toBe(kind);
    expect(colour.getAttribute('aria-hidden')).toBe('true');
    expect(colour.getAttribute('focusable')).toBe('false');
    expect(colour.dataset.monochrome).toBeUndefined();
    expect(ink.dataset.monochrome).toBe('true');
    expect(ink.innerHTML).toBe(colour.innerHTML);
    outlines.add(colour.innerHTML);
  }
  expect(outlines.size).toBe(9);
});

it.each([undefined, null, '', 'deposit', 'rent', 'unknown', 'constructor'])(
  'uses a neutral symbol for missing or unrecognised unit kind %s', kind => {
    const { container } = render(<UnitKindIcon kind={kind} />);
    expect(container.querySelector('svg').dataset.unitKind).toBe('other');
  },
);
