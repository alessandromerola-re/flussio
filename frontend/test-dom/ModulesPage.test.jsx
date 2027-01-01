import React from 'react';
import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {beforeEach,expect,it,vi} from 'vitest';
import ModulesPage from '../src/pages/ModulesPage.jsx';
import {api,getIsSuperAdmin,getRole} from '../src/services/api.js';
vi.mock('react-i18next',()=>({useTranslation:()=>({t:(key)=>key})}));
vi.mock('../src/services/api.js',()=>({getActiveCompanyId:()=> '1',getIsSuperAdmin:vi.fn(()=>true),getRole:vi.fn(()=> 'super_admin'),api:Object.fromEntries(['getCompanies','getCompanyModules','getCompanyModuleEvents','previewCompanyModules','applyCompanyModules'].map(key=>[key,vi.fn()]))}));
const refreshCapabilities=vi.hoisted(()=>vi.fn());
vi.mock('../src/modules/CompanyCapabilities.jsx',()=>({useCompanyCapabilities:()=>({refresh:refreshCapabilities})}));
const snapshot=(id=1)=>({company_id:id,version:'3',enforcement_ready:false,modules:[{code:'core',available:true,dependencies:[],state:'enabled'},{code:'jobs',available:true,dependencies:['core'],state:'enabled'},{code:'wealth',available:false,dependencies:['core'],state:'disabled'}]});
beforeEach(()=>{
 vi.clearAllMocks();api.applyCompanyModules.mockReset();getIsSuperAdmin.mockReturnValue(true);getRole.mockReturnValue('super_admin');
 api.getCompanies.mockResolvedValue([{id:1,name:'One'},{id:2,name:'Two'}]);
 api.getCompanyModules.mockImplementation(async id=>snapshot(Number(id)));
 api.getCompanyModuleEvents.mockImplementation(async id=>({company_id:Number(id),events:[],next_cursor:null}));
 api.previewCompanyModules.mockResolvedValue({company_id:1,version:'3',can_apply:false,impact:[{module:'jobs',from:'enabled',to:'read_only',records:'2',linked_movements:'4',active_recurring:'1'}]});
});
it('shows availability and immutable Base while an ordinary admin has no preview controls',async()=>{
 getIsSuperAdmin.mockReturnValue(false);getRole.mockReturnValue('admin');render(<ModulesPage/>);
 await screen.findByText('modules.names.jobs');
 expect(screen.getByText('modules.preparationHint')).toBeTruthy();expect(screen.getByText('modules.alwaysActive')).toBeTruthy();expect(screen.getByText('modules.unavailable')).toBeTruthy();
 expect(screen.queryByRole('combobox')).toBeNull();expect(screen.queryByRole('switch')).toBeNull();expect(screen.queryByText('modules.setReadOnly')).toBeNull();expect(api.getCompanies).not.toHaveBeenCalled();
});
it('previews without a write control when enforcement is off',async()=>{
 render(<ModulesPage/>);
 fireEvent.click(await screen.findByText('modules.setReadOnly'));
 await screen.findByText('modules.notApplied');
 expect(api.previewCompanyModules).toHaveBeenCalledWith('1',{expected_version:'3',changes:[{module:'jobs',state:'read_only'}]});
 expect(screen.getByText('modules.readOnlyImpact')).toBeTruthy();
 expect(screen.queryByRole('textbox')).toBeNull();
 expect(screen.queryByText('modules.confirm.read_only')).toBeNull();
 fireEvent.click(screen.getByText('buttons.cancel'));
 expect(screen.queryByRole('dialog')).toBeNull();
 expect(api.applyCompanyModules).not.toHaveBeenCalled();
});
it('ignores a cancelled preview that resolves after a second request',async()=>{
 operational();
 let resolve;api.previewCompanyModules.mockReturnValueOnce(new Promise(done=>{resolve=done;}));
 render(<ModulesPage/>);
 fireEvent.click(await screen.findByText('modules.setReadOnly'));
 fireEvent.keyDown(document,{key:'Escape'});
 fireEvent.click(screen.getByRole('switch'));
 await screen.findByText('modules.confirm.disabled');
 await act(async()=>resolve({company_id:1,impact:[]}));
 expect(screen.getByText('modules.confirm.disabled')).toBeTruthy();
 expect(screen.queryByRole('alert')).toBeNull();
});
it('clears the old company and ignores late responses after switching company',async()=>{
 let resolve;api.getCompanyModules.mockImplementation(id=>id==='1'?new Promise(done=>{resolve=done;}):Promise.resolve(snapshot(2)));
 render(<ModulesPage/>);await screen.findByText('Two');fireEvent.change(screen.getByLabelText('common.company'),{target:{value:'2'}});
 await screen.findByText('modules.names.jobs');await act(async()=>resolve({...snapshot(1),modules:[{code:'real_estate',available:true,dependencies:['core'],state:'enabled'}]}));
 expect(screen.queryByText('modules.names.real_estate')).toBeNull();
});
it('loads history pages once and hides stale company history',async()=>{
 api.getCompanyModuleEvents.mockImplementation(async(id,before)=>({company_id:Number(id),events:Number(id)===1?[{id:before?'2':'3',module_code:'jobs',previous_state:'enabled',new_state:'read_only',created_at:'2026-09-29T10:00:00Z',reason:before?'Earlier':'Recent'}]:[],next_cursor:before?null:'3'}));
 render(<ModulesPage/>);await screen.findByText('Recent');fireEvent.click(screen.getByText('modules.moreHistory'));fireEvent.click(screen.getByText('modules.moreHistory'));
 await screen.findByText('Earlier');expect(api.getCompanyModuleEvents).toHaveBeenCalledWith('1','3');
 expect(api.getCompanyModuleEvents.mock.calls.filter(call=>call[1]==='3').length).toBe(1);
 fireEvent.change(screen.getByLabelText('common.company'),{target:{value:'2'}});await screen.findByText('modules.emptyHistory');expect(screen.queryByText('Recent')).toBeNull();
});
it('shows errors and rejects an API response for the wrong company',async()=>{
 api.getCompanyModules.mockResolvedValue(snapshot(2));render(<ModulesPage/>);
 expect(await screen.findByRole('alert')).toBeTruthy();expect(screen.queryByText('modules.names.jobs')).toBeNull();
});

it('uses the verified current role for preview after superadmin privileges were revoked',async()=>{
 getIsSuperAdmin.mockReturnValue(true);getRole.mockReturnValue('admin');render(<ModulesPage/>);
 await screen.findByText('modules.names.jobs');
 expect(screen.queryByRole('switch')).toBeNull();expect(screen.queryByRole('combobox')).toBeNull();
 expect(api.getCompanies).not.toHaveBeenCalled();expect(api.previewCompanyModules).not.toHaveBeenCalled();
});

const live = id => ({...snapshot(id),enforcement_ready:true});
const operational = () => {
 api.getCompanyModules.mockImplementation(async id=>live(Number(id)));
 api.previewCompanyModules.mockImplementation(async (id,input)=>({company_id:Number(id),version:input.expected_version,can_apply:true,impact:input.changes.map(change=>({module:change.module,from:'enabled',to:change.state,records:'2',linked_movements:'4',active_recurring:'1'}))}));
 api.applyCompanyModules.mockImplementation(async (id,input)=>({...live(Number(id)),version:'4',operation_id:'operation-test',modules:live(Number(id)).modules.map(module=>input.changes.some(change=>change.module===module.code)?{...module,state:input.changes.find(change=>change.module===module.code).state}:module)}));
};
const prepare = async () => {
 const page=render(<ModulesPage/>);await screen.findByText('modules.names.jobs');
 fireEvent.click(screen.getByText('modules.setReadOnly'));await screen.findByText('modules.confirm.read_only');
 return page;
};
const reason = text => fireEvent.change(screen.getByLabelText('modules.reason'),{target:{value:text}});

it('requires a fresh preview and a nonblank bounded reason before applying',async()=>{
 operational();await prepare();const button=screen.getByRole('button',{name:'modules.confirm.read_only'});expect(button.disabled).toBe(true);
 reason('   ');expect(button.disabled).toBe(true);reason('x'.repeat(1001));expect(button.disabled).toBe(true);
 reason('Collaudo dei moduli');expect(button.disabled).toBe(false);expect(api.applyCompanyModules).not.toHaveBeenCalled();
});
it('applies only the previewed states and version, updates history and refreshes the active profile',async()=>{
 operational();await prepare();reason('  Conservazione dei dati  ');fireEvent.click(screen.getByText('modules.confirm.read_only'));
 await screen.findByText('modules.applied');
 expect(api.applyCompanyModules).toHaveBeenCalledWith('1',{expected_version:'3',changes:[{module:'jobs',state:'read_only'}],reason:'Conservazione dei dati'});
 expect(screen.getByText('modules.allowChanges')).toBeTruthy();expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true');
 expect(screen.queryByText('modules.confirm.read_only')).toBeNull();expect(refreshCapabilities).toHaveBeenCalledTimes(1);
 expect(api.getCompanyModuleEvents.mock.calls.filter(([id])=>id==='1')).toHaveLength(2);
});
it('keeps a foreign target separate from the active company capabilities',async()=>{
 operational();render(<ModulesPage/>);await screen.findByText('Two');
 fireEvent.change(screen.getByLabelText('common.company'),{target:{value:'2'}});await screen.findByText('modules.names.jobs');
 fireEvent.click(screen.getByText('modules.setReadOnly'));await screen.findByText('modules.confirm.read_only');reason('Foreign company');
 fireEvent.click(screen.getByText('modules.confirm.read_only'));await screen.findByText('modules.applied');
 expect(api.applyCompanyModules.mock.calls[0][0]).toBe('2');expect(refreshCapabilities).not.toHaveBeenCalled();
 fireEvent.change(screen.getByLabelText('common.company'),{target:{value:'1'}});
 expect(screen.queryByText('modules.applied')).toBeNull();
});
it('locks duplicate clicks and target edits during application',async()=>{
 operational();let resolve;api.applyCompanyModules.mockReturnValue(new Promise(done=>{resolve=done;}));
 await prepare();reason('Reviewed plan');const button=screen.getByRole('button',{name:'modules.confirm.read_only'});fireEvent.click(button);fireEvent.click(button);
 expect(api.applyCompanyModules).toHaveBeenCalledTimes(1);expect(screen.getByLabelText('common.company').disabled).toBe(true);
 expect(screen.getByRole('switch').disabled).toBe(true);expect(screen.getByRole('button',{name:'buttons.cancel'}).disabled).toBe(true);expect(screen.getByLabelText('modules.reason').disabled).toBe(true);
 await act(async()=>resolve({...live(1),version:'4',operation_id:'done',modules:[{...live(1).modules[1],state:'read_only'}]}));await screen.findByText('modules.applied');
});
it('discards the reason and the plan on cancel and toggles only the requested module',async()=>{
 operational();await prepare();reason('Cancelled reason');
 fireEvent.click(screen.getByText('buttons.cancel'));
 expect(screen.queryByRole('dialog')).toBeNull();expect(api.applyCompanyModules).not.toHaveBeenCalled();
 expect(screen.getAllByRole('switch')).toHaveLength(1);
 const toggle=screen.getByRole('switch',{name:'modules.names.jobs'});
 fireEvent.click(toggle);
 const confirm=await screen.findByRole('button',{name:'modules.confirm.disabled'});
 expect(confirm.disabled).toBe(true);
 expect(screen.getByLabelText('modules.reason').value).toBe('');
 expect(screen.getByText('modules.disabledImpact')).toBeTruthy();
 expect(screen.getByText('4')).toBeTruthy();
 expect(toggle.getAttribute('aria-checked')).toBe('true');
 reason('Nuovo motivo');fireEvent.click(confirm);await screen.findByText('modules.applied');
 expect(toggle.getAttribute('aria-checked')).toBe('false');
 expect(api.applyCompanyModules).toHaveBeenCalledWith('1',{expected_version:'3',changes:[{module:'jobs',state:'disabled'}],reason:'Nuovo motivo'});
});
it('reloads conflicts without retrying or keeping a stale preview',async()=>{
 operational();await prepare();reason('Reviewed plan');
 api.applyCompanyModules.mockRejectedValueOnce(Object.assign(new Error('stale'),{code:'MODULE_VERSION_CONFLICT'}));
 api.getCompanyModules.mockResolvedValueOnce({...live(1),version:'4'});
 fireEvent.click(screen.getByText('modules.confirm.read_only'));await screen.findByText('modules.conflictReload');
 await waitFor(()=>expect(api.getCompanyModules).toHaveBeenCalledTimes(2));await screen.findByText('modules.names.jobs');
 expect(screen.queryByText('modules.confirm.read_only')).toBeNull();expect(api.applyCompanyModules).toHaveBeenCalledTimes(1);
 expect(api.previewCompanyModules).toHaveBeenCalledTimes(1);
});
it('ignores an application response after its company page was unmounted',async()=>{
 operational();let resolve;api.applyCompanyModules.mockReturnValue(new Promise(done=>{resolve=done;}));
 const page=await prepare();reason('Reviewed plan');fireEvent.click(screen.getByText('modules.confirm.read_only'));page.unmount();
 await act(async()=>resolve({...live(1),version:'4',operation_id:'done'}));
 expect(refreshCapabilities).not.toHaveBeenCalled();expect(api.getCompanyModuleEvents).toHaveBeenCalledTimes(1);
});

it('refuses to confirm a preview for a different state, version or company',async()=>{
 operational();render(<ModulesPage/>);const toggle=await screen.findByRole('switch');
 const plan={company_id:1,version:'3',can_apply:true,impact:[{module:'jobs',from:'enabled',to:'disabled'}]};
 for(const invalid of [{company_id:2},{version:'4'},{impact:[{...plan.impact[0],to:'read_only'}]}]){
  api.previewCompanyModules.mockResolvedValueOnce({...plan,...invalid});fireEvent.click(toggle);
  await screen.findByRole('alert');expect(screen.queryByRole('dialog')).toBeNull();
 }
 expect(api.applyCompanyModules).not.toHaveBeenCalled();
});
it('keeps the previous state when the server rejects the change',async()=>{
 operational();api.applyCompanyModules.mockRejectedValueOnce(Object.assign(new Error('denied'),{code:'FORBIDDEN'}));
 await prepare();reason('Test');fireEvent.click(screen.getByText('modules.confirm.read_only'));
 await screen.findByRole('alert');expect(screen.queryByText('modules.applied')).toBeNull();
 expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true');
 expect(screen.getByText('modules.setReadOnly')).toBeTruthy();
 expect(refreshCapabilities).toHaveBeenCalledTimes(1);
});
it('keeps multi-module plans separate from the direct switch',async()=>{
 operational();
 const data=live(1);data.modules.push({code:'real_estate',available:true,dependencies:['core'],state:'enabled'});
 api.getCompanyModules.mockResolvedValueOnce(data);
 render(<ModulesPage/>);fireEvent.click(await screen.findByText('modules.startBatch'));
 expect(screen.queryByRole('switch')).toBeNull();
 for(const code of ['jobs','real_estate'])fireEvent.change(screen.getByLabelText('modules.proposedState modules.names.'+code),{target:{value:'disabled'}});
 fireEvent.click(screen.getByText('modules.preview'));
 await screen.findByText('modules.apply');
 expect(screen.getAllByText('modules.disabledImpact')).toHaveLength(2);
 expect(api.previewCompanyModules).toHaveBeenCalledWith('1',{expected_version:'3',changes:[{module:'jobs',state:'disabled'},{module:'real_estate',state:'disabled'}]});
 fireEvent.click(screen.getByText('buttons.cancel'));fireEvent.click(screen.getByText('modules.stopBatch'));
 fireEvent.click(screen.getByRole('switch',{name:'modules.names.real_estate'}));
 await screen.findByText('modules.confirm.disabled');
 expect(api.previewCompanyModules.mock.calls.at(-1)[1].changes).toEqual([{module:'real_estate',state:'disabled'}]);
 expect(api.applyCompanyModules).not.toHaveBeenCalled();
});

it('reloads a stale preview without applying or keeping the old dialog',async()=>{
 operational();
 api.previewCompanyModules.mockRejectedValueOnce(Object.assign(new Error('stale'),{code:'MODULE_VERSION_CONFLICT'}));
 render(<ModulesPage/>);
 fireEvent.click(await screen.findByRole('switch'));
 await screen.findByText('modules.conflictReload');
 await screen.findByRole('switch');
 expect(api.getCompanyModules).toHaveBeenCalledTimes(2);
 expect(api.applyCompanyModules).not.toHaveBeenCalled();
 expect(screen.queryByRole('dialog')).toBeNull();
 expect(refreshCapabilities).toHaveBeenCalledTimes(1);
});

it('requires a new confirmation to restore write access from read-only mode',async()=>{
 operational();
 const data=live(1);data.modules[1].state='read_only';api.getCompanyModules.mockResolvedValueOnce(data);
 api.previewCompanyModules.mockResolvedValueOnce({company_id:1,version:'3',can_apply:true,impact:[{module:'jobs',from:'read_only',to:'enabled'}]});
 render(<ModulesPage/>);
 fireEvent.click(await screen.findByText('modules.allowChanges'));
 const confirm=await screen.findByRole('button',{name:'modules.confirm.enabled'});
 expect(confirm.disabled).toBe(true);
 reason('Ripristino scrittura');fireEvent.click(confirm);
 await screen.findByText('modules.applied');
 expect(api.applyCompanyModules.mock.calls[0][1].changes).toEqual([{module:'jobs',state:'enabled'}]);
 expect(screen.getByText('modules.setReadOnly')).toBeTruthy();
});

it('associates the live read-only badge with the switch and both available actions', async () => {
  const data = live(1);
  data.modules[1].state = 'read_only';
  api.getCompanyModules.mockResolvedValueOnce(data);
  render(<ModulesPage />);
  const jobs = within(await screen.findByRole('region', { name: 'modules.names.jobs' }));
  const toggle = jobs.getByRole('switch', { name: 'modules.names.jobs' });
  const badge = jobs.getByText('modules.states.read_only');
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  for (const action of [toggle, jobs.getByRole('button', { name: 'modules.allowChanges' })]) {
    expect(action.getAttribute('aria-haspopup')).toBe('dialog');
    expect(document.getElementById(action.getAttribute('aria-describedby')).contains(badge)).toBe(true);
  }
  expect(api.previewCompanyModules).not.toHaveBeenCalled();
});

it('shows a clear empty module list and a separate empty audit history', async () => {
  api.getCompanyModules.mockResolvedValueOnce({ ...live(1), modules: [] });
  render(<ModulesPage />);
  expect(await screen.findByText('modules.empty')).toBeTruthy();
  const history = screen.getByRole('region', { name: 'modules.history' });
  expect(within(history).getByText('modules.emptyHistory')).toBeTruthy();
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.queryByText('modules.startBatch')).toBeNull();
});

it('shows previous and new modes with the reason and timestamp of an initial system event', async () => {
  api.getCompanyModuleEvents.mockResolvedValueOnce({
    company_id: 1, next_cursor: null, events: [{
      id: 'init', module_code: 'jobs', previous_state: null, new_state: 'enabled',
      created_at: '2026-09-29T10:00:00Z', actor_user_id: null, reason: 'legacy_compatibility',
    }],
  });
  render(<ModulesPage />);
  const history = within(await screen.findByRole('region', { name: 'modules.history' }));
  expect(history.getByText('modules.notConfigured')).toBeTruthy();
  expect(history.getByText('modules.states.enabled')).toBeTruthy();
  expect(history.getByText('modules.systemActor')).toBeTruthy();
  expect(history.getByText('modules.legacyReason')).toBeTruthy();
  expect(history.getByRole('listitem').querySelector('time').dateTime).toBe('2026-09-29T10:00:00Z');
});
