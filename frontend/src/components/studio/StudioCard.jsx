import { useId } from 'react';

export default function StudioCard({ as = 'section', title, description, actions, children, className = '', headingLevel = 2, ...props }) {
  const id = useId();
  const Element = ['section', 'article', 'div', 'aside'].includes(as) ? as : 'section';
  const Heading = 'h' + (Number.isInteger(headingLevel) && headingLevel >= 2 && headingLevel <= 6 ? headingLevel : 2);
  return <Element aria-labelledby={title ? id : undefined} {...props} className={('studio-card ' + className).trim()}>
    {(title || description || actions) && <div className="studio-card__header">
      <div>{title && <Heading id={id} className="studio-card__title">{title}</Heading>}{description && <p className="studio-card__description">{description}</p>}</div>
      {actions && <div className="studio-card__actions">{actions}</div>}
    </div>}
    <div className="studio-card__body">{children}</div>
  </Element>;
}
