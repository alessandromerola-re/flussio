import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { bootstrapPublicBrandingIcons } from './services/publicBranding.js';
import './i18n/index.js';
import './styles/index.css';
import './styles/studio-tokens.css';
import './styles/studio-legacy.css';
import './styles/studio-shell.css';
import './styles/studio-components.css';
import './styles/studio-core.css';

const renderApp = () => {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <BrowserRouter>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </BrowserRouter>
    </React.StrictMode>
  );
};

bootstrapPublicBrandingIcons().finally(renderApp);
