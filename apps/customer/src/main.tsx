import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import './index.css';

// Remove service workers left by old builds, but keep the one that shows "order ready" notifications
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const r of registrations) {
      const script = (r.active || r.waiting || r.installing)?.scriptURL || '';
      if (!script.endsWith('/push-sw.js')) r.unregister();
    }
  });
}

// Fail-safe: If a rogue service worker served customer index.html on admin or owner URLs, redirect immediately
if (typeof window !== 'undefined') {
  const path = window.location.pathname;
  if (path.startsWith('/admin') || path.startsWith('/owner')) {
    window.location.reload();
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
