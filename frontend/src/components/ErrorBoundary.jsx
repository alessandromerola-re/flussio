import React from 'react';
import { useTranslation } from 'react-i18next';
import AppIcon from './AppIcon.jsx';
import StudioButton from './studio/StudioButton.jsx';
import StudioCard from './studio/StudioCard.jsx';

const assetLoadFailure = /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|loading (?:css )?chunk \S+ failed|chunkloaderror|unable to preload css/i;

function RecoveryPage({ assetError }) {
  const { t } = useTranslation();
  return <main className="studio-surface studio-recovery">
    <StudioCard role="alert">
      <AppIcon name={assetError ? 'arrows-clockwise' : 'warning'} size={36} />
      <h1>{t(assetError ? 'errors.chunkTitle' : 'errors.uiTitle')}</h1>
      <p>{t(assetError ? 'errors.chunkBody' : 'errors.uiBody')}</p>
      <StudioButton variant="primary" icon="arrow-counter-clockwise" onClick={() => window.location.reload()}>
        {t('buttons.reloadPage')}
      </StudioButton>
    </StudioCard>
  </main>;
}

export default class ErrorBoundary extends React.Component {
  state = { hasError: false, assetError: false };

  static getDerivedStateFromError(error) {
    // Keep exception text and asset URLs out of the recovery screen.
    return { hasError: true, assetError: assetLoadFailure.test(error?.name) || assetLoadFailure.test(error?.message) };
  }

  render() {
    return this.state.hasError ? <RecoveryPage assetError={this.state.assetError} /> : this.props.children;
  }
}
