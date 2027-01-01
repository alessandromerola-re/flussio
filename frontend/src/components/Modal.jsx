import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import AppIcon from './AppIcon.jsx';

const modalStack = [];
let savedBodyOverflow = '';

const canReceiveFocus = (element) => !element.matches(':disabled, input[type="hidden"]')
  && !element.closest('[hidden], [inert], [aria-hidden="true"]')
  && element.checkVisibility?.({ visibilityProperty: true }) !== false;

const focusableElements = (root) => [...root.querySelectorAll(
  'button, input, select, textarea, a[href], summary, [tabindex]'
)].filter((element) => element.tabIndex >= 0 && canReceiveFocus(element));

function restoreFocus(previous, top) {
  if (!previous?.isConnected || (top && !top.contains(previous))) return;
  const peer = previous.dataset?.focusPeer;
  if (!peer || canReceiveFocus(previous)) {
    previous.focus?.();
    if (!peer || document.activeElement === previous) return;
  }

  // A responsive layout can hide the opener without unmounting it. Only
  // controls with an explicit counterpart in the same scope opt in.
  const scope = previous.closest('[data-focus-scope]');
  for (const candidate of scope?.querySelectorAll('[data-focus-peer]') ?? []) {
    if (candidate === previous || candidate.dataset.focusPeer !== peer) continue;
    if ((top && !top.contains(candidate)) || !canReceiveFocus(candidate)) continue;
    candidate.focus();
    if (document.activeElement === candidate) return;
  }
}

function focusDialog(dialog) {
  if (!dialog.contains(document.activeElement)) (focusableElements(dialog)[0] || dialog).focus();
}

const Modal = ({
  isOpen, onClose, children, className = '', title = 'Finestra di dialogo',
  closeOnOverlay = true, dismissible = true, closeLabel, overlayClassName = '', returnFocusRef,
}) => {
  const { t, i18n } = useTranslation();
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  const dismissibleRef = useRef(dismissible);
  const titleId = useId();
  closeRef.current = onClose;
  dismissibleRef.current = dismissible;

  useEffect(() => {
    if (!isOpen) return undefined;
    const dialog = dialogRef.current;
    // An async opener may have lost focus when it was disabled during loading.
    const entry = { dialog, previousFocus: returnFocusRef?.current ?? document.activeElement };
    modalStack.push(entry);
    if (modalStack.length === 1) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    // Move focus before hiding its old container, without leaving a pending frame.
    focusDialog(dialog);
    modalStack.slice(0, -1).forEach((item) => {
      if (!item.dialog.contains(dialog)) item.dialog.setAttribute('aria-hidden', 'true');
    });

    const onKeyDown = (event) => {
      if (modalStack.at(-1) !== entry) return;
      if (event.key === 'Escape' && dismissibleRef.current) {
        event.preventDefault();
        closeRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusableElements(dialog);
      const edge = event.shiftKey ? items[0] : items.at(-1);
      if (!items.includes(document.activeElement) || document.activeElement === edge) {
        event.preventDefault();
        const target = event.shiftKey ? items.at(-1) : items[0];
        (target || dialog).focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const index = modalStack.indexOf(entry);
      if (index < 0) return;
      const above = modalStack[index + 1];
      modalStack.splice(index, 1);
      if (above) {
        // A parent closed first. Keep focus in its child and pass on the opener.
        above.previousFocus = entry.previousFocus;
        return;
      }
      const top = modalStack.at(-1)?.dialog;
      top?.removeAttribute('aria-hidden');
      if (!top) document.body.style.overflow = savedBodyOverflow;
      restoreFocus(entry.previousFocus, top);
      if (top?.isConnected) focusDialog(top);
    };
  }, [isOpen, returnFocusRef]);

  if (!isOpen) return null;
  const dismissLabel = closeLabel || (i18n?.isInitialized ? t('pages.movements.closeDialog') : 'Chiudi finestra');
  return (
    <div className={('modal ' + overlayClassName).trim()} onMouseDown={(event) => {
      if (event.target === event.currentTarget && closeOnOverlay && dismissible && modalStack.at(-1)?.dialog === dialogRef.current) onClose?.();
    }}>
      <div ref={dialogRef} tabIndex={-1} className={`modal-content ${className}`.trim()} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <span id={titleId} className="sr-only">{title}</span>
        <button type="button" className="modal-close" aria-label={dismissLabel} onClick={onClose} disabled={!dismissible}>
          <AppIcon name="close" />
        </button>
        {children}
      </div>
    </div>
  );
};

export default Modal;
