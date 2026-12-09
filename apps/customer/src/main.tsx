import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import './index.css';
import { fetchPlatformBranding } from './api/storefrontApi';
import { setAppIcons, setTabIcon } from './lib/installTarget';

// Remove service workers left by old builds, but keep the one that shows "order ready" notifications
// and the owner app's /owner/sw.js (staff "new order" alerts; it caches nothing)
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const r of registrations) {
      const script = (r.active || r.waiting || r.installing)?.scriptURL || '';
      if (!script.endsWith('/push-sw.js') && !script.endsWith('/owner/sw.js')) r.unregister();
    }
  });
  // The app's one worker: lets browsers offer "Install" and shows "order ready" notifications.
  // It caches nothing. Browsers only allow workers on https (and localhost).
  if (window.isSecureContext) {
    navigator.serviceWorker.register('/push-sw.js', { scope: '/' }).catch(() => undefined);
  }
}

// Fail-safe: if a rogue service worker served the customer page on admin or owner URLs, reload once.
// Shares index.html's one-shot flag, so the two together reload at most once per tab and never loop.
if (typeof window !== 'undefined') {
  const path = window.location.pathname;
  const key = 'iqr_wrong_app_reload';
  try {
    if (path.startsWith('/admin') || path.startsWith('/owner')) {
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        window.location.reload();
      }
    }
  } catch {
    // storage blocked: never reload blindly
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
