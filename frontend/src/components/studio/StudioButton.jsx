import { forwardRef } from 'react';
import AppIcon from '../AppIcon.jsx';

const variants = new Set(['primary', 'secondary', 'quiet', 'danger']);

const StudioButton = forwardRef(function StudioButton({
  children, variant = 'secondary', icon, loading = false, disabled = false,
  className = '', type = 'button', ...props
}, ref) {
  const tone = variants.has(variant) ? variant : 'secondary';
  return <button {...props} ref={ref} type={type}
    className={('studio-button studio-button--' + tone + ' ' + className).trim()}
    disabled={disabled || loading} aria-busy={loading || undefined}>
    {(loading || icon) && <AppIcon name={loading ? 'spinner-gap' : icon} size={22} className={loading ? 'studio-spinner' : ''} />}
    {children !== undefined && children !== null && children !== false && <span>{children}</span>}
  </button>;
});

export default StudioButton;
