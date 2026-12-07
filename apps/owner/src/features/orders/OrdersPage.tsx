import { useSoundMuted } from '../../hooks/useSoundMuted';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useUrlTab } from '../../hooks/useUrlTab';
import { getOwnerSocket, joinRoom } from '../../lib/socket';
import {
  ClipboardList,
  CheckCircle2,
  Clock,
  XCircle,
  ChefHat,
  ShoppingBag,
  Phone,
  RotateCw,
  DollarSign,
  AlertTriangle,
  User,
  Check,
  Banknote,
  Smartphone,
  Utensils,
  Bell,
  MessageSquare,
  LayoutGrid,
  List,
  FileText,
  X,
  Lock,
  Calendar,
  Printer,
  Volume2,
  VolumeX,
  Flame,
  Layers,
  ChevronDown,
} from 'lucide-react';
import { getMediaUrl, tableLabel } from '../../lib/utils';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { Button, DatePicker, SegmentedTabs, Sheet } from '../../components/ui';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useBranches } from '../branches/hooks/useBranches';
import { useScope } from '../../hooks/useScope';
import { ordersApi } from './api/ordersApi';
import type { Order, OrdersListResponse } from './api/ordersApi';
import { toast } from '../../components/ui';
import { useCurrencyStore } from '../../store/useCurrencyStore';
import { usePermissions } from '../../hooks/usePermissions';
import { ThermalReceiptModal } from './components/ThermalReceiptModal';
import { PrepTimeModal } from './components/PrepTimeModal';
import { acknowledgeOrderLocally } from './components/GlobalOrderAlertManager';
import { TableLiveView } from './components/TableLiveView';
import {
  startContinuousAlarm,
  stopContinuousAlarm,
  playOrderChimeOnce,
  setSoundMuted,
} from '../../lib/audioAlert';

type DatePreset = 'ALL' | 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM';

function formatLocalYMD(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDateRangeParams(
  preset: DatePreset,
  customStart: string,
  customEnd: string,
): { startDate?: string; endDate?: string } {
  if (preset === 'ALL') return {};

  const now = new Date();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (preset === 'TODAY') {
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return { startDate: startOfToday.toISOString(), endDate: endOfToday.toISOString() };
  }

  if (preset === 'YESTERDAY') {
    const startOfYesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0);
    const endOfYesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59, 999);
    return { startDate: startOfYesterday.toISOString(), endDate: endOfYesterday.toISOString() };
  }

  if (preset === 'THIS_WEEK') {
    // Monday start of current week
    const day = now.getDay();
    const diffToMonday = day === 0 ? 6 : day - 1;
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday, 0, 0, 0, 0);
    return { startDate: startOfWeek.toISOString(), endDate: endOfToday.toISOString() };
  }

  if (preset === 'THIS_MONTH') {
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return { startDate: startOfMonth.toISOString(), endDate: endOfToday.toISOString() };
  }

  // CUSTOM
  const result: { startDate?: string; endDate?: string } = {};
  if (customStart) {
    const s = new Date(`${customStart}T00:00:00`);
    if (!Number.isNaN(s.getTime())) result.startDate = s.toISOString();
  }
  if (customEnd) {
    const e = new Date(`${customEnd}T23:59:59.999`);
    if (!Number.isNaN(e.getTime())) result.endDate = e.toISOString();
  }
  return result;
}

const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'TODAY', label: 'Today' },
  { id: 'YESTERDAY', label: 'Yesterday' },
  { id: 'THIS_WEEK', label: 'This Week' },
  { id: 'THIS_MONTH', label: 'This Month' },
  { id: 'CUSTOM', label: 'Custom Range' },
  { id: 'ALL', label: 'All Time' },
];

export const OrdersPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { branches } = useBranches();
  const { formatPrice } = useCurrencyStore();
  const { can } = usePermissions();
  // Restaurant and outlet are chosen once in the top bar and shared by every page
  const {
    restaurants,
    restaurantId: selectedRestaurantId,
    branchId: selectedBranchId,
    branch: scopedBranch,
    outlets,
    isLoading: isScopeLoading,
    setRestaurantId,
    setBranchId,
  } = useScope();

  const todayYMD = useMemo(() => formatLocalYMD(new Date()), []);

  // Default tab is New Orders (PENDING) and default date filter is Today
  // Kept in the address so a reload stays on the same tab
  const [activeTab, setActiveTab] = useUrlTab(
    'status',
    ['PENDING', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED', 'ALL'] as const,
    'PENDING',
  );
  const [datePreset, setDatePreset] = useState<DatePreset>('TODAY');
  const [customStartDate, setCustomStartDate] = useState<string>(todayYMD);
  const [customEndDate, setCustomEndDate] = useState<string>(todayYMD);
  const [isCustomRangeOpen, setIsCustomRangeOpen] = useState<boolean>(false);
  const [draftStartDate, setDraftStartDate] = useState<string>(todayYMD);
  const [draftEndDate, setDraftEndDate] = useState<string>(todayYMD);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [mainView, setMainView] = useUrlTab('view', ['orders', 'tables'] as const, 'orders');
  // Phones: filters live in a sheet and the dense table view is not offered
  const isMobile = useIsMobile();
  const [isFilterOpen, setIsFilterOpen] = useState<boolean>(false);
  const effectiveViewMode = isMobile ? 'grid' : viewMode;

  const [data, setData] = useState<OrdersListResponse>({
    counts: { all: 0, pending: 0, preparing: 0, ready: 0, completed: 0, cancelled: 0 },
    orders: [],
  });

  // Modal for cancellation
  const [cancellingOrder, setCancellingOrder] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState<string>('Out of ingredients');
  const [customReason, setCustomReason] = useState<string>('');
  const [isSubmittingAction, setIsSubmittingAction] = useState<boolean>(false);
  // Stable close handler: Sheet refocuses its panel whenever onClose changes,
  // so an inline arrow would steal focus from the reason textarea on each keystroke.
  const isSubmittingActionRef = useRef(isSubmittingAction);
  isSubmittingActionRef.current = isSubmittingAction;
  const closeCancelSheet = useCallback(() => {
    if (!isSubmittingActionRef.current) setCancellingOrder(null);
  }, []);

  // Modal for thermal receipt printing
  const [printingOrder, setPrintingOrder] = useState<Order | null>(null);

  // Modal for kitchen preparation time selection
  const [preppingOrder, setPreppingOrder] = useState<Order | null>(null);

  // Sound alert state
  const [isMuted, setIsMuted] = useSoundMuted();

  // Live second ticker for running kitchen duration
  const [now, setNow] = useState<number>(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const printingRestaurant = useMemo(() => {
    if (!printingOrder) return null;
    return restaurants.find((r) => r.id === printingOrder.restaurantId) || null;
  }, [printingOrder, restaurants]);

  const printingBranch = useMemo(() => {
    if (!printingOrder) return null;
    return branches.find((b) => b.id === printingOrder.branchId) || null;
  }, [printingOrder, branches]);

  // Old deep links (?restaurantId=&branchId=, e.g. from an Overview outlet card):
  // apply them once to the shared top-bar choice, then drop them from the URL
  useEffect(() => {
    const rId = searchParams.get('restaurantId');
    const bId = searchParams.get('branchId');
    if (!rId && !bId) return;
    if (isScopeLoading) return;
    const linkedBranch = bId && bId !== 'ALL' ? branches.find((b) => b.id === bId) : undefined;
    const targetRestaurantId = rId || linkedBranch?.restaurantId;
    if (targetRestaurantId) setRestaurantId(targetRestaurantId);
    if (bId) setBranchId(bId);
    const next = new URLSearchParams(searchParams);
    next.delete('restaurantId');
    next.delete('branchId');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, isScopeLoading]);

  // Fetch orders. Each request gets a number; an answer for an older request (another
  // restaurant, outlet, tab or date range) is ignored so it cannot overwrite the current list.
  const requestIdRef = useRef(0);
  const fetchOrders = useCallback(async (showLoading = false) => {
    if (!selectedRestaurantId) return;
    const requestId = ++requestIdRef.current;
    if (showLoading) setIsRefreshing(true);

    try {
      const dateParams = getDateRangeParams(datePreset, customStartDate, customEndDate);
      const res = await ordersApi.getOrders(selectedRestaurantId, {
        status: activeTab === 'ALL' ? undefined : activeTab,
        branchId: selectedBranchId === 'ALL' ? undefined : selectedBranchId,
        ...dateParams,
      });
      if (requestId !== requestIdRef.current) return;
      setData(res);
    } catch (err: any) {
      if (requestId !== requestIdRef.current) return;
      console.error('Failed to load orders', err);
    } finally {
      if (showLoading && requestId === requestIdRef.current) setIsRefreshing(false);
    }
  }, [selectedRestaurantId, selectedBranchId, activeTab, datePreset, customStartDate, customEndDate]);

  // Another restaurant / outlet: clear the previous one's orders while the new list loads
  useEffect(() => {
    setData({
      counts: { all: 0, pending: 0, preparing: 0, ready: 0, completed: 0, cancelled: 0 },
      orders: [],
    });
  }, [selectedRestaurantId, selectedBranchId]);

  useEffect(() => {
    fetchOrders(true);

    const handleOrdersUpdated = () => {
      fetchOrders(false);
    };
    window.addEventListener('instadine:orders_updated', handleOrdersUpdated);
    window.addEventListener('instadine:new_order', handleOrdersUpdated);

    const socket = getOwnerSocket();
    const release = joinRoom('restaurant', selectedRestaurantId);
    // Catch up after a reconnect (joinRoom rejoins the room itself)
    const handleReconnect = () => {
      fetchOrders(false);
    };

    socket.on('order:created', handleOrdersUpdated);
    socket.on('order:updated', handleOrdersUpdated);
    socket.on('connect', handleReconnect);

    return () => {
      window.removeEventListener('instadine:orders_updated', handleOrdersUpdated);
      window.removeEventListener('instadine:new_order', handleOrdersUpdated);
      socket.off('order:created', handleOrdersUpdated);
      socket.off('order:updated', handleOrdersUpdated);
      socket.off('connect', handleReconnect);
      release();
    };
  }, [fetchOrders, selectedRestaurantId]);

  // Status transitions
  const handleUpdateStatus = async (orderId: string, nextStatus: string) => {
    setIsSubmittingAction(true);
    try {
      await ordersApi.updateOrderStatus(orderId, nextStatus);
      acknowledgeOrderLocally(orderId);
      toast.success(`Order status updated to ${nextStatus}.`);
      await fetchOrders(false);
    } catch (err: any) {
      toast.error(err.message || 'Failed to update order status.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Open prep modal when accepting order
  const handleOpenPrepModal = (order: Order) => {
    stopContinuousAlarm();
    setPreppingOrder(order);
  };

  // Confirm prep time, payment status & deduct 1 credit.
  // Rejects on failure so the accept modal stays open with the error.
  const handleConfirmPrep = async (orderId: string, prepTimeMinutes: number, paymentStatus?: string) => {
    setIsSubmittingAction(true);
    try {
      const targetPaymentStatus = (paymentStatus === 'PENDING' ? 'PENDING' : 'PAID') as 'PAID' | 'PENDING';
      await ordersApi.updateOrderStatus(orderId, 'PREPARING', undefined, prepTimeMinutes, targetPaymentStatus);
      // Accepted on this terminal: the pop-up alert for it closes without "another terminal" toast
      acknowledgeOrderLocally(orderId);
      try {
        await ordersApi.updatePaymentStatus(orderId, targetPaymentStatus);
      } catch {
        // Ignore
      }
      toast.success(`Order #${preppingOrder?.orderNumber || ''} accepted! 1 credit deducted.`);
      setPreppingOrder(null);
      await fetchOrders(false);
      window.dispatchEvent(new CustomEvent('instadine:orders_updated'));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to accept order.');
      throw err;
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Payment status update
  const handleTogglePayment = async (orderId: string, currentStatus: string) => {
    // Money that was collected is not undone from here
    if (currentStatus === 'PAID') return;
    const nextStatus = 'PAID';
    setIsSubmittingAction(true);
    try {
      await ordersApi.updatePaymentStatus(orderId, nextStatus as 'PAID' | 'PENDING');
      toast.success(
        nextStatus === 'PAID'
          ? 'Payment marked as Paid (Cash Collected).'
          : 'Payment marked as Pending.',
      );
      await fetchOrders(false);
    } catch (err: any) {
      toast.error(err.message || 'Failed to update payment status.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Submit cancellation
  const handleConfirmCancel = async () => {
    if (!cancellingOrder) return;
    const finalReason =
      cancelReason === 'Other' ? customReason.trim() || 'Cancelled by staff' : cancelReason;

    setIsSubmittingAction(true);
    try {
      await ordersApi.updateOrderStatus(cancellingOrder.id, 'CANCELLED', finalReason);
      acknowledgeOrderLocally(cancellingOrder.id);
      toast.info(`Order #${cancellingOrder.orderNumber} cancelled.`);
      setCancellingOrder(null);
      await fetchOrders(false);
    } catch (err: any) {
      toast.error(err.message || 'Failed to cancel order.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Floor plan: the chosen outlet, or (all outlets) the one picked inside the table view, else the first
  const currentBranch =
    scopedBranch || outlets[0] || null;

  const toggleSound = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    setSoundMuted(nextMuted);
    if (!nextMuted) {
      playOrderChimeOnce();
      toast.success('Audible order alerts enabled.');
    } else {
      toast.info('Audible order alerts muted.');
    }
  };

  const openCustomRange = () => {
    setDraftStartDate(customStartDate);
    setDraftEndDate(customEndDate);
    setIsCustomRangeOpen(true);
  };

  const dateLabel =
    datePreset === 'CUSTOM'
      ? `${customStartDate || 'Start'} → ${customEndDate || 'End'}`
      : DATE_PRESETS.find((p) => p.id === datePreset)?.label || 'Today';

  const getStatusBadge = (status: Order['status'], order?: Order) => {
    switch (status) {
      case 'PENDING':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
            <span>New Order</span>
          </span>
        );
      case 'CONFIRMED':
      case 'PREPARING': {
        let durationInfo = '';
        if (order) {
          const startTimeMs = order.prepStartedAt
            ? new Date(order.prepStartedAt).getTime()
            : new Date(order.createdAt).getTime();
          const elapsedMin = Math.floor(Math.max(0, now - startTimeMs) / 60000);
          const targetMin = order.prepTimeMinutes || 15;
          durationInfo = ` (${elapsedMin}m / ${targetMin}m)`;
        }
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-primary-soft text-primary-soft-text border border-primary/20 shadow-2xs">
            <ChefHat className="w-3.5 h-3.5 text-primary" />
            <span>In Kitchen{durationInfo}</span>
          </span>
        );
      }
      case 'READY':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 shadow-2xs">
            <Bell className="w-3.5 h-3.5 text-emerald-600 animate-bounce" />
            <span>Ready</span>
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-xs font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 shadow-2xs">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Completed</span>
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-xs font-medium bg-danger/10 text-danger border border-danger/20 shadow-2xs">
            <XCircle className="w-3.5 h-3.5" />
            <span>Cancelled</span>
          </span>
        );
    }
  };

  return (
    <DashboardLayout
      branchCount={branches.length}
      restaurantCount={restaurants.length}
    >
      <div className="space-y-2.5 md:space-y-6">
        {/* Phones: one compact row. The page title is already in the top bar. */}
        <div className="md:hidden flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsFilterOpen(true)}
            className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-border bg-surface shadow-xs flex items-center gap-2 text-xs font-semibold text-text cursor-pointer"
            aria-label={`Date: ${dateLabel}`}
          >
            <Calendar className="w-4 h-4 text-primary shrink-0" />
            <span className="truncate">{dateLabel}</span>
            <ChevronDown className="w-4 h-4 text-muted shrink-0 ml-auto" />
          </button>
          <div className="flex items-center bg-surface-2 p-0.5 rounded-xl border border-border shrink-0" role="tablist" aria-label="Orders or tables">
            <button
              type="button"
              role="tab"
              aria-selected={mainView === 'orders'}
              aria-label="Order queue"
              onClick={() => setMainView('orders')}
              className={`w-9 h-8 rounded-lg flex items-center justify-center cursor-pointer ${mainView === 'orders' ? 'bg-surface text-primary shadow-xs' : 'text-muted'}`}
            >
              <ClipboardList className="w-4 h-4" />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mainView === 'tables'}
              aria-label="Table floor plan"
              onClick={() => setMainView('tables')}
              className={`w-9 h-8 rounded-lg flex items-center justify-center cursor-pointer ${mainView === 'tables' ? 'bg-surface text-primary shadow-xs' : 'text-muted'}`}
            >
              <Layers className="w-4 h-4" />
            </button>
          </div>
        </div>

        <Sheet
          isOpen={isFilterOpen}
          onClose={() => setIsFilterOpen(false)}
          title="Show orders from"
          footer={
            <Button type="button" fullWidth size="lg" onClick={() => setIsFilterOpen(false)}>
              Show orders
            </Button>
          }
        >
          <div className="space-y-5">
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-muted">Date</span>
              <div className="grid grid-cols-2 gap-2">
                {DATE_PRESETS.map((preset) => {
                  const selected = datePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        if (preset.id === 'CUSTOM') {
                          setIsFilterOpen(false);
                          openCustomRange();
                        } else {
                          setDatePreset(preset.id);
                        }
                      }}
                      className={`h-11 rounded-xl text-sm font-semibold border cursor-pointer ${
                        selected ? 'bg-primary text-white border-primary' : 'bg-surface border-border text-text'
                      }`}
                    >
                      {preset.id === 'CUSTOM' && selected ? dateLabel : preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Sheet>

        {/* Larger screens: the full header, unchanged */}
        <div className="hidden md:block space-y-6">
        {/* Header Controls */}
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 border-b border-border pb-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text whitespace-nowrap">
                Live Orders
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-success/10 text-success border border-success/20 whitespace-nowrap shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                Live Kitchen Queue
              </span>
            </div>
            <p className="text-xs text-muted mt-1">
              Real-time kitchen order dispatch, status updates, and physical cash settlements.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
            {/* Audible Alert Sound Toggle */}
            <button
              type="button"
              onClick={toggleSound}
              className={`hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer shadow-xs whitespace-nowrap shrink-0 ${
                isMuted
                  ? 'bg-surface border-border text-muted hover:text-text'
                  : 'bg-primary/10 border-primary/30 text-primary'
              }`}
              title={isMuted ? 'Click to enable repeating sound alert on incoming orders' : 'Click to mute sound alert'}
            >
              {isMuted ? (
                <VolumeX className="w-3.5 h-3.5 text-muted" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-primary animate-pulse" />
              )}
              <span>{isMuted ? 'Sound: Muted' : 'Sound: ON'}</span>
            </button>

            {/* View Mode Toggle */}
            <div className="flex items-center bg-surface-2 p-1 rounded-xl border border-border gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-surface text-text shadow-xs font-bold'
                    : 'text-muted hover:text-text'
                }`}
                title="Compact Grid View (High Density)"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-surface text-text shadow-xs font-bold'
                    : 'text-muted hover:text-text'
                }`}
                title="Table List View (Dense Queue)"
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Manual Refresh */}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fetchOrders(true)}
              disabled={isRefreshing}
              icon={<RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />}
              className="hidden lg:inline-flex rounded-xl shadow-xs text-xs font-bold"
            >
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          </div>
        </div>

        {/* Main View Switcher: Authentic Tab Navigation Bar */}
        <div className="border-b border-border">
          <nav
            className="flex items-center gap-5 sm:gap-6 overflow-x-auto scrollbar-none whitespace-nowrap"
            aria-label="Order Views"
          >
            <button
              type="button"
              onClick={() => setMainView('orders')}
              className={`relative pb-3.5 pt-1 px-1 font-bold text-sm flex items-center gap-2 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                mainView === 'orders'
                  ? 'text-primary'
                  : 'text-muted hover:text-text'
              }`}
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>Orders Queue</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-bold transition-colors ${
                  mainView === 'orders'
                    ? 'bg-primary/10 text-primary border border-primary/20'
                    : 'bg-surface-2 text-muted border border-border'
                }`}
              >
                {data.counts.all}
              </span>
              {mainView === 'orders' && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-full" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMainView('tables')}
              className={`relative pb-3.5 pt-1 px-1 font-bold text-sm flex items-center gap-2 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                mainView === 'tables'
                  ? 'text-primary'
                  : 'text-muted hover:text-text'
              }`}
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Table View</span>
              <span className="hidden sm:inline">Table View (Floor Plan)</span>
              <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                Live Open Orders
              </span>
              {mainView === 'tables' && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-full" />
              )}
            </button>
          </nav>
        </div>
        </div>

        {mainView === 'tables' ? (
          currentBranch ? (
            // All outlets: every outlet's floor plan, one section after another. One outlet: just that one.
            <div className="space-y-6">
              {(selectedBranchId === 'ALL' ? outlets : [currentBranch]).map((outlet) => (
                <section key={outlet.id} aria-label={`Tables at ${outlet.name}`}>
                  <TableLiveView
                    branch={outlet}
                    showOutletName={selectedBranchId === 'ALL' && outlets.length > 1}
                    onSelectOrder={async (orderId) => {
                      // The list on screen is filtered by status and date, so fetch the order itself when needed
                      const ord = data.orders.find((o) => o.id === orderId);
                      if (ord) return setPrintingOrder(ord);
                      try {
                        setPrintingOrder(await ordersApi.getOrderById(orderId));
                      } catch {
                        toast.error('Could not open this order. Please refresh and try again.');
                      }
                    }}
                  />
                </section>
              ))}
            </div>
          ) : (
            <div className="p-12 text-center text-xs text-muted bg-surface rounded-2xl border border-border">
              Please configure an outlet to view the live floor plan.
            </div>
          )
        ) : (
          <>
            {/* Date Range Filter Bar */}
            {(() => {
              const datePresets = DATE_PRESETS;
              const openCustomModal = openCustomRange;

              return (
                <div className="hidden md:flex flex-row flex-wrap items-center justify-between gap-2.5">
                  {/* Mobile (<640px): Clean Date Dropdown */}
                  <div className="hidden">
                    <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="text-muted font-bold shrink-0">Date:</span>
                    <select
                      aria-label="Filter orders by date"
                      value={datePreset}
                      onChange={(e) => {
                        const next = e.target.value as DatePreset;
                        if (next === 'CUSTOM') {
                          openCustomModal();
                        } else {
                          setDatePreset(next);
                        }
                      }}
                      className="bg-transparent border-none text-text font-semibold focus:outline-none text-xs cursor-pointer w-full min-w-0"
                    >
                      {datePresets.map((preset) => (
                        <option key={preset.id} value={preset.id} className="bg-surface text-text">
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Tablet & Desktop (>=640px): Date Preset Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-muted mr-1 shrink-0 whitespace-nowrap">
                      <Calendar className="w-3.5 h-3.5 text-primary" />
                      <span>Date:</span>
                    </span>
                    {datePresets.map((preset) => {
                      const isSelected = datePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            if (preset.id === 'CUSTOM') {
                              openCustomModal();
                            } else {
                              setDatePreset(preset.id);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                            isSelected
                              ? 'bg-primary text-white border-primary shadow-xs'
                              : 'bg-surface border-border text-muted hover:text-text hover:bg-surface-2'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Custom Range Summary Chip (click to edit in popup) */}
                  {datePreset === 'CUSTOM' && (
                    <button
                      type="button"
                      onClick={openCustomModal}
                      className="inline-flex items-center justify-between sm:justify-start gap-2 px-3 py-1.5 rounded-xl bg-primary/10 border border-primary/25 text-xs font-semibold text-primary hover:bg-primary/15 transition-colors cursor-pointer w-full sm:w-auto"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {customStartDate || 'Start'} &rarr; {customEndDate || 'End'}
                        </span>
                      </span>
                      <span className="text-[11px] underline font-bold">Change</span>
                    </button>
                  )}
                </div>
              );
            })()}

            {/* Custom Date Range Popup Modal (all screen sizes) */}
            {isCustomRangeOpen && (
              <div
                className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-4"
                onClick={() => setIsCustomRangeOpen(false)}
              >
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Select Custom Date Range"
                  className="w-full md:max-w-sm bg-surface border border-border rounded-t-2xl md:rounded-2xl shadow-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:pb-5 space-y-4 max-h-[92dvh] overflow-y-auto"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-primary" />
                      <h3 className="text-sm font-bold text-text">Select Custom Date Range</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsCustomRangeOpen(false)}
                      aria-label="Close date range modal"
                      className="w-10 h-10 md:w-auto md:h-auto flex items-center justify-center p-1 rounded-lg text-muted hover:text-text hover:bg-surface-2 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-semibold text-muted">From Date</label>
                      <DatePicker
                        ariaLabel="Custom start date"
                        placeholder="Start date"
                        value={draftStartDate}
                        max={draftEndDate || todayYMD}
                        onChange={setDraftStartDate}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-semibold text-muted">To Date</label>
                      <DatePicker
                        ariaLabel="Custom end date"
                        placeholder="End date"
                        value={draftEndDate}
                        min={draftStartDate}
                        max={todayYMD}
                        onChange={setDraftEndDate}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setIsCustomRangeOpen(false)}
                      className="h-11 md:h-8"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-11 md:h-8 flex-1 md:flex-none"
                      onClick={() => {
                        setCustomStartDate(draftStartDate);
                        setCustomEndDate(draftEndDate);
                        setDatePreset('CUSTOM');
                        setIsCustomRangeOpen(false);
                      }}
                    >
                      Apply Range
                    </Button>
                  </div>
                </div>
              </div>
            )}

        {/* Status tabs. On phones they stay at the top while the orders scroll. */}
        <div className="sticky top-14 z-20 -mx-3 px-3 py-0.5 bg-bg/95 backdrop-blur-sm md:static md:mx-0 md:px-0 md:py-0 md:bg-transparent md:backdrop-blur-none">
          <SegmentedTabs
            ariaLabel="Order status"
            active={activeTab}
            onChange={setActiveTab}
            className="shadow-xs"
            tabs={[
              { id: 'PENDING', label: 'New Orders', shortLabel: 'New', count: data.counts.pending, alert: data.counts.pending > 0 },
              { id: 'PREPARING', label: 'In Kitchen', shortLabel: 'Kitchen', count: data.counts.preparing },
              { id: 'READY', label: 'Ready', count: data.counts.ready },
              { id: 'COMPLETED', label: 'Completed', shortLabel: 'Done', count: data.counts.completed },
              { id: 'CANCELLED', label: 'Cancelled', count: data.counts.cancelled },
              { id: 'ALL', label: 'All Orders', shortLabel: 'All', count: data.counts.all },
            ]}
          />
        </div>

        {/* Orders List */}
        {data.orders.length === 0 ? (
          <div className="bg-surface border border-dashed border-border rounded-2xl p-12 text-center">
            <ClipboardList className="w-12 h-12 text-muted/40 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-text">No orders in this category</h3>
            <p className="text-xs text-muted mt-1 max-w-sm mx-auto">
              {activeTab === 'ALL'
                ? 'When customers scan your QR storefront and place cash orders, they will show up here instantly in real time.'
                : `There are currently no orders with status "${activeTab}".`}
            </p>
          </div>
        ) : effectiveViewMode === 'grid' ? (
          /* =========================================================================
             PRECISE MATCH: BESPOKE ORDER TICKET CARD (100% Theme Shades, No Hardcoding)
             ========================================================================= */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            {data.orders.map((order) => {
              const isPaid = order.paymentStatus === 'PAID';
              const isPreparing = order.status === 'CONFIRMED' || order.status === 'PREPARING';

              // Duration calculation for live kitchen tracking
              const startTimeMs = order.prepStartedAt
                ? new Date(order.prepStartedAt).getTime()
                : new Date(order.createdAt).getTime();
              const targetMinutes = order.prepTimeMinutes || 15;
              const targetMs = targetMinutes * 60 * 1000;
              const elapsedMs = Math.max(0, now - startTimeMs);

              const elapsedSec = Math.floor(elapsedMs / 1000);
              const elapsedMin = Math.floor(elapsedSec / 60);
              const elapsedSecMod = elapsedSec % 60;
              const formattedElapsed = `${String(elapsedMin).padStart(2, '0')}:${String(elapsedSecMod).padStart(2, '0')}`;
              const formattedTarget = `${String(targetMinutes).padStart(2, '0')}:00`;

              const ratio = elapsedMs / targetMs;
              const isOverdue = ratio >= 1.0;
              const isExpediting = ratio >= 0.75 && !isOverdue;
              const progressPct = Math.min(100, Math.round(ratio * 100));

              const overdueSec = Math.max(0, Math.floor((elapsedMs - targetMs) / 1000));
              const overdueMin = Math.floor(overdueSec / 60);
              const overdueSecMod = overdueSec % 60;
              const formattedOverdue = `+${overdueMin}:${String(overdueSecMod).padStart(2, '0')}`;

              const remainingSec = Math.max(0, Math.floor((targetMs - elapsedMs) / 1000));
              const remMin = Math.floor(remainingSec / 60);
              const remSec = remainingSec % 60;
              const formattedRemaining = `${remMin}:${String(remSec).padStart(2, '0')}`;

              return (
                <div
                  key={order.id}
                  className="rounded-[24px] bg-surface border border-border shadow-xs hover:shadow-md transition-all flex flex-col justify-between overflow-hidden"
                >
                  <div>
                    {/* Top Header Banner: Status pill on left, time on right (Clean, Unbreakable Layout) */}
                    <div className="bg-surface-2 px-4 py-2.5 flex items-center justify-between border-b border-border gap-2">
                      <div className="shrink-0">
                        {order.status === 'PENDING' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 shadow-2xs">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                            New Order
                          </span>
                        )}
                        {isPreparing && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-primary/15 text-primary border border-primary/25 shadow-2xs">
                            <ChefHat className="w-3.5 h-3.5 text-primary" />
                            In Kitchen
                          </span>
                        )}
                        {order.status === 'READY' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 shadow-2xs">
                            <Bell className="w-3.5 h-3.5 text-emerald-600 animate-bounce" />
                            Ready
                          </span>
                        )}
                        {order.status === 'COMPLETED' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 shadow-2xs">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Completed
                          </span>
                        )}
                        {order.status === 'CANCELLED' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-danger/10 text-danger border border-danger/20 shadow-2xs">
                            <XCircle className="w-3.5 h-3.5 text-danger" />
                            Cancelled
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted whitespace-nowrap shrink-0">
                        <Clock className="w-3.5 h-3.5 text-muted shrink-0" />
                        <span>
                          {new Date(order.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>

                    {/* Live Preparation Duration Timer Banner for In Kitchen Orders */}
                    {isPreparing && (
                      <div className="border-b border-border">
                        <div
                          className={`px-4 py-2 flex items-center justify-between text-xs font-mono font-bold ${
                            isOverdue
                              ? 'bg-danger/15 text-danger'
                              : isExpediting
                              ? 'bg-warning/15 text-warning'
                              : 'bg-primary/10 text-primary'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-bold">
                            <Flame className="w-3.5 h-3.5 shrink-0 text-primary animate-pulse" />
                            <span>Duration: {formattedElapsed} / {formattedTarget}m</span>
                          </div>

                          {isOverdue ? (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-danger text-on-danger animate-pulse">
                              {formattedOverdue} Overdue
                            </span>
                          ) : isExpediting ? (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-warning/20 text-warning">
                              {formattedRemaining} left
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-primary/20 text-primary">
                              {formattedRemaining} left
                            </span>
                          )}
                        </div>

                        {/* Animated Progress Bar */}
                        <div className="w-full h-1 bg-surface-2 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-1000 ease-linear ${
                              isOverdue ? 'bg-danger' : isExpediting ? 'bg-warning' : 'bg-primary'
                            }`}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Ready Banner */}
                    {order.status === 'READY' && (
                      <div className="px-4 py-2 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-b border-emerald-500/20 text-xs font-bold flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Bell className="w-3.5 h-3.5 text-emerald-600 animate-bounce" />
                          <span>Ready to Serve / Collect</span>
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20">
                          {order.orderType === 'DINE_IN' ? `Table ${order.tableNumber || '-'}` : 'Counter'}
                        </span>
                      </div>
                    )}

                    {/* Card Inner Content */}
                    {/* On phones the main action comes right after the items, so it is reachable without scrolling */}
                    <div className="p-4 flex flex-col gap-3">
                      {/* Order Number & Table Badge */}
                      <div className="order-1 flex items-center justify-between gap-2">
                        <span className="text-2xl font-black text-text tracking-tight">
                          #{order.orderNumber}
                        </span>

                        {order.orderType === 'DINE_IN' && (
                          <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-surface-2 border border-border text-text text-xs font-bold shadow-2xs">
                            <Utensils className="w-3.5 h-3.5 text-primary" />
                            <span>{tableLabel(order.tableNumber)}</span>
                          </div>
                        )}
                      </div>

                      {/* Customer Info */}
                      <div className="order-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 text-xs text-muted font-medium">
                        <User className="w-3.5 h-3.5 text-muted shrink-0" />
                        <span className="font-bold text-text">{order.customerName}</span>
                        {order.customerPhone && (
                          <>
                            <span>•</span>
                            <a
                              href={`tel:${order.customerPhone}`}
                              className="text-muted hover:text-primary transition-colors"
                            >
                              {order.customerPhone}
                            </a>
                          </>
                        )}
                      </div>

                      {/* Dishes List with Thumbnails */}
                      <div className="order-3 space-y-2.5 pt-1">
                        {order.items.map((item) => {
                          const imageSrc = getMediaUrl(item.product?.imageUrl);
                          return (
                            <div key={item.id} className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {/* Thumbnail Image */}
                                <div className="w-10 h-10 rounded-xl bg-surface-2 border border-border/70 overflow-hidden shrink-0 flex items-center justify-center">
                                  {imageSrc ? (
                                    <img
                                      src={imageSrc}
                                      alt={item.product?.name || item.productName}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Utensils className="w-4 h-4 text-muted/50" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold text-text text-xs leading-tight truncate">
                                    {item.product?.name || item.productName}
                                  </div>
                                  <div className="text-[11px] text-muted font-bold mt-0.5">
                                    x{item.quantity}
                                  </div>
                                </div>
                              </div>
                              <div className="font-bold text-text text-xs shrink-0">
                                {formatPrice(item.totalPrice)}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Customer Note Box */}
                      {order.orderNotes && (
                        <div className="order-4 p-3 rounded-2xl bg-surface-2 border border-border text-xs">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                            <FileText className="w-3.5 h-3.5 text-muted" />
                            <span>Customer Note</span>
                          </div>
                          <p className="font-bold text-text text-xs mt-1">
                            "{order.orderNotes}"
                          </p>
                        </div>
                      )}

                      {/* Bill Breakdown */}
                      <div className="order-6 md:order-5 pt-2 border-t border-border space-y-1.5 text-xs">
                        <div className="hidden md:flex justify-between text-muted">
                          <span>Items Total</span>
                          <span className="font-semibold text-text">{formatPrice(order.subtotal)}</span>
                        </div>
                        {Number(order.tax) > 0 && (
                          <div className="hidden md:flex justify-between text-muted">
                            <span>Tax</span>
                            <span className="font-semibold text-text">{formatPrice(order.tax)}</span>
                          </div>
                        )}
                        <div className="flex justify-between items-baseline pt-1">
                          <span className="font-bold text-text text-sm">Total Bill</span>
                          <span className="font-black text-xl text-text tracking-tight">
                            {formatPrice(order.totalAmount)}
                          </span>
                        </div>
                      </div>

                      {/* Payment Row */}
                      <div className="order-7 md:order-6 flex items-center justify-between pt-1">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                          <Lock className="w-3.5 h-3.5 text-muted" />
                          <span>Payment</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (!can('orders', 'collectCash')) {
                              toast.error('You do not have permission to mark payment status.');
                              return;
                            }
                            handleTogglePayment(order.id, order.paymentStatus);
                          }}
                          disabled={isPaid || isSubmittingAction || order.status === 'CANCELLED' || !can('orders', 'collectCash')}
                          title={isPaid ? 'Paid. A paid order cannot be changed back to unpaid.' : undefined}
                          className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 border transition-all whitespace-nowrap shrink-0 ${
                            isPaid
                              ? 'cursor-default'
                              : !can('orders', 'collectCash')
                                ? 'opacity-70 cursor-not-allowed'
                                : 'cursor-pointer'
                          } ${
                            isPaid
                              ? 'bg-success/10 text-success border-success/20'
                              : order.paymentMethod === 'UPI'
                              ? 'bg-indigo-500/10 text-indigo-500 border-indigo-500/20 hover:bg-indigo-500/15'
                              : 'bg-warning/10 text-warning border-warning/20 hover:bg-warning/15'
                          }`}
                        >
                          {isPaid ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                              <span>{order.paymentMethod === 'UPI' ? 'UPI Verified' : order.paymentMethod === 'STRIPE' ? 'Paid Online' : 'Cash Paid'}</span>
                            </>
                          ) : (
                            <>
                              {order.paymentMethod === 'UPI' ? (
                                <Smartphone className="w-3.5 h-3.5 text-indigo-500" />
                              ) : (
                                <Clock className="w-3.5 h-3.5 text-warning" />
                              )}
                              <span>{order.paymentMethod === 'UPI' ? 'UPI Pending' : order.paymentMethod === 'STRIPE' ? 'Online Pending' : 'Cash Pending'}</span>
                            </>
                          )}
                        </button>
                      </div>

                      {/* Action Buttons */}
                      <div className="order-5 md:order-7 md:pt-2 space-y-2">
                        {order.status === 'PENDING' && can('orders', 'accept') && (
                          <button
                            type="button"
                            onClick={() => handleOpenPrepModal(order)}
                            disabled={isSubmittingAction}
                            className="w-full min-h-11 py-2.5 px-4 rounded-2xl font-bold text-sm bg-primary hover:bg-primary-hover text-on-primary shadow-xs flex items-center justify-center gap-2 active:scale-[0.99] transition-all cursor-pointer"
                          >
                            <ChefHat className="w-4 h-4 text-on-primary" />
                            <span>Confirm Order</span>
                          </button>
                        )}

                        {(order.status === 'CONFIRMED' || order.status === 'PREPARING') && can('orders', 'accept') && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(order.id, 'READY')}
                            disabled={isSubmittingAction}
                            className="w-full min-h-11 py-2.5 px-4 rounded-2xl font-bold text-sm bg-primary hover:bg-primary-hover text-on-primary shadow-xs flex items-center justify-center gap-2 active:scale-[0.99] transition-all cursor-pointer"
                          >
                            <Bell className="w-4 h-4 text-on-primary" />
                            <span>Mark Ready</span>
                          </button>
                        )}

                        {order.status === 'READY' && can('orders', 'accept') && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(order.id, 'COMPLETED')}
                            disabled={isSubmittingAction}
                            className="w-full min-h-11 py-2.5 px-4 rounded-2xl font-bold text-sm bg-success hover:opacity-90 text-white shadow-xs flex items-center justify-center gap-2 active:scale-[0.99] transition-all cursor-pointer"
                          >
                            <Check className="w-4 h-4 text-white" />
                            <span>Complete Order</span>
                          </button>
                        )}

                        <div className="grid grid-cols-2 md:grid-cols-1 gap-2">
                        {/* Print Receipt Action */}
                        <button
                          type="button"
                          onClick={() => setPrintingOrder(order)}
                          className="w-full py-2.5 px-3 rounded-xl border border-border bg-surface-2/80 hover:bg-surface-2 font-bold text-xs text-text flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5 text-primary" />
                          <span className="md:hidden">Print bill</span>
                          <span className="hidden md:inline">Print Receipt / Bill</span>
                        </button>

                        {/* Cancel Action */}
                        {order.status !== 'COMPLETED' && order.status !== 'CANCELLED' && can('orders', 'cancel') && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancellingOrder(order);
                              setCancelReason('Out of ingredients');
                              setCustomReason('');
                            }}
                            disabled={isSubmittingAction}
                            className="w-full min-h-10 md:min-h-0 py-2 md:py-1 rounded-xl border border-danger/25 md:border-transparent text-xs font-bold text-danger hover:underline flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          >
                            <X className="w-3.5 h-3.5 text-danger" />
                            <span className="md:hidden">Cancel</span>
                            <span className="hidden md:inline">Cancel Order</span>
                          </button>
                        )}
                        </div>

                        {/* Cancelled reason */}
                        {order.status === 'CANCELLED' && (
                          <div className="p-2.5 rounded-xl bg-danger/10 border border-danger/20 text-xs text-danger text-center font-semibold">
                            Cancelled: {order.cancelReason || 'By staff'}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* =========================================================================
             ULTRA-DENSE TABLE LIST VIEW (Fits 15+ orders on one single page)
             ========================================================================= */
          <div className="bg-surface border border-border rounded-xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-surface-2 border-b border-border text-muted font-bold text-[11px] uppercase tracking-wider">
                    <th className="py-2.5 px-3">Order #</th>
                    <th className="py-2.5 px-3">Time</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Customer</th>
                    <th className="py-2.5 px-3">Dishes</th>
                    <th className="py-2.5 px-3">Bill</th>
                    <th className="py-2.5 px-3">Payment</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.orders.map((order) => {
                    const isPaid = order.paymentStatus === 'PAID';
                    return (
                      <tr
                        key={order.id}
                        className={`hover:bg-surface-2/60 transition-colors ${
                          order.status === 'PENDING' ? 'bg-warning/5' : ''
                        }`}
                      >
                        <td className="py-2.5 px-3 font-black text-text text-sm">
                          #{order.orderNumber}
                        </td>
                        <td className="py-2.5 px-3 text-muted text-[11px] whitespace-nowrap">
                          {new Date(order.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {order.orderType === 'DINE_IN' ? (
                            <span className="px-2 py-0.5 rounded font-bold text-[10px] bg-surface-2 text-text border border-border inline-flex items-center gap-1">
                              {`Table ${order.tableNumber || '-'}`}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-text whitespace-nowrap">
                          <div>{order.customerName}</div>
                          {order.customerPhone && (
                            <div className="text-[10px] text-muted font-normal">
                              {order.customerPhone}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 max-w-xs truncate font-medium text-text">
                          <span className="truncate block">
                            {order.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
                          </span>
                          {order.orderNotes && (
                            <span className="text-[10px] text-warning italic block truncate">
                              "{order.orderNotes}"
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-black text-text whitespace-nowrap">
                          {formatPrice(order.totalAmount)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                isPaid
                                  ? 'bg-success/10 text-success border-success/20'
                                  : order.paymentMethod === 'UPI'
                                  ? 'bg-indigo-500/10 text-indigo-500 border-indigo-500/20'
                                  : 'bg-warning/10 text-warning border-warning/20'
                              }`}
                            >
                              {order.paymentMethod === 'UPI' ? 'UPI' : order.paymentMethod === 'STRIPE' ? 'Online' : 'Cash'} • {isPaid ? 'Paid' : 'Unpaid'}
                            </span>
                            {order.status !== 'CANCELLED' && !isPaid && can('orders', 'collectCash') && (
                              <button
                                type="button"
                                onClick={() => handleTogglePayment(order.id, order.paymentStatus)}
                                disabled={isSubmittingAction}
                                className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-surface-2 hover:bg-border text-text border border-border transition-colors cursor-pointer"
                              >
                                Collect
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="scale-90 origin-left">{getStatusBadge(order.status, order)}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPrintingOrder(order)}
                              className="p-1.5 rounded-lg text-text bg-surface-2 hover:bg-border transition-colors border border-border cursor-pointer"
                              title="Print Thermal Receipt"
                            >
                              <Printer className="w-3.5 h-3.5 text-primary" />
                            </button>

                            {order.status === 'PENDING' && can('orders', 'accept') ? (
                            <button
                              type="button"
                              onClick={() => handleOpenPrepModal(order)}
                              disabled={isSubmittingAction}
                              className="px-2.5 py-1 rounded-lg text-xs font-bold bg-primary hover:bg-primary-hover text-on-primary shadow-xs cursor-pointer"
                            >
                              Confirm Order
                            </button>
                          ) : (order.status === 'CONFIRMED' || order.status === 'PREPARING') && can('orders', 'accept') ? (
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(order.id, 'READY')}
                              disabled={isSubmittingAction}
                              className="px-2.5 py-1 rounded-lg text-xs font-bold bg-primary hover:bg-primary-hover text-on-primary shadow-xs cursor-pointer"
                            >
                              Ready
                            </button>
                          ) : order.status === 'READY' && can('orders', 'accept') ? (
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(order.id, 'COMPLETED')}
                              disabled={isSubmittingAction}
                              className="px-2.5 py-1 rounded-lg text-xs font-bold bg-success hover:bg-success/90 text-white shadow-xs cursor-pointer"
                            >
                              Complete
                            </button>
                          ) : (
                            <span className="text-[10px] text-muted italic">
                              {order.status === 'COMPLETED' ? 'Done' : order.status === 'CANCELLED' ? 'Cancelled' : 'View only'}
                            </span>
                          )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </>
    )}

        {/* Cancel Confirmation Modal */}
        {cancellingOrder && (
          <Sheet
            isOpen
            onClose={closeCancelSheet}
            title={`Cancel Order #${cancellingOrder.orderNumber}?`}
            size="md"
            footer={
              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCancellingOrder(null)}
                  disabled={isSubmittingAction}
                  className="h-11 md:h-8"
                >
                  Keep Order
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={handleConfirmCancel}
                  isLoading={isSubmittingAction}
                  className="h-11 md:h-8 flex-1 md:flex-none"
                >
                  Confirm Cancellation
                </Button>
              </div>
            }
          >
            <div className="space-y-4">
              <div className="flex items-center gap-3 text-danger">
                <div className="w-10 h-10 rounded-xl bg-danger/10 flex items-center justify-center flex-shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <p className="text-xs text-muted">
                  This order will be cancelled immediately and marked in the system.
                </p>
              </div>

              <div className="space-y-3 pt-2">
                <label className="text-xs font-semibold text-text">Reason for cancellation</label>
                <div className="space-y-2">
                  {[
                    'Out of ingredients',
                    'Kitchen is busy / closed',
                    'Customer requested cancellation',
                    'Other',
                  ].map((r) => (
                    <label
                      key={r}
                      className="flex items-center gap-2 p-2.5 min-h-11 md:min-h-0 rounded-xl border border-border bg-surface hover:bg-surface-2 cursor-pointer text-xs"
                    >
                      <input
                        type="radio"
                        name="cancelReason"
                        checked={cancelReason === r}
                        onChange={() => setCancelReason(r)}
                        className="accent-primary"
                      />
                      <span className="text-text font-medium">{r}</span>
                    </label>
                  ))}
                </div>

                {cancelReason === 'Other' && (
                  <textarea
                    rows={2}
                    placeholder="Enter specific reason..."
                    value={customReason}
                    onChange={(e) => setCustomReason(e.target.value)}
                    className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-text focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                )}
              </div>
            </div>
          </Sheet>
        )}

        {/* Thermal Receipt Print Modal */}
        <ThermalReceiptModal
          isOpen={Boolean(printingOrder)}
          onClose={() => setPrintingOrder(null)}
          order={printingOrder}
          restaurant={printingRestaurant}
          branch={printingBranch}
        />

        {/* Preparation Time Selector & 1-Credit Deduction Modal */}
        <PrepTimeModal
          isOpen={Boolean(preppingOrder)}
          onClose={() => setPreppingOrder(null)}
          order={preppingOrder}
          onConfirm={handleConfirmPrep}
          isSubmitting={isSubmittingAction}
        />
      </div>
    </DashboardLayout>
  );
};
