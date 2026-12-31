import Modal from '../Modal.jsx';

// The existing Modal continues to own the focus stack, Escape, overlay close
// and scroll lock. This wrapper only gives migrated content a Studio layout.
export default function StudioModal({
  title, description, actions, children, className = '', ...modalProps
}) {
  return <Modal {...modalProps} title={title} className={('studio-modal ' + className).trim()}>
    <header className="studio-modal__header">
      <h2>{title}</h2>
      {description && <p>{description}</p>}
    </header>
    <div className="studio-modal__body">{children}</div>
    {actions && <footer className="studio-modal__actions">{actions}</footer>}
  </Modal>;
}
