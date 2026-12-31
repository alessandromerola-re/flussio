import { forwardRef, useId } from 'react';

const StudioField = forwardRef(function StudioField({
  as = 'input', label, hint, error, id, className = '', children,
  'aria-describedby': describedBy, 'aria-invalid': invalid, ...props
}, ref) {
  const generated = useId();
  const controlId = id || 'studio-field-' + generated;
  const Control = ['input', 'select', 'textarea'].includes(as) ? as : 'input';
  const descriptions = [describedBy, hint && controlId + '-hint', error && controlId + '-error'].filter(Boolean).join(' ');
  return <div className={('studio-field ' + className).trim()}>
    {label && <label className="studio-field__label" htmlFor={controlId}>{label}</label>}
    <Control {...props} ref={ref} id={controlId} className="studio-field__control"
      aria-invalid={error ? true : invalid} aria-describedby={descriptions || undefined}>
      {Control === 'input' ? undefined : children}
    </Control>
    {hint && <p className="studio-field__hint" id={controlId + '-hint'}>{hint}</p>}
    {error && <p className="studio-field__error" id={controlId + '-error'}>{error}</p>}
  </div>;
});

export default StudioField;
