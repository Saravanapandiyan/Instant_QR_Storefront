import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { lastStorePath } from './lib/installTarget';
import { LandingPage } from './features/landing/LandingPage.tsx';
import { StorefrontPage } from './features/menu/StorefrontPage.tsx';
import { CustomerHelpPage } from './features/help/CustomerHelpPage.tsx';

/** The installed app starting at the home page goes back to the restaurant used last */
function Home() {
  const { search } = useLocation();
  const last = new URLSearchParams(search).get('source') === 'pwa' ? lastStorePath() : null;
  return last ? <Navigate to={`${last}?source=pwa`} replace /> : <LandingPage />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/r/:branchSlug" element={<StorefrontPage />} />
      <Route path="/r/:branchSlug/help" element={<CustomerHelpPage />} />
      <Route path="/s/:qrToken" element={<StorefrontPage />} />
      <Route path="/s/:qrToken/help" element={<CustomerHelpPage />} />
    </Routes>
  );
}
