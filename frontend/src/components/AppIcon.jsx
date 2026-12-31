import { studioIcons } from '../icons/studio/icons.jsx';

// Keep existing call sites stable while exposing the official names to new UI.
export const appIconAliases = Object.freeze({
  attachment: 'paperclip',
  dashboard: 'squares-four',
  movements: 'notebook',
  rentals: 'buildings',
  registry: 'address-book',
  reports: 'chart-bar',
  recurring: 'arrows-clockwise',
  users: 'users-three',
  settings: 'gear-six',
  roadmap: 'map-trifold',
  menu: 'list',
  close: 'x',
  logout: 'sign-out',
  chevron: 'caret-down',
  calendar: 'calendar-dots',
});

export function resolveAppIconName(name) {
  const resolved = Object.hasOwn(appIconAliases, name) ? appIconAliases[name] : name;
  return Object.hasOwn(studioIcons, resolved) ? resolved : 'list';
}

const AppIcon = ({ name, size = 20, className = '' }) => {
  const resolved = resolveAppIconName(name);
  return (
    <svg aria-hidden="true" focusable="false" className={('app-icon ' + className).trim()}
      width={size} height={size} viewBox="0 0 256 256" fill="currentColor"
      data-icon={resolved}>
      {studioIcons[resolved]}
    </svg>
  );
};

export default AppIcon;
