import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Coins,
  Sparkles,
  Zap,
  ShieldAlert,
  ShieldCheck,
  Check,
  ArrowUpRight,
  RotateCw,
  History,
  AlertTriangle,
  Receipt,
  Building2,
  TrendingUp,
  Store,
  Crown,
  Layers,
  CheckCircle2,
  ArrowRight,
  CreditCard,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { useBrandStore } from '../../store/useBrandStore';
import { useRestaurants } from '../restaurants/hooks/useRestaurants';
import { useActiveStore } from '../../store/useActiveStore';
import { QUERY_KEYS } from '../../constants/query-keys';
import { apiClient } from '../../lib/api-client';
import { packsApi, type DynamicPack } from './api/packsApi';
import { creditsApi, type CreditBalanceInfo, type CreditLedgerEntry, type PurchasePackResponse } from './api/creditsApi';
import { CreditCheckoutModal } from './components/CreditCheckoutModal';
import { toast } from '../../components/ui';

// Refined metadata for clean, professional cards
const PACK_DESCRIPTIONS: Record<string, string> = {
  STARTER: 'For small food stalls, cafés & pilot setups',
  GROWTH: 'For active daily counters & takeaway joints',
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
  const { restaurants = [] } = useRestaurants();
  const activeRestaurantId = useActiveStore((state) => state.activeRestaurantId);
  const setActiveRestaurantId = useActiveStore((state) => state.setActiveRestaurantId);

  // Selected restaurant
  const selectedRestaurant = useMemo(() => {
    return (
      restaurants.find((r) => r.id === activeRestaurantId) ||
      restaurants[0] ||
      null
    );
  }, [restaurants, activeRestaurantId]);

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

  const targetRestId = selectedRestaurant?.id || restaurants[0]?.id;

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

  useEffect(() => {
    if (restaurants.length > 0 && !activeRestaurantId) {
      setActiveRestaurantId(restaurants[0].id);
    }
  }, [restaurants.length, activeRestaurantId]);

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

  const displayPacks = packs;
  const visiblePacks = displayPacks;

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-6xl mx-auto pb-16">
        {/* Top Header & Store Controls */}
        <div className="flex items-start sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-text tracking-tight flex items-center gap-2">
              <Coins className="w-5 h-5 sm:w-6 sm:h-6 text-primary shrink-0" />
              <span>Plans & Order Credits</span>
            </h1>
            <p className="text-xs text-muted mt-0.5">
              Zero monthly subscription fees. Pay only per confirmed order (1 order = 1 credit).
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Restaurant Selector */}
            {restaurants.length > 1 && (
              <div className="relative">
                <select
                  value={selectedRestaurant?.id || ''}
                  onChange={(e) => setActiveRestaurantId(e.target.value)}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium bg-surface border border-border text-text appearance-none pr-7 cursor-pointer hover:bg-surface-2 transition-colors max-w-[130px] sm:max-w-none truncate"
                >
                  {restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <Building2 className="w-3 h-3 text-muted absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}

            {/* Refresh */}
            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={isRefreshing}
              className="p-1.5 rounded-lg border border-border bg-surface text-muted hover:text-text hover:bg-surface-2 transition-colors cursor-pointer shrink-0"
              title="Refresh"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Standard Web Underline Tab Navigation */}
        <div className="border-b border-border overflow-x-auto scrollbar-none">
          <nav className="flex items-center gap-4 sm:gap-8 -mb-px min-w-max" aria-label="Billing Tabs">
            <button
              type="button"
              onClick={() => handleSwitchTab('plans')}
              className={`group relative flex items-center gap-1.5 sm:gap-2 py-3 text-xs sm:text-sm font-semibold transition-all cursor-pointer border-b-2 whitespace-nowrap shrink-0 ${
                activeMainTab === 'plans'
                  ? 'border-primary text-primary font-bold'
                  : 'border-transparent text-muted hover:text-text hover:border-border'
              }`}
            >
              <Sparkles
                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                  activeMainTab === 'plans' ? 'text-primary' : 'text-muted group-hover:text-text'
                }`}
              />
              <span className="sm:hidden">Plans</span>
              <span className="hidden sm:inline">Credit Plans</span>
              <span
                className={`px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                  activeMainTab === 'plans'
                    ? 'bg-primary/10 text-primary'
                    : 'bg-surface-2 text-muted'
                }`}
              >
                {displayPacks.length} <span className="hidden sm:inline">{displayPacks.length === 1 ? 'Pack' : 'Packs'}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchTab('history')}
              className={`group relative flex items-center gap-1.5 sm:gap-2 py-3 text-xs sm:text-sm font-semibold transition-all cursor-pointer border-b-2 whitespace-nowrap shrink-0 ${
                activeMainTab === 'history'
                  ? 'border-primary text-primary font-bold'
                  : 'border-transparent text-muted hover:text-text hover:border-border'
              }`}
            >
              <History
                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                  activeMainTab === 'history' ? 'text-primary' : 'text-muted group-hover:text-text'
                }`}
              />
              <span className="sm:hidden">Credits & History</span>
              <span className="hidden sm:inline">Remaining Credits & History</span>
              {balanceInfo && (
                <span
                  className={`px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                    activeMainTab === 'history'
                      ? 'bg-primary/10 text-primary'
                      : 'bg-surface-2 text-muted group-hover:text-text'
                  }`}
                >
                  {balanceInfo.creditBalance.toLocaleString()} <span className="hidden sm:inline">Credits</span>
                </span>
              )}
            </button>
          </nav>
        </div>

        {/* ========================================================================= */}
        {/* TAB 1: CREDIT PLANS & PRICING                                             */}
        {/* ========================================================================= */}
        {activeMainTab === 'plans' && (
          <div className="space-y-5 animate-in fade-in duration-150">
            {/* Quick Strip Summary */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div>
                <h2 className="text-base font-bold text-text tracking-tight">
                  Choose a Prepaid Credit Pack
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  All platform features &amp; pages are unlocked for every recharged account. Credits never expire.
                </p>
              </div>
            </div>

            {/* Clean Professional Cards Grid or Empty State */}
            {isLoading && displayPacks.length === 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-80 rounded-2xl bg-surface border border-border animate-pulse p-5"
                  />
                ))}
              </div>
            ) : visiblePacks.length === 0 ? (
              <div className="p-10 rounded-2xl bg-surface border border-border text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-surface-2 border border-border text-muted flex items-center justify-center mx-auto">
                  <Coins className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-text">No Credit Plans Available</h3>
                  <p className="text-xs text-muted mt-1 max-w-md mx-auto">
                    There are currently no active credit plans configured in the Admin panel.
                    Once plans are published by the administrator, they will appear here automatically.
                  </p>
                </div>
              </div>
            ) : (
            <div
              className={`grid gap-4 ${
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
                    className={`relative p-5 rounded-2xl bg-surface border flex flex-col justify-between transition-all duration-200 cursor-pointer ${
                      isHighlighted
                        ? 'border-primary ring-2 ring-primary/30 shadow-sm'
                        : 'border-border hover:border-primary/40 shadow-2xs'
                    }`}
                  >
                    {/* Most Popular Badge */}
                    {isPro && (
                      <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold tracking-wide shadow-xs whitespace-nowrap">
                        Most Popular
                      </div>
                    )}

                    <div className="space-y-4">
                      {/* Header */}
                      <div>
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-bold text-text tracking-tight">
                            {pack.name.toLowerCase().includes('pack') ? pack.name : `${pack.name} Pack`}
                          </h3>
                          <span className="text-[10px] font-semibold text-muted font-mono uppercase bg-surface-2 px-1.5 py-0.5 rounded">
                            {pack.code}
                          </span>
                        </div>
                        <p className="text-xs text-muted mt-1 leading-relaxed">
                          {tagline}
                        </p>
                      </div>

                      {/* Price & Effective Rate */}
                      <div className="pt-1 pb-1">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-3xl font-bold tracking-tight text-text">
                            {symbol}{price}
                          </span>
                          <span className="text-xs text-muted font-medium">one-time</span>
                        </div>
                        <p className="text-[11px] text-muted font-medium mt-0.5">
                          Effective: ~{symbol}{costPerOrder} per confirmed order
                        </p>
                      </div>

                      {/* Order Allowance & Bonus */}
                      <div className="pt-3 pb-3 border-t border-b border-border/60 flex items-center justify-between text-xs">
                        <div>
                          <span className="text-muted block text-[11px]">Included Capacity:</span>
                          <span className="font-bold text-text text-sm">
                            {totalCredits.toLocaleString()} Orders
                          </span>
                        </div>
                        {pack.bonusCredits > 0 ? (
                          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md">
                            +{pack.bonusCredits.toLocaleString()} Bonus Free
                          </span>
                        ) : (
                          <span className="text-[11px] text-muted">Credits roll over</span>
                        )}
                      </div>

                      {/* Credits Breakdown */}
                      <div className="space-y-2 text-xs pt-1">
                        <div className="flex items-center gap-2 text-text">
                          <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span>
                            <strong>{pack.ordersCount.toLocaleString()}</strong> Base Order Credits
                          </span>
                        </div>
                        {pack.bonusCredits > 0 && (
                          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-medium">
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              +{pack.bonusCredits.toLocaleString()} Bonus Credits Included
                            </span>
                          </div>
                        )}
                        <div className="flex items-center gap-2 text-text">
                          <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span>All platform pages &amp; features included</span>
                        </div>
                        <div className="flex items-center gap-2 text-text">
                          <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span>Never expires • Infinite rollover</span>
                        </div>
                      </div>
                    </div>

                    {/* Clean CTA Button */}
                    <div className="pt-4 mt-4 border-t border-border/60">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPackId(pack.id);
                          setSelectedPackForCheckout(pack);
                        }}
                        className={`w-full py-2.5 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 ${
                          isHighlighted
                            ? 'bg-primary hover:bg-primary-hover text-on-primary shadow-xs'
                            : 'bg-surface-2 hover:bg-surface-3 text-text border border-border'
                        }`}
                      >
                        <span>Choose {pack.name} ({symbol}{price})</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            )}

            {/* Quick Link to Tab 2 */}
            <div className="p-4 rounded-xl bg-surface border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 text-xs text-muted">
              <span>Need to check past order deductions or balance logs?</span>
              <button
                type="button"
                onClick={() => handleSwitchTab('history')}
                className="font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <span>View Balance & Usage History</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: REMAINING CREDITS & USAGE HISTORY                                  */}
        {/* ========================================================================= */}
        {activeMainTab === 'history' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* Live Balance & Grace Buffer Overview Card */}
            {balanceInfo ? (
              <div className="p-4 sm:p-5 rounded-2xl bg-surface border border-border shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <Coins className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[11px] font-semibold text-muted uppercase tracking-wider block truncate">
                        {balanceInfo.restaurantName} • Live Available Balance
                      </span>
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 mt-0.5">
                        <span
                          className={`text-2xl sm:text-3xl font-bold tracking-tight ${
                            balanceInfo.creditBalance < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : balanceInfo.creditBalance < 20
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-text'
                          }`}
                        >
                          {balanceInfo.creditBalance.toLocaleString()} Credits Remaining
                        </span>
                        <span className="text-xs text-muted whitespace-nowrap">
                          (~{Math.max(0, balanceInfo.creditBalance)} orders ready to confirm)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSwitchTab('plans')}
                      className="w-full sm:w-auto justify-center px-4 py-2 rounded-xl text-xs font-semibold bg-primary hover:bg-primary-hover text-on-primary shadow-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                    >
                      <Zap className="w-3.5 h-3.5 shrink-0" />
                      <span>Top Up Credits</span>
                    </button>
                  </div>
                </div>

                {/* 3 Metric Chips: Balance, Grace Used, Remaining */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-border/60 text-xs">
                  <div className="p-3 rounded-xl bg-surface-2/60 border border-border/80">
                    <span className="text-muted block text-[11px]">Deduction Rule</span>
                    <span className="font-semibold text-text mt-0.5 block">
                      1 Confirmed Order = 1 Credit
                    </span>
                  </div>

                  {effectiveGraceEnabled ? (
                    <div className="p-3 rounded-xl bg-surface-2/60 border border-border/80">
                      <span className="text-muted block text-[11px]">Emergency Buffer</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{balanceInfo.graceOrdersRemaining}/20 Grace Orders Left</span>
                      </span>
                      <span className="text-[10px] text-muted mt-0.5 block">
                        Used grace credits deduct on recharge
                      </span>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-surface-2/60 border border-border/80">
                      <span className="text-muted block text-[11px]">Order Cutoff</span>
                      <span className="font-semibold text-text mt-0.5 flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                        <span>Pauses at 0 Credits</span>
                      </span>
                      <span className="text-[10px] text-muted mt-0.5 block">
                        Top up anytime to keep orders live
                      </span>
                    </div>
                  )}

                  <div className="p-3 rounded-xl bg-surface-2/60 border border-border/80">
                    <span className="text-muted block text-[11px]">Credit Expiration</span>
                    <span className="font-semibold text-text mt-0.5 block">
                      Never Expires • Infinite Rollover
                    </span>
                  </div>
                </div>

                {/* Warnings if low or exhausted */}
                {balanceInfo.isExhausted ? (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-center gap-2 text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>
                      {effectiveGraceEnabled
                        ? 'Credit balance exhausted. New orders cannot be accepted until topped up (the 20 used grace credits will be automatically deducted once you recharge).'
                        : 'Credit balance exhausted. New orders cannot be accepted until you top up credits.'}
                    </span>
                  </div>
                ) : effectiveGraceEnabled && balanceInfo.isGraceMode ? (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 flex items-center gap-2 text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>
                      Grace buffer active: {balanceInfo.graceOrdersRemaining}/20 emergency orders remaining before auto-cutoff. Any grace credits used ({balanceInfo.graceOrdersUsed}) will be deducted once you recharge.
                    </span>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="p-5 rounded-2xl bg-surface border border-border animate-pulse flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-surface-2" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3 bg-surface-2 rounded-md w-36" />
                  <div className="h-6 bg-surface-2 rounded-md w-48" />
                </div>
              </div>
            )}

            {/* Append-Only Transaction Ledger History */}
            <div className="space-y-3">
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-text tracking-tight flex items-center gap-1.5">
                    <Receipt className="w-4 h-4 text-primary shrink-0" />
                    <span className="sm:hidden">Transaction Ledger</span>
                    <span className="hidden sm:inline">Transaction Ledger (Append-Only Audit Trail)</span>
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    Immutable log of all order credits deducted (-1) and recharge top-ups (+).
                  </p>
                </div>

                {/* Filter Tabs */}
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-surface-2 border border-border text-xs overflow-x-auto scrollbar-none w-fit max-w-full shrink-0">
                  <button
                    type="button"
                    onClick={() => setLedgerFilter('ALL')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      ledgerFilter === 'ALL'
                        ? 'bg-surface text-text shadow-2xs font-semibold'
                        : 'text-muted hover:text-text'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setLedgerFilter('ORDER_CONFIRMED')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      ledgerFilter === 'ORDER_CONFIRMED'
                        ? 'bg-surface text-text shadow-2xs font-semibold'
                        : 'text-muted hover:text-text'
                    }`}
                  >
                    Orders (-1)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLedgerFilter('PACK_PURCHASE')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      ledgerFilter === 'PACK_PURCHASE'
                        ? 'bg-surface text-text shadow-2xs font-semibold'
                        : 'text-muted hover:text-text'
                    }`}
                  >
                    Top-ups (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLedgerFilter('SIGNUP_BONUS')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      ledgerFilter === 'SIGNUP_BONUS'
                        ? 'bg-surface text-text shadow-2xs font-semibold'
                        : 'text-muted hover:text-text'
                    }`}
                  >
                    Bonuses
                  </button>
                </div>
              </div>

              {/* Ledger Table & Mobile Cards */}
              <div className="bg-surface border border-border rounded-xl overflow-hidden shadow-2xs">
                {filteredEntries.length === 0 ? (
                  <div className="p-8 text-center text-muted text-xs">
                    <Receipt className="w-6 h-6 mx-auto mb-1.5 opacity-40" />
                    <span>No transaction events found for this filter.</span>
                  </div>
                ) : (
                  <>
                    {/* Mobile Card List */}
                    <div className="md:hidden divide-y divide-border/50">
                      {filteredEntries.map((entry) => {
                        const isPositive = entry.delta > 0;
                        const createdDate = new Date(entry.createdAt);
                        return (
                          <div key={entry.id} className="p-3.5 space-y-1.5">
                            <div className="flex items-start justify-between gap-3">
                              <span className="font-medium text-text text-xs leading-snug">
                                {getLedgerReasonLabel(entry.reason)}
                              </span>
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold shrink-0 ${
                                  isPositive
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                    : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {isPositive ? `+${entry.delta}` : entry.delta}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                              <span>
                                {createdDate.toLocaleDateString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric',
                                })}{' '}
                                •{' '}
                                {createdDate.toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              <span className="shrink-0">
                                Bal:{' '}
                                <span className="font-mono font-semibold text-text">
                                  {entry.balanceAfter.toLocaleString()}
                                </span>
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop / Tablet Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-border bg-surface-2/50 text-muted uppercase font-semibold text-[10px] tracking-wider">
                          <tr>
                            <th className="py-2.5 px-3.5 whitespace-nowrap">Date & Time</th>
                            <th className="py-2.5 px-3.5">Reason / Activity</th>
                            <th className="py-2.5 px-3.5 text-center whitespace-nowrap">Change</th>
                            <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Balance After</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50">
                          {filteredEntries.map((entry) => {
                            const isPositive = entry.delta > 0;
                            const createdDate = new Date(entry.createdAt);
                            return (
                              <tr key={entry.id} className="hover:bg-surface-2/30 transition-colors">
                                <td className="py-2.5 px-3.5 text-muted whitespace-nowrap">
                                  {createdDate.toLocaleDateString([], {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                  })}{' '}
                                  <span className="opacity-75">
                                    {createdDate.toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3.5">
                                  <span className="font-medium text-text">
                                    {getLedgerReasonLabel(entry.reason)}
                                  </span>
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
