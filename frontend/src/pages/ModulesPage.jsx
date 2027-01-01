import {useEffect,useId,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {api,getActiveCompanyId,getRole} from '../services/api.js';
import {useCompanyCapabilities} from '../modules/CompanyCapabilities.jsx';
import {getErrorMessage} from '../utils/errorMessages.js';
import AppIcon from '../components/AppIcon.jsx';
import StudioBadge from '../components/studio/StudioBadge.jsx';
import StudioButton from '../components/studio/StudioButton.jsx';
import StudioCard from '../components/studio/StudioCard.jsx';
import StudioField from '../components/studio/StudioField.jsx';
import StudioModal from '../components/studio/StudioModal.jsx';
import { AdminHeader, AdminNotice } from '../components/studio/StudioAdmin.jsx';
import { ThemeSwitch } from '../components/studio/StudioAppearance.jsx';
import '../styles/studio-modules.css';

const moduleIcons = {
  core: 'notebook', jobs: 'briefcase', real_estate: 'buildings', wealth: 'vault',
  investments: 'chart-line-up', market_data: 'chart-bar', crypto_sync: 'arrows-clockwise', api_excel: 'file-xls',
};

const badgeStyle = {
  enabled: { tone: 'success', icon: 'check-circle' },
  read_only: { tone: 'warning', icon: 'eye' },
  disabled: { tone: 'neutral', icon: 'x-circle' },
};

function ModuleStatus({ module, stateName, id }) {
  const { t } = useTranslation();
  if (!module.available) return <StudioBadge id={id} icon="clock">{t('modules.unavailable')}</StudioBadge>;
  if (module.code === 'core') return <StudioBadge id={id} tone="brand" icon="lock-key">{t('modules.alwaysActive')}</StudioBadge>;
  return <StudioBadge id={id} {...badgeStyle[module.state]}>{stateName(module.state)}</StudioBadge>;
}

function ModuleChange({ from, to }) {
  const { t } = useTranslation();
  return <span className="studio-module-change">
    <span className="sr-only">{t('modules.transition', { from, to })}</span>
    <span aria-hidden="true">{from}</span><AppIcon name="arrow-right" size={17} />
    <strong aria-hidden="true">{to}</strong>
  </span>;
}

export default function ModulesPage({moduleFeedback}) {
  const {t}=useTranslation();
  const capabilities=useCompanyCapabilities();
  const initialCompany=String(getActiveCompanyId() || '');
  const superadmin=getRole()==='super_admin';
  const [company,setCompany]=useState(initialCompany),[companies,setCompanies]=useState([]);
  const [snapshot,setSnapshot]=useState(null),[events,setEvents]=useState([]),[cursor,setCursor]=useState(null);
  const [draft,setDraft]=useState({}),[preview,setPreview]=useState(null);
  const [reason,setReason]=useState(''),[reloadNotice,setReloadNotice]=useState('');
  const [batch,setBatch]=useState(false);
  const localFeedback=useState(null);
  const [success,setSuccess]=moduleFeedback??localFeedback;
  const [applyBusy,setApplyBusy]=useState(false);
  const applyLock=useRef(false);
  const [error,setError]=useState(''),[historyError,setHistoryError]=useState('');
  const [loading,setLoading]=useState(true),[historyBusy,setHistoryBusy]=useState(false),[previewBusy,setPreviewBusy]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const generation=useRef(0),previewGeneration=useRef(0),historyLock=useRef(false),previewLock=useRef(false);
  const moduleName=code=>t(`modules.names.${code}`);
  const stateName=state=>state == null ? t('modules.notConfigured') : t(`modules.states.${state}`);
  const formatDate=date=>new Date(date).toLocaleString(undefined,{timeZone:'Europe/Rome'});

  useEffect(()=>{
    let active=true;
    if (superadmin) api.getCompanies().then(list=>{if(active)setCompanies(list);}).catch(err=>{if(active)setError(getErrorMessage(t,err));});
    return ()=>{active=false;};
  },[superadmin]);
  useEffect(()=>{
    const current=++generation.current;
    ++previewGeneration.current;
    historyLock.current=false;previewLock.current=false;
    setBatch(false);setReason('');setSnapshot(null);setEvents([]);setCursor(null);setDraft({});setPreview(null);
    setError('');setHistoryError('');setLoading(true);setHistoryBusy(false);setPreviewBusy(false);
    if(!company){setLoading(false);return;}
    const load=async()=>{
      const results=await Promise.allSettled([api.getCompanyModules(company),api.getCompanyModuleEvents(company)]);
      if(current!==generation.current)return;
      if(results[0].status==='fulfilled'){
        const data=results[0].value;
        if(String(data.company_id)!==company){setError(t('errors.SERVER_ERROR'));setLoading(false);return;}
        setSnapshot(data);
      } else setError(getErrorMessage(t,results[0].reason));
      if(results[1].status==='fulfilled'){
        if(String(results[1].value.company_id)===company){setEvents(results[1].value.events);setCursor(results[1].value.next_cursor);}
        else setHistoryError(t('errors.SERVER_ERROR'));
      } else setHistoryError(getErrorMessage(t,results[1].reason));
      setLoading(false);
    };
    load();
    return ()=>{if(generation.current===current)++generation.current;++previewGeneration.current;};
  },[company,refresh]);

  const cancelPreview=()=>{
    if(applyLock.current)return;
    ++previewGeneration.current;
    previewLock.current=false;
    setPreviewBusy(false);
    setPreview(null);
    setReason('');
  };
  const handleFailure=err=>{
    if(err.code==='MODULE_VERSION_CONFLICT'){
      if(company===String(getActiveCompanyId()))capabilities.refresh();
      setReloadNotice(t('modules.conflictReload'));
      setRefresh(value=>value+1);
    } else setError(getErrorMessage(t,err));
    if(err.code==='FORBIDDEN')capabilities.refresh();
  };
  const simulate=async changes=>{
    if(!superadmin||!snapshot||!changes.length||previewLock.current||applyLock.current||historyLock.current)return;
    const context=generation.current,current=++previewGeneration.current;
    const isCurrent=()=>context===generation.current&&current===previewGeneration.current;
    const plan={company,version:snapshot.version,changes};
    previewLock.current=true;
    setSuccess(null);setError('');setReloadNotice('');setReason('');
    setPreview({plan});setPreviewBusy(true);
    try {
      const result=await api.previewCompanyModules(company,{expected_version:plan.version,changes});
      if(!isCurrent())return;
      if(String(result.company_id)!==company || result.version!==plan.version ||
         !Array.isArray(result.impact) || result.impact.length!==changes.length ||
         !changes.every(change=>result.impact.some(item=>item.module===change.module && item.to===change.state &&
           item.from===snapshot.modules.find(module=>module.code===change.module)?.state))){
        throw new Error(t('errors.SERVER_ERROR'));
      }
      setPreview({...result,plan});
    } catch(err) {
      if(isCurrent()){setPreview(null);handleFailure(err);}
    } finally {
      if(isCurrent()){previewLock.current=false;setPreviewBusy(false);}
    }
  };
  const apply=async()=>{
    if(!readyToApply || !reasonValid || applyLock.current)return;
    const context=generation.current,target=company,plan=preview.plan;
    applyLock.current=true;setApplyBusy(true);
    try {
      const result=await api.applyCompanyModules(target,{expected_version:plan.version,changes:plan.changes,reason:reason.trim()});
      if(context!==generation.current)return;
      if(String(result.company_id)!==target || typeof result.version!=='string' || !Array.isArray(result.modules) ||
         !plan.changes.every(change=>result.modules.some(item=>item.code===change.module&&item.state===change.state))){
        throw new Error(t('errors.SERVER_ERROR'));
      }
      setPreview(null);setReason('');setBatch(false);setDraft({});
      setSnapshot(result);
      setSuccess({company:target,version:result.version,applied:Boolean(result.operation_id),changes:plan.changes});
      if(target===String(getActiveCompanyId()))capabilities.refresh();
      try {
        const history=await api.getCompanyModuleEvents(target);
        if(context!==generation.current)return;
        if(String(history.company_id)!==target)throw new Error(t('errors.SERVER_ERROR'));
        setEvents(history.events);setCursor(history.next_cursor);setHistoryError('');
      } catch(err){if(context===generation.current)setHistoryError(getErrorMessage(t,err));}
    } catch(err){
      if(context!==generation.current)return;
      setPreview(null);setReason('');handleFailure(err);
    } finally {applyLock.current=false;if(context===generation.current)setApplyBusy(false);}
  };
  const loadMore=async()=>{
    if(!cursor||historyLock.current||applyLock.current||preview)return;
    const current=generation.current;
    historyLock.current=true;setHistoryBusy(true);setHistoryError('');
    try {
      const result=await api.getCompanyModuleEvents(company,cursor);
      if(current!==generation.current)return;
      if(String(result.company_id)!==company)throw new Error(t('errors.SERVER_ERROR'));
      setEvents(previous=>[...previous,...result.events.filter(event=>!previous.some(old=>old.id===event.id))]);setCursor(result.next_cursor);
    } catch(err) {if(current===generation.current)setHistoryError(getErrorMessage(t,err));}
    finally {if(current===generation.current){historyLock.current=false;setHistoryBusy(false);}}
  };
  const editable=module=>module.available&&module.code!=='core';
  const changes=snapshot?.modules.filter(module=>editable(module)&&draft[module.code]&&draft[module.code]!==module.state)
    .map(module=>({module:module.code,state:draft[module.code]})) || [];
  const reasonValid=reason.trim().length>0 && reason.trim().length<=1000;
  const readyToApply=superadmin && snapshot?.enforcement_ready===true && preview?.can_apply===true && !previewBusy &&
    preview.plan.company===company && preview.plan.version===snapshot.version;
  const targetName=companies.find(item=>String(item.id)===company)?.name || company;
  const locked=Boolean(preview)||applyBusy;
  const single=preview?.plan.changes.length===1 ? preview.plan.changes[0] : null;
  const title=single ? t(`modules.action.${single.state}`,{name:moduleName(single.module)}) : t('modules.previewTitle');
  const id = useId();
  const canBatch = superadmin && snapshot?.modules.filter(editable).length > 1;
  const hint = !snapshot?.enforcement_ready ? 'modules.preparationHint' :
    !superadmin ? 'modules.viewHint' : batch ? 'modules.previewHint' : 'modules.liveHint';
  return <div className="studio-core studio-surface studio-admin studio-modules">
    <AdminHeader icon="squares-four" title={t('modules.title')}>
      {superadmin && <StudioField as="select" className="studio-module-company" label={t('common.company')}
        value={company} disabled={locked}
        onChange={event => { setSuccess(null); setReloadNotice(''); setCompany(event.target.value); }}>
        {!company && <option value="">{t('modules.chooseCompany')}</option>}
        {company && !companies.some(item => String(item.id) === company) &&
          <option value={company}>{t('modules.currentCompany')}</option>}
        {companies.map(item => <option key={item.id} value={String(item.id)}>{item.name}</option>)}
      </StudioField>}
      <StudioButton loading={loading} icon="arrows-clockwise" disabled={locked}
        onClick={() => { setSuccess(null); setReloadNotice(''); setRefresh(value => value + 1); }}>
        {t('modules.refresh')}
      </StudioButton>
    </AdminHeader>
    {reloadNotice && <AdminNotice tone="warning">{reloadNotice}</AdminNotice>}
    {error && <AdminNotice tone="danger">{error}</AdminNotice>}
    {loading && <AdminNotice tone="info">{t('modules.loading')}</AdminNotice>}
    {snapshot && String(snapshot.company_id) === company && <>
      {superadmin && success?.company === company && success.version === snapshot.version &&
        <AdminNotice tone="success">
          <strong>{t(success.applied ? 'modules.applied' : 'modules.noChanges', { name: targetName })}</strong>
          {success.changes.map(change => <span className="studio-module-saved" key={change.module}>
            {moduleName(change.module)} · {stateName(change.state)}
          </span>)}
        </AdminNotice>}
      <AdminNotice tone="info" action={canBatch &&
        <StudioButton icon={batch ? 'x' : 'stack'} disabled={locked}
          onClick={() => { setBatch(!batch); setDraft({}); setSuccess(null); }}>
          {t(batch ? 'modules.stopBatch' : 'modules.startBatch')}
        </StudioButton>}>
        {t(hint)}
      </AdminNotice>
      {!snapshot.modules.length ? <StudioCard>
        <p className="studio-module-empty" role="status"><AppIcon name="squares-four" />{t('modules.empty')}</p>
      </StudioCard> : <div className="studio-module-grid">
        {snapshot.modules.map(module => {
          const canEdit = superadmin && editable(module);
          const on = module.state !== 'disabled';
          const stateId = id + '-state-' + module.code;
          const toggleTo = on ? 'disabled' : 'enabled';
          const propose = state => simulate([{ module: module.code, state }]);
          return <StudioCard key={module.code} className="studio-module-card"
            title={<span className="studio-admin-title">
              <AppIcon name={moduleIcons[module.code] || 'squares-four'} size={24} />{moduleName(module.code)}
            </span>}
            actions={canEdit && !batch &&
              <button type="button" className="studio-module-switch" role="switch" aria-checked={on}
                aria-label={moduleName(module.code)} aria-describedby={stateId} aria-haspopup="dialog"
                title={t(`modules.action.${toggleTo}`, { name: moduleName(module.code) })}
                disabled={locked || historyBusy} onClick={() => propose(toggleTo)}>
                <span aria-hidden="true" />
              </button>}>
            <ModuleStatus module={module} stateName={stateName} id={stateId} />
            <p>{t(`modules.description.${module.code}`)}</p>
            {module.dependencies.length > 0 && <p className="studio-module-deps">
              <AppIcon name="stack" size={17} /> {t('modules.dependencies')} · {module.dependencies.map(moduleName).join(', ')}
            </p>}
            {canEdit && (batch
              ? <StudioField as="select" label={t('modules.proposedState')} aria-describedby={stateId}
                  aria-label={`${t('modules.proposedState')} ${moduleName(module.code)}`}
                  value={draft[module.code] || module.state} disabled={locked}
                  onChange={event => setDraft({ ...draft, [module.code]: event.target.value })}>
                  {['enabled','read_only','disabled'].map(state =>
                    <option key={state} value={state}>{stateName(state)}</option>)}
                </StudioField>
              : <StudioButton icon={module.state === 'read_only' ? 'pencil-simple' : 'eye'}
                  aria-haspopup="dialog" aria-describedby={stateId} disabled={locked || historyBusy}
                  onClick={() => propose(module.state === 'read_only' ? 'enabled' : 'read_only')}>
                  {t(module.state === 'read_only' ? 'modules.allowChanges' : 'modules.setReadOnly')}
                </StudioButton>)}
          </StudioCard>;
        })}
      </div>}
      {superadmin && batch && <StudioCard className="studio-module-batch">
        <h2>{t('modules.previewTitle')}</h2>
        <StudioButton icon="eye" variant="primary" aria-haspopup="dialog"
          disabled={!changes.length || locked || historyBusy} onClick={() => simulate(changes)}>
          {t('modules.preview')}
        </StudioButton>
      </StudioCard>}
      {superadmin && preview && <StudioModal isOpen title={title} className="studio-module-dialog"
        closeLabel={t('pages.movements.closeDialog')} onClose={cancelPreview} dismissible={!applyBusy}
        actions={<>
          <StudioButton disabled={applyBusy} onClick={cancelPreview}>{t('buttons.cancel')}</StudioButton>
          {readyToApply && <StudioButton
            variant={preview.impact.some(item => item.to === 'disabled') ? 'danger' : 'primary'}
            icon="check-circle" disabled={!reasonValid} loading={applyBusy} onClick={apply}>
            {t(applyBusy ? 'modules.applying' : single ? `modules.confirm.${single.state}` : 'modules.apply')}
          </StudioButton>}
        </>}>
        <ThemeSwitch compact />
        <p className="studio-module-target"><AppIcon name="buildings" />{t('modules.applyTarget', { name: targetName })}</p>
        {previewBusy ? <p className="studio-status" role="status">{t('modules.loading')}</p> : <>
          {preview.impact.map(item => <section key={item.module} className="studio-module-impact">
            {!single && <h3>{moduleName(item.module)}</h3>}
            <ModuleChange from={stateName(item.from)} to={stateName(item.to)} />
            <dl>
              <div><dt>{t('modules.records')}</dt><dd>{item.records}</dd></div>
              <div><dt>{t('modules.movements')}</dt><dd>{item.linked_movements}</dd></div>
              <div><dt>{t('modules.recurring')}</dt><dd>{item.active_recurring}</dd></div>
            </dl>
            <p>{t(item.to === 'disabled' ? 'modules.disabledImpact' :
              item.to === 'read_only' ? 'modules.readOnlyImpact' : 'modules.enabledImpact')}</p>
          </section>)}
          {readyToApply
            ? <StudioField as="textarea" label={t('modules.reason')} hint={t('modules.applyHint')}
                required maxLength={1000} rows={3} value={reason} disabled={applyBusy}
                onChange={event => setReason(event.target.value)} />
            : <p className="studio-module-blocked" role="status"><AppIcon name="lock-key" />{t('modules.notApplied')}</p>}
        </>}
      </StudioModal>}
      <StudioCard className="studio-module-history"
        title={<span className="studio-admin-title"><AppIcon name="clock-counter-clockwise" />{t('modules.history')}</span>}>
        {historyError && <AdminNotice tone="danger">{historyError}</AdminNotice>}
        {!historyError && !events.length && <p className="studio-module-empty">{t('modules.emptyHistory')}</p>}
        {events.length > 0 && <ul>
          {events.map(event => <li key={event.id}>
            <strong><AppIcon name={moduleIcons[event.module_code] || 'squares-four'} />{moduleName(event.module_code)}</strong>
            <ModuleChange from={stateName(event.previous_state)} to={stateName(event.new_state)} />
            <time dateTime={event.created_at}>{formatDate(event.created_at)}</time>
            <p>{event.actor_user_id == null && event.reason === 'legacy_compatibility'
              ? t('modules.legacyReason') : event.reason}</p>
            <small>{event.actor_user_id == null ? t('modules.systemActor') :
              t('modules.actor', { id: event.actor_user_id })}</small>
          </li>)}
        </ul>}
        {cursor && <StudioButton icon="caret-down" loading={historyBusy} disabled={locked} onClick={loadMore}>
          {t('modules.moreHistory')}
        </StudioButton>}
      </StudioCard>
    </>}
  </div>;
}
