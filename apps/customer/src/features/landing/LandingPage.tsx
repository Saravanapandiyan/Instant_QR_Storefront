import { useState } from 'react';
import {
  QrCode,
  UtensilsCrossed,
  Smartphone,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { QRScannerModal } from './QRScannerModal.tsx';

export function LandingPage() {
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-zinc-900 selection:bg-orange-500 selection:text-white font-sans flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-xl border-b border-zinc-200/80 px-4 sm:px-8 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl overflow-hidden shadow-sm border border-zinc-200 shrink-0 bg-white p-1.5 flex items-center justify-center">
            <img
              src="/qr-mark.svg"
              alt="InstaDine"
              className="w-full h-full object-contain"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
          <div>
            <span className="font-black text-lg tracking-tight text-zinc-900 block leading-none">
              InstaDine
            </span>
            <span className="text-[11px] text-zinc-500 font-medium tracking-wide uppercase">
              QR Menu &amp; Ordering
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsScannerOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-orange-600 hover:bg-orange-500 text-white shadow-sm shadow-orange-600/20 transition-all hover:scale-[1.02] active:scale-[0.98]"
        >
          <QrCode className="w-3.5 h-3.5" />
          <span>Scan QR Code</span>
        </button>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="relative overflow-hidden bg-gradient-to-b from-orange-50/70 via-white to-slate-50 pt-16 pb-20 sm:pt-24 sm:pb-24 px-4 sm:px-6 border-b border-zinc-200/70">
          <div className="max-w-4xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-orange-200 text-zinc-700 text-xs font-semibold mb-6 shadow-xs">
              <Sparkles className="w-3.5 h-3.5 text-orange-500" />
              <span>Instant Digital Menu • Zero App Downloads</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-black text-zinc-900 tracking-tight leading-[1.12] max-w-3xl mx-auto mb-5">
              Scan Your Table QR Code to{' '}
              <span className="bg-gradient-to-r from-orange-600 to-amber-500 bg-clip-text text-transparent">
                Browse &amp; Order
              </span>
            </h1>

            <p className="text-sm sm:text-base lg:text-lg text-zinc-600 max-w-2xl mx-auto mb-9 leading-relaxed">
              Point your phone camera at the QR code on your table to open the restaurant&apos;s menu, customize your dishes, and place your order in seconds.
            </p>

            <div className="flex items-center justify-center mb-12">
              <button
                type="button"
                onClick={() => setIsScannerOpen(true)}
                className="px-7 py-3.5 rounded-xl text-sm font-bold bg-gradient-to-r from-orange-600 to-amber-500 hover:from-orange-500 hover:to-amber-500 text-white shadow-lg shadow-orange-500/20 transition-all inline-flex items-center justify-center gap-2.5 hover:scale-[1.02] active:scale-[0.98]"
              >
                <QrCode className="w-4 h-4" />
                <span>Scan Restaurant QR Code</span>
              </button>
            </div>

            {/* Diner Highlights */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl mx-auto">
              <div className="bg-white border border-zinc-200/90 rounded-2xl p-4 text-center shadow-xs">
                <span className="text-xl font-black text-zinc-900 block">&lt; 1s</span>
                <span className="text-xs text-zinc-500 font-medium">Instant Menu Load</span>
              </div>
              <div className="bg-white border border-zinc-200/90 rounded-2xl p-4 text-center shadow-xs">
                <span className="text-xl font-black text-orange-600 block">No App</span>
                <span className="text-xs text-zinc-500 font-medium">Works in Any Browser</span>
              </div>
              <div className="bg-white border border-zinc-200/90 rounded-2xl p-4 text-center shadow-xs">
                <span className="text-xl font-black text-emerald-600 block">Live</span>
                <span className="text-xs text-zinc-500 font-medium">Real-Time Order Updates</span>
              </div>
            </div>
          </div>
        </section>

        {/* Simple Customer Flow */}
        <section className="py-16 sm:py-20 px-4 sm:px-8 max-w-6xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-600 bg-orange-50 border border-orange-200 px-3 py-1 rounded-full inline-block">
              Simple Dining Flow
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-zinc-900 tracking-tight">
              How Ordering Works
            </h2>
            <p className="text-sm text-zinc-600">
              From scanning at your table to enjoying your meal, everything happens right on your phone.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="p-6 bg-white border border-zinc-200 rounded-2xl space-y-3 shadow-xs">
              <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                <QrCode className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-zinc-900">1. Scan Table QR</h3>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Scan the QR code placed on your table or counter to open the restaurant menu directly.
              </p>
            </div>

            <div className="p-6 bg-white border border-zinc-200 rounded-2xl space-y-3 shadow-xs">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <UtensilsCrossed className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-zinc-900">2. Browse &amp; Customize</h3>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Explore dish photos, dietary tags, spice levels, and add-ons to build your order.
              </p>
            </div>

            <div className="p-6 bg-white border border-zinc-200 rounded-2xl space-y-3 shadow-xs">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Smartphone className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-zinc-900">3. Place Your Order</h3>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Choose dine-in or takeaway and submit your order in one tap to receive your order number.
              </p>
            </div>

            <div className="p-6 bg-white border border-zinc-200 rounded-2xl space-y-3 shadow-xs">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-zinc-900">4. Track Live Status</h3>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Follow your order status in real time until it is freshly prepared and ready for you.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-200 bg-white py-8 px-4 sm:px-8 text-xs text-zinc-500">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-white border border-zinc-200 p-1 flex items-center justify-center">
              <img src="/qr-mark.svg" alt="InstaDine" className="w-full h-full object-contain" />
            </div>
            <span className="font-bold text-sm text-zinc-900">InstaDine</span>
          </div>
          <span>&copy; {new Date().getFullYear()} InstaDine. Contactless QR Menu &amp; Ordering.</span>
        </div>
      </footer>

      <QRScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
      />
    </div>
  );
}
