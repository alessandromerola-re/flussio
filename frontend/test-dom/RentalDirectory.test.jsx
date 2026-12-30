import React from 'react';
import { fireEvent,screen,within,waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach,expect,it,vi } from 'vitest';
import { render } from './helpers/moduleRender.jsx';
import { api } from '../src/services/api.js';
import { PartyEditor } from '../src/pages/RentalForms.jsx';
import RentalsPage from '../src/pages/RentalsPage.jsx';
import labels from '../src/i18n/it.json';

vi.mock('react-i18next',()=>({useTranslation:()=>({t:key=>labels[key] || key})}));
vi.mock('../src/services/api.js',()=>({api:{getRentals:vi.fn(),saveRentalParty:vi.fn()}}));
const label=k=>labels['rentals.'+k];
const item={kind:'person',id:10,role:'owner',last_name:'Rossi',first_name:'Ada',revision:2,phone:'123'};
const contact={id:80,name:'Ada Rossi',phone:'789',version:'14'};
const state={directory_admin:true,parties:[item],directory_choices:[contact],units:[],available:[],contracts:[],receipts:[]};
beforeEach(()=>{ vi.clearAllMocks(); api.saveRentalParty.mockResolvedValue(state); });

it('presents the two records and requires confirmation before linking the version reviewed',async()=>{
  render(<PartyEditor item={item} registry={state} label={label} writable close={()=>{}} saved={()=>{}}/>);
  const form=within(screen.getByRole('dialog'));
  fireEvent.change(form.getByLabelText(label('contactSource')),{target:{value:'80'}});
  expect(form.getByText(/Prima Nota · Ada Rossi · 789/)).toBeTruthy();
  expect(form.getByText(/Locazioni · Rossi Ada · 123/)).toBeTruthy();
  const save=form.getByRole('button',{name:label('save')});
  expect(save.disabled).toBe(true);
  fireEvent.click(form.getByRole('checkbox'));
  fireEvent.click(save);
  await waitFor(()=>expect(api.saveRentalParty).toHaveBeenCalledWith(10,expect.objectContaining({
    phone:'789',revision:2,directory:{action:'link',id:80,version:'14'}
  })));
});

it('can reuse an owner from the contract without creating a second person',async()=>{
  render(<PartyEditor item={{role:'tenant'}} registry={{...state,directory_admin:false}}
    label={label} writable tenantOnly close={()=>{}} saved={()=>{}}/>);
  fireEvent.change(screen.getByLabelText(label('contactSource')),{target:{value:'owner-10'}});
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button',{name:label('save')}));
  await waitFor(()=>expect(api.saveRentalParty).toHaveBeenCalledWith(10,{revision:2,add_tenant:true}));
});

it('opens the exact shared profile from Prima Nota',async()=>{
  api.getRentals.mockResolvedValueOnce({...state,parties:[{...item,contact_id:80}]});
  render(<MemoryRouter initialEntries={['/real-estate/rentals/contacts?directory=80']}><RentalsPage/></MemoryRouter>);
  const dialog=within(await screen.findByRole('dialog'));
  expect(dialog.getByRole('link',{name:/Movimenti di Prima Nota/}).getAttribute('href')).toBe('/movements?contact_id=80');
});
