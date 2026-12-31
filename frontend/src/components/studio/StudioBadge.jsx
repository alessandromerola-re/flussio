import AppIcon from '../AppIcon.jsx';

const tones = new Set(['neutral', 'brand', 'success', 'warning', 'danger', 'info']);

export default function StudioBadge({ children, tone = 'neutral', icon, className = '', ...props }) {
  return <span {...props} className={('studio-badge studio-badge--' + (tones.has(tone) ? tone : 'neutral') + ' ' + className).trim()}>
    {icon && <AppIcon name={icon} size={20} />}
    <span>{children}</span>
  </span>;
}
