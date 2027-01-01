import AppIcon from '../AppIcon.jsx';

const icons = { info: 'info', success: 'check-circle', warning: 'warning', danger: 'warning' };

export default function StudioNotice({ tone = 'info', action, children, role, icon }) {
  const urgent = tone === 'warning' || tone === 'danger';
  return <div className={'studio-notice studio-notice--' + tone}
    role={role ?? (urgent ? 'alert' : 'status')}>
    <AppIcon name={icon || icons[tone]} size={22} />
    <div className="studio-notice__message">{children}</div>
    {action && <div className="studio-notice__action">{action}</div>}
  </div>;
}
