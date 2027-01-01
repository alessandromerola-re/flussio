import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ErrorBoundary from '../src/components/ErrorBoundary.jsx';
import PageLoader from '../src/components/PageLoader.jsx';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));

function BrokenPage({ reason }) {
  throw new Error(reason);
}

afterEach(() => vi.restoreAllMocks());

it.each([
  ['Failed to fetch dynamically imported module: /assets/private-id.js', 'errors.chunkTitle'],
  ['Importing a module script failed.', 'errors.chunkTitle'],
  ['error loading dynamically imported module: private-id', 'errors.chunkTitle'],
  ['Unable to preload CSS for /assets/private-id.css', 'errors.chunkTitle'],
  ['Unexpected value private-id', 'errors.uiTitle'],
])('offers an explicit reload without exposing the exception for %s', (reason, title) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<ErrorBoundary><BrokenPage reason={reason} /></ErrorBoundary>);
  expect(screen.getByRole('heading', { name: title })).toBeTruthy();
  expect(screen.getByRole('alert').textContent).not.toContain('private-id');
  expect(screen.getByRole('button', { name: 'buttons.reloadPage' })).toBeTruthy();
});

it('announces a localized default or a specific loading label', () => {
  const view = render(<PageLoader />);
  expect(screen.getByRole('status').textContent).toBe('common.loading');
  view.rerender(<PageLoader label="Loading companies" />);
  expect(screen.getByRole('status').textContent).toBe('Loading companies');
});
