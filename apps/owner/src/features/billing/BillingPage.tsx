import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Coins,
  Zap,
  Check,
  ArrowUpRight,
  RotateCw,
  History,
  AlertTriangle,
  Receipt,
  ChevronDown,
  Info,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { useBrandStore } from '../../store/useBrandStore';
import { useScope } from '../../hooks/useScope';
import { QUERY_KEYS } from '../../constants/query-keys';
import { apiClient } from '../../lib/api-client';
import { packsApi, type DynamicPack } from './api/packsApi';
import { creditsApi, type CreditBalanceInfo, type CreditLedgerEntry, type PurchasePackResponse } from './api/creditsApi';
import { CreditCheckoutModal } from './components/CreditCheckoutModal';
import { toast, SegmentedTabs } from '../../components/ui';

// Refined metadata for clean, professional cards
const PACK_DESCRIPTIONS: Record<string, string> = {
  STARTER: 'For small food stalls, cafés & pilot setups',
  GROWTH: 'For busy restaurants with steady daily orders',
  PRO: 'Best value for dine-in restaurants & busy kitchens',
  BUSINESS: 'For high meal rush & multi-counter operations',
  CHAIN: 'For multi-outlet franchises & restaurant chains',
};

const LEDGER_REASON_LABELS: Record<string, string> = {
  FREE_SIGNUP: '🎁 Signup Welcome Gift (100 Free Credits)',
  SIGNUP_BONUS: '🎁 Storefront Welcome Bonus',
  ORDER_CONFIRMED: '🛒 Order Confirmed & Deducted',
  PACK_PURCHASE: '⚡ Credit Pack Recharge',
  GRACE_RECOVERY: '🛡️ Grace Buffer Recovery',
  ADMIN_ADJUSTMENT: '🔧 System Adjustment',
};

function getLedgerReasonLabel(reason: string): string {
  return LEDGER_REASON_LABELS[reason] ?? reason;
}

// Short, plain names for the phone ledger rows
const LEDGER_SHORT_LABELS: Record<string, string> = {
  FREE_SIGNUP: 'Welcome gift',
  SIGNUP_BONUS: 'Welcome bonus',
  ORDER_CONFIRMED: 'Order confirmed',
  PACK_PURCHASE: 'Top-up',
  GRACE_RECOVERY: 'Backup orders repaid',
  ADMIN_ADJUSTMENT: 'Adjustment',
  REFUND: 'Refund',
};

function getCurrencySymbol(currency: string): string {
  switch (currency?.toUpperCase()) {
    case 'USD':
      return '$';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'AED':
      return 'AED ';
    case 'SGD':
      return 'S$';
    case 'AUD':
      return 'A$';
    case 'INR':
    default:
      return '₹';
  }
}

export const BillingPage: React.FC = () => {
  // The restaurant chosen in the top bar
  const { restaurant: selectedRestaurant, restaurantId, hasRestaurantChoice } = useScope();
  const plansRef = useRef<HTMLDivElement>(null);

  // URL-driven tabs: /billing/plans vs /billing/history
  const { tab } = useParams<{ tab?: string }>();
  const navigate = useNavigate();

  const activeMainTab: 'plans' | 'history' = tab === 'history' ? 'history' : 'plans';

  const handleSwitchTab = (newTab: 'plans' | 'history') => {
    navigate(`/billing/${newTab}`);
  };

  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [selectedPackForCheckout, setSelectedPackForCheckout] = useState<DynamicPack | null>(null);
  const [selectedPackId, setSelectedPackId] = useState<string | null>(null);
  const [ledgerFilter, setLedgerFilter] = useState<'ALL' | 'ORDER_CONFIRMED' | 'PACK_PURCHASE' | 'SIGNUP_BONUS'>('ALL');

  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isVerifyingSession, setIsVerifyingSession] = useState(false);
  const verifiedSessionRef = useRef<string | null>(null);

  const targetRestId = restaurantId || undefined;

  // 0. Fetch platform currency from Admin Site Branding settings
  const { data: brandingConfig } = useQuery({
    queryKey: ['public-branding'],
    queryFn: () => apiClient.get<{ defaultCurrency?: string }>('/platform/branding'),
  });
  const currency = (brandingConfig?.defaultCurrency || 'INR').toUpperCase();
  const symbol = getCurrencySymbol(currency);

  // 1. Fetch active credit packs strictly from Admin/API (with automatic retry)
  const {
    data: packs = [],
    isLoading: isPacksLoading,
    refetch: refetchPacks,
  } = useQuery({
    queryKey: ['billing-active-packs'],
    queryFn: async () => {
      const activePacks = await packsApi.getActivePacks();
      return Array.isArray(activePacks) ? activePacks.filter((p) => p.code !== 'FREE') : [];
    },
    retry: 3,
    retryDelay: 800,
  });

  // 2. Fetch live credit balance (with automatic retry)
  const {
    data: fetchedBalanceInfo,
    isLoading: isBalanceLoading,
    refetch: refetchBalance,
  } = useQuery({
    queryKey: ['billing-balance', targetRestId],
    enabled: Boolean(targetRestId),
    queryFn: () => creditsApi.getBalance(targetRestId!),
    retry: 3,
    retryDelay: 800,
  });

  // 3. Fetch transaction ledger (with automatic retry)
  const {
    data: ledgerRes,
    refetch: refetchLedger,
  } = useQuery({
    queryKey: ['billing-ledger', targetRestId],
    enabled: Boolean(targetRestId),
    queryFn: () => creditsApi.getLedger(targetRestId!, 50, 1),
    retry: 3,
    retryDelay: 800,
  });

  const ledgerEntries: CreditLedgerEntry[] = ledgerRes?.entries || [];
  const isLoading = isPacksLoading || (Boolean(targetRestId) && isBalanceLoading);

  // Optimistic fallback for balanceInfo until query resolves
  const enableGraceCredits = useBrandStore((state) => state.enableGraceCredits);

  const balanceInfo: CreditBalanceInfo | null = useMemo(() => {
    if (fetchedBalanceInfo) return fetchedBalanceInfo;
    if (!selectedRestaurant) return null;
    const bal = selectedRestaurant.creditBalance ?? 100;
    const isGraceMode = enableGraceCredits && bal < 0;
    return {
      restaurantId: selectedRestaurant.id,
      restaurantName: selectedRestaurant.name,
      creditBalance: bal,
      enableGraceCredits,
      isGraceMode,
      graceOrdersUsed: isGraceMode ? Math.abs(bal) : 0,
      graceOrdersRemaining: enableGraceCredits
        ? isGraceMode
          ? Math.max(0, 20 + bal)
          : 20
        : 0,
      isExhausted: enableGraceCredits ? bal <= -20 : bal <= 0,
      isLowCredit: bal < 20 && bal > 0,
    };
  }, [fetchedBalanceInfo, selectedRestaurant, enableGraceCredits]);

  const effectiveGraceEnabled = balanceInfo?.enableGraceCredits ?? enableGraceCredits;

  const loadData = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setIsRefreshing(true);
      try {
        await Promise.all([
          refetchPacks(),
          targetRestId ? refetchBalance() : Promise.resolve(),
          targetRestId ? refetchLedger() : Promise.resolve(),
        ]);
      } finally {
        setIsRefreshing(false);
      }
    },
    [refetchPacks, refetchBalance, refetchLedger, targetRestId],
  );

  // Handle return from Stripe Checkout (success verification or cancel notice)
  useEffect(() => {
    const sessionId = searchParams.get('session_id');
    const isSuccess = searchParams.get('success') === 'true';
    const isCanceled = searchParams.get('canceled') === 'true';

    if (isCanceled) {
      toast.error('Credit recharge payment was canceled.');
      searchParams.delete('canceled');
      setSearchParams(searchParams, { replace: true });
      return;
    }

    if (sessionId && isSuccess && !isVerifyingSession && verifiedSessionRef.current !== sessionId) {
      verifiedSessionRef.current = sessionId;
      setIsVerifyingSession(true);
      creditsApi
        .verifySession(sessionId)
        .then(async (res) => {
          toast.success(`🎉 Payment verified! +${res.creditsAdded.toLocaleString()} credits added!`);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: QUERY_KEYS.restaurants.all }),
            queryClient.invalidateQueries({ queryKey: ['billing-balance'] }),
            queryClient.invalidateQueries({ queryKey: ['billing-ledger'] }),
          ]);
        })
        .catch((err) => {
          console.error('Failed to verify Stripe session:', err);
          toast.error(err?.response?.data?.message || err?.message || 'Failed to verify Stripe payment.');
        })
        .finally(() => {
          setIsVerifyingSession(false);
          searchParams.delete('session_id');
          searchParams.delete('success');
          setSearchParams(searchParams, { replace: true });
        });
    }
  }, [searchParams]);

  const handleCheckoutSuccess = (res: PurchasePackResponse) => {
    toast.success(`+${res.creditsAdded.toLocaleString()} credits added to ${selectedRestaurant?.name || 'storefront'}!`);
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.restaurants.all });
    loadData(true);
  };

  const filteredEntries = ledgerEntries.filter((entry) => {
    if (ledgerFilter === 'ALL') return true;
    if (ledgerFilter === 'ORDER_CONFIRMED') return entry.reason === 'ORDER_CONFIRMED';
    if (ledgerFilter === 'PACK_PURCHASE') return entry.reason === 'PACK_PURCHASE';
    if (ledgerFilter === 'SIGNUP_BONUS') return entry.reason === 'SIGNUP_BONUS' || entry.reason === 'FREE_SIGNUP';
    return true;
  });


  const visiblePacks = packs;

  // "Top up" jumps to the plans, even from the History tab
  const handleTopUp = () => {
    if (activeMainTab !== 'plans') handleSwitchTab('plans');
    window.setTimeout(() => plansRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const ledgerFilters: { id: typeof ledgerFilter; label: string }[] = [
    { id: 'ALL', label: 'All' },
    { id: 'ORDER_CONFIRMED', label: 'Orders (-1)' },
    { id: 'PACK_PURCHASE', label: 'Top-ups (+)' },
    { id: 'SIGNUP_BONUS', label: 'Bonuses' },
  ];

  const formatWhen = (iso: string, withYear = true) => {
    const d = new Date(iso);
    return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) })}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };

  const balance = balanceInfo?.creditBalance ?? 0;
  const balanceColor =
    balance < 0 ? 'text-rose-600 dark:text-rose-400' : balance < 20 ? 'text-amber-600 dark:text-amber-400' : 'text-text';

  return (
    <DashboardLayout>
      <div className="space-y-4 md:space-y-6 max-w-6xl mx-auto pb-16">
        {/* Header (tablet / desktop; the top bar shows the title on phones) */}
        <div className="hidden md:flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-text tracking-tight flex items-center gap-2">
              <Coins className="w-6 h-6 text-primary shrink-0" />
              <span>Plans & Order Credits</span>
            </h1>
            <p className="text-xs text-muted mt-0.5">
              No monthly fee. 1 confirmed order uses 1 credit.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={isRefreshing}
            className="p-1.5 rounded-lg border border-border bg-surface text-muted hover:text-text hover:bg-surface-2 transition-colors cursor-pointer shrink-0"
            title="Refresh"
            aria-label="Refresh"
          >
            <RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Balance summary: always first */}
        {balanceInfo ? (
          <section aria-label="Credit balance" className="p-4 sm:p-5 rounded-2xl bg-surface border border-border shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-muted uppercase tracking-wider truncate">
                  Credits left{hasRestaurantChoice && balanceInfo.restaurantName ? ` · ${balanceInfo.restaurantName}` : ''}
                </div>
                <div className={`text-3xl font-bold tracking-tight leading-tight ${balanceColor}`}>
                  {balance.toLocaleString()}
                </div>
                <div className="text-xs text-muted">≈ {Math.max(0, balance).toLocaleString()} orders</div>
              </div>
              <button
                type="button"
                onClick={handleTopUp}
                className="min-h-11 px-4 rounded-xl text-sm font-semibold bg-primary hover:bg-primary-hover text-on-primary shadow-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
              >
                <Zap className="w-4 h-4 shrink-0" />
                <span>Top up</span>
              </button>
            </div>

            {balanceInfo.isExhausted ? (
              <p className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-start gap-2 text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>
                  Out of credits: new orders are paused until you top up.
                  {effectiveGraceEnabled && ' The 20 backup orders used come off your next top-up.'}
                </span>
              </p>
            ) : effectiveGraceEnabled && balanceInfo.isGraceMode ? (
              <p className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 flex items-start gap-2 text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  Using backup orders: {balanceInfo.graceOrdersRemaining} of 20 left. The {balanceInfo.graceOrdersUsed} used come off your next top-up.
                </span>
              </p>
            ) : (
              <p className="text-xs text-muted pt-2.5 border-t border-border/60">
                {effectiveGraceEnabled
                  ? `If you run out, ${balanceInfo.graceOrdersRemaining} backup orders keep you open.`
                  : 'New orders pause when credits reach 0.'}
              </p>
            )}
          </section>
        ) : (
          <div className="h-32 rounded-2xl bg-surface border border-border animate-pulse" />
        )}

        {/* Tabs: phones */}
        <SegmentedTabs
          ariaLabel="Billing tabs"
          active={activeMainTab}
          onChange={handleSwitchTab}
          stretch
          className="md:hidden"
          tabs={[
            { id: 'plans', label: 'Top up' },
            { id: 'history', label: 'History' },
          ]}
        />

        {/* Tabs: tablet / desktop */}
        <div className="hidden md:block border-b border-border">
          <nav className="flex items-center gap-8 -mb-px" aria-label="Billing Tabs">
            {([
              { id: 'plans', label: 'Credit Plans', icon: <Zap className="w-4 h-4 shrink-0" /> },
              { id: 'history', label: 'Credit History', icon: <History className="w-4 h-4 shrink-0" /> },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSwitchTab(t.id)}
                aria-current={activeMainTab === t.id ? 'page' : undefined}
                className={`flex items-center gap-2 py-3 text-sm font-semibold transition-all cursor-pointer border-b-2 whitespace-nowrap ${
                  activeMainTab === t.id
                    ? 'border-primary text-primary font-bold'
                    : 'border-transparent text-muted hover:text-text hover:border-border'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </nav>
        </div>

        {/* ========================================================================= */}
        {/* TOP UP: CREDIT PLANS                                                      */}
        {/* ========================================================================= */}
        {activeMainTab === 'plans' && (
          <div ref={plansRef} className="space-y-3 md:space-y-4 scroll-mt-20 animate-in fade-in duration-150">
            {isLoading && visiblePacks.length === 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4">
                {[1, 2, 3].map((idx) => (
                  <div key={idx} className="h-36 md:h-72 rounded-2xl bg-surface border border-border animate-pulse" />
                ))}
              </div>
            ) : visiblePacks.length === 0 ? (
              <div className="p-8 rounded-2xl bg-surface border border-border text-center space-y-2">
                <Coins className="w-7 h-7 mx-auto text-muted" />
                <h3 className="text-sm font-bold text-text">No plans available yet</h3>
                <p className="text-xs text-muted max-w-md mx-auto">
                  Plans appear here as soon as they are published.
                </p>
              </div>
            ) : (
              <div
                className={`grid gap-3 md:gap-4 ${
                  visiblePacks.length === 2
                    ? 'grid-cols-1 md:grid-cols-2 max-w-3xl mx-auto'
                    : visiblePacks.length === 3
                    ? 'grid-cols-1 md:grid-cols-3'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                }`}
              >
                {visiblePacks.map((pack) => {
                  const isPro = pack.code === 'PRO';
                  const isHighlighted = selectedPackId ? selectedPackId === pack.id : isPro;
                  const price =
                    currency === 'USD'
                      ? Number(pack.priceUsd || pack.priceInr)
                      : Number(pack.priceInr || pack.priceUsd);
                  const totalCredits = pack.ordersCount + (pack.bonusCredits || 0);
                  const costPerOrder = totalCredits > 0 ? (price / totalCredits).toFixed(2) : '0.00';
                  const tagline = PACK_DESCRIPTIONS[pack.code] || 'Prepaid credit pack';

                  return (
                    <div
                      key={pack.id}
                      onClick={() => setSelectedPackId(pack.id)}
                      className={`p-4 md:p-5 rounded-2xl bg-surface border flex flex-col gap-3 transition-all duration-200 cursor-pointer ${
                        isHighlighted
                          ? 'border-primary ring-2 ring-primary/30 shadow-sm'
                          : 'border-border hover:border-primary/40 shadow-2xs'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="text-base font-bold text-text tracking-tight">{pack.name}</h3>
                            {isPro && (
                              <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold whitespace-nowrap">
                                Most popular
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-text mt-0.5">
                            <strong>{totalCredits.toLocaleString()}</strong> orders
                          </p>
                          {pack.bonusCredits > 0 && (
                            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                              incl. +{pack.bonusCredits.toLocaleString()} bonus
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-2xl font-bold tracking-tight text-text leading-tight">
                            {symbol}{price}
                          </div>
                          <div className="text-xs text-muted whitespace-nowrap">
                            {symbol}{costPerOrder} per order
                          </div>
                        </div>
                      </div>

                      {/* Details only where there is room */}
                      <div className="hidden md:block space-y-2 text-xs pt-3 border-t border-border/60 flex-1">
                        <p className="text-muted leading-relaxed">{tagline}</p>
                        <div className="flex items-center gap-2 text-text">
                          <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span>
                            <strong>{pack.ordersCount.toLocaleString()}</strong> order credits
                            {pack.bonusCredits > 0 && ` + ${pack.bonusCredits.toLocaleString()} bonus`}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPackId(pack.id);
                          setSelectedPackForCheckout(pack);
                        }}
                        className={`w-full min-h-11 md:min-h-0 py-2.5 px-3 rounded-xl text-sm md:text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 ${
                          isHighlighted
                            ? 'bg-primary hover:bg-primary-hover text-on-primary shadow-xs'
                            : 'bg-surface-2 hover:bg-surface-3 text-text border border-border'
                        }`}
                      >
                        <span>Choose {pack.name} ({symbol}{price})</span>
                        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {visiblePacks.length > 0 && (
              <p className="text-xs text-muted flex items-start gap-1.5 md:justify-center">
                <Check className="w-3.5 h-3.5 text-primary shrink-0 mt-px" />
                <span>All plans: every feature included, one-time payment, credits never expire.</span>
              </p>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* HISTORY                                                                   */}
        {/* ========================================================================= */}
        {activeMainTab === 'history' && (
          <div className="space-y-3 md:space-y-4 animate-in fade-in duration-150">
            <details className="group rounded-xl bg-surface border border-border">
              <summary className="min-h-11 px-3.5 flex items-center gap-2 text-sm font-semibold text-text cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <Info className="w-4 h-4 text-primary shrink-0" />
                <span className="flex-1">How credits work</span>
                <ChevronDown className="w-4 h-4 text-muted shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <ul className="pr-3.5 pl-8 pb-3 space-y-1 text-xs text-muted list-disc">
                <li>1 confirmed order uses 1 credit.</li>
                <li>
                  {effectiveGraceEnabled
                    ? 'If you run out, 20 backup orders keep you open; they come off your next top-up.'
                    : 'New orders pause when credits reach 0. Top up any time.'}
                </li>
                <li>Credits never expire.</li>
              </ul>
            </details>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 md:gap-3">
              <h2 className="text-sm md:text-base font-bold text-text tracking-tight flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-primary shrink-0" />
                <span>Transactions</span>
              </h2>

              {/* Filters: scroll sideways inside their own row, never the page */}
              <div
                role="group"
                aria-label="Filter transactions"
                className="flex items-center gap-1.5 overflow-x-auto scrollbar-none max-w-full text-xs"
              >
                {ledgerFilters.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setLedgerFilter(f.id)}
                    aria-pressed={ledgerFilter === f.id}
                    className={`shrink-0 min-h-9 md:min-h-8 px-3 rounded-full border font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      ledgerFilter === f.id
                        ? 'bg-primary-soft text-primary-soft-text border-primary/30 font-semibold'
                        : 'bg-surface text-muted border-border hover:text-text'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-surface border border-border rounded-xl overflow-hidden shadow-2xs">
              {filteredEntries.length === 0 ? (
                <div className="p-8 text-center text-muted text-xs">
                  <Receipt className="w-6 h-6 mx-auto mb-1.5 opacity-40" />
                  <span>No transactions for this filter.</span>
                </div>
              ) : (
                <>
                  {/* Phones: compact rows */}
                  <ul className="md:hidden divide-y divide-border/60">
                    {filteredEntries.map((entry) => {
                      const isPositive = entry.delta > 0;
                      return (
                        <li key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-text truncate">
                              {LEDGER_SHORT_LABELS[entry.reason] ?? getLedgerReasonLabel(entry.reason)}
                            </div>
                            <div className="text-[11px] text-muted">{formatWhen(entry.createdAt, false)}</div>
                          </div>
                          <div className="text-right shrink-0">
                            <div
                              className={`text-sm font-bold ${
                                isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {isPositive ? `+${entry.delta}` : entry.delta}
                            </div>
                            <div className="text-[11px] text-muted">Bal {entry.balanceAfter.toLocaleString()}</div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {/* Tablet / desktop table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border bg-surface-2/50 text-muted uppercase font-semibold text-[10px] tracking-wider">
                        <tr>
                          <th className="py-2.5 px-3.5 whitespace-nowrap">Date & Time</th>
                          <th className="py-2.5 px-3.5">Activity</th>
                          <th className="py-2.5 px-3.5 text-center whitespace-nowrap">Change</th>
                          <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Balance After</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {filteredEntries.map((entry) => {
                          const isPositive = entry.delta > 0;
                          return (
                            <tr key={entry.id} className="hover:bg-surface-2/30 transition-colors">
                              <td className="py-2.5 px-3.5 text-muted whitespace-nowrap">{formatWhen(entry.createdAt)}</td>
                              <td className="py-2.5 px-3.5">
                                <span className="font-medium text-text">{getLedgerReasonLabel(entry.reason)}</span>
                              </td>
                              <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold ${
                                    isPositive
                                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                      : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {isPositive ? `+${entry.delta}` : entry.delta}
                                </span>
                              </td>
                              <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-text whitespace-nowrap">
                                {entry.balanceAfter.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Credit Pack Checkout Modal */}
      {selectedPackForCheckout && (
        <CreditCheckoutModal
          isOpen={!!selectedPackForCheckout}
          onClose={() => setSelectedPackForCheckout(null)}
          pack={selectedPackForCheckout}
          restaurantId={selectedRestaurant?.id || ''}
          restaurantName={selectedRestaurant?.name || 'Restaurant'}
          currency={currency}
          onSuccess={handleCheckoutSuccess}
        />
      )}
    </DashboardLayout>
  );
};
