import React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { MemoryRouter, useLocation, useRoutes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { render } from './helpers/moduleRender.jsx';
import routes from '../src/routes.jsx';
import { useCompanyCapabilities } from '../src/modules/CompanyCapabilities.jsx';
import { api } from '../src/services/api.js';
import labels from '../src/i18n/it.json';

vi.mock('react-i18next',()=>({useTranslation:()=>({t:key=>labels[key] || key})}));
vi.mock('../src/utils/permissions.js',()=>({can:()=>false,isRecurringEnabled:()=>false}));

function Router() {
  const {pathname,search,hash}=useLocation();
  const { profile } = useCompanyCapabilities();
  const element=useRoutes(routes({token:'test', profile}));
  return <><output data-testid="url">{pathname}{search}{hash}</output>
    <React.Suspense fallback="Loading">{element}</React.Suspense></>;
}

it('redirects old rental links, preserves the query and hash, and opens English tabs',async()=>{
  const mock=vi.spyOn(api,'getRentals').mockResolvedValue({parties:[],units:[],available:[],contracts:[],receipts:[]});
  try {
    render(<MemoryRouter initialEntries={['/immobiliare/locazioni?year=2027#box']}><Router /></MemoryRouter>);
    await screen.findByRole('button',{name:'Registro'},{timeout:5000});
    const url=()=>screen.getByTestId('url').textContent;
    expect(url()).toBe('/real-estate/rentals?year=2027#box');
    fireEvent.click(screen.getByRole('button',{name:/^Immobili/}));
    expect(url()).toBe('/real-estate/properties');
    fireEvent.click(screen.getByRole('button',{name:'Contratti'}));
    expect(url()).toBe('/real-estate/contracts');
    expect(mock).toHaveBeenCalledTimes(1);
  } finally { mock.mockRestore(); }
});
