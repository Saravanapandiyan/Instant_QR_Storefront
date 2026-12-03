import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import './index.css';
import { fetchPlatformBranding } from './api/storefrontApi';
import { setAppIcons, setTabIcon } from './lib/installTarget';

// Remove service workers left by old builds, but keep the one that shows "order ready" notifications
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const r of registrations) {
      const script = (r.active || r.waiting || r.installing)?.scriptURL || '';
      if (!script.endsWith('/push-sw.js')) r.unregister();
    }
  });
  // The app's one worker: lets browsers offer "Install" and shows "order ready" notifications.
  // It caches nothing. Browsers only allow workers on https (and localhost).
  if (window.isSecureContext) {
    navigator.serviceWorker.register('/push-sw.js', { scope: '/' }).catch(() => undefined);
  }
}

// Fail-safe: If a rogue service worker served customer index.html on admin or owner URLs, redirect immediately
if (typeof window !== 'undefined') {
  const path = window.location.pathname;
  if (path.startsWith('/admin') || path.startsWith('/owner')) {
    window.location.reload();
  }
}

// The admin may have set the installed app's icon
fetchPlatformBranding()
  .then((b: any) => {
    setAppIcons(b?.appIcons?.customer ?? null);
    setTabIcon(b?.faviconUrl);
  })
  .catch(() => undefined);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
