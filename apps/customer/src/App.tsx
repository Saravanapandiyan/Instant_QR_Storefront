import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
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

/**
 * A new storefront page for every QR code / branch link: React Router would otherwise reuse the same
 * page when moving from one storefront to another, keeping the old table number, category and location.
 */
function KeyedStorefront() {
  const { branchSlug, qrToken } = useParams<{ branchSlug?: string; qrToken?: string }>();
  return <StorefrontPage key={qrToken ? `s:${qrToken}` : `r:${branchSlug ?? ''}`} />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/r/:branchSlug" element={<KeyedStorefront />} />
      <Route path="/r/:branchSlug/help" element={<CustomerHelpPage />} />
      <Route path="/s/:qrToken" element={<KeyedStorefront />} />
      <Route path="/s/:qrToken/help" element={<CustomerHelpPage />} />
    </Routes>
  );
}
