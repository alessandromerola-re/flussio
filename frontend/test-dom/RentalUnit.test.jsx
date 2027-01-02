import React from 'react';
import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import RentalUnit, { RentalUnitProvider } from '../src/components/RentalUnit.jsx';

it('resolves live units and carryovers again when switching registers, without reclassifying receipts', () => {
  const snapshot = { property_id: 7, unit: 'Box 7' };
  const view = units => <RentalUnitProvider units={units}>
    <RentalUnit id="7"/>
    <RentalUnit receipt={{ carry: true, snapshot }}/>
    <RentalUnit receipt={{ snapshot: { ...snapshot, unit_kind: 'office' } }}/>
    <RentalUnit receipt={{ snapshot }}/>
    <RentalUnit id="99"/>
    <RentalUnit/>
  </RentalUnitProvider>;
  const { container, rerender } = render(view([{ property_id: 7, kind: 'garage' }, { kind: 'shop' }]));
  const kinds = () => [...container.querySelectorAll('svg')].map(e => e.dataset.unitKind);
  expect(kinds()).toEqual(['garage', 'garage', 'office', 'other', 'other', 'other']);
  rerender(view([{ property_id: '7', kind: 'apartment' }]));
  expect(kinds()).toEqual(['apartment', 'apartment', 'office', 'other', 'other', 'other']);
  rerender(view([]));
  expect(kinds()).toEqual(['other', 'other', 'office', 'other', 'other', 'other']);
});
