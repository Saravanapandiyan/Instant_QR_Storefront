import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

// Remove service workers left by old builds, but keep ours (sw.js: installable app + push notifications)
// and the customer site's /push-sw.js (its "order ready" alerts; it caches nothing)
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const r of registrations) {
      const script = (r.active || r.waiting || r.installing)?.scriptURL || '';
      const ours = script.endsWith(`${import.meta.env.BASE_URL}sw.js`);
      if (!ours && !script.endsWith('/push-sw.js')) r.unregister();
    }
  });
}

// Pre-hydrate dark/light theme & PWA status bar to prevent flash
try {
  const saved = localStorage.getItem('instant-qr-theme');
  const isDark = !saved || JSON.parse(saved).state?.theme !== 'light';
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (isDark) {
    document.documentElement.classList.add('dark');
    if (metaThemeColor) metaThemeColor.setAttribute('content', '#09090b');
  } else {
    document.documentElement.classList.remove('dark');
    if (metaThemeColor) metaThemeColor.setAttribute('content', '#ffffff');
  }
} catch {
  document.documentElement.classList.add('dark');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
