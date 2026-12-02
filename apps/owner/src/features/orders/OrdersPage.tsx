import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getOwnerSocket } from '../../lib/socket';
import {
  ClipboardList,
  CheckCircle2,
  Clock,
  XCircle,
  ChefHat,
  ShoppingBag,
  Phone,
  RotateCw,
  Building2,
  Store,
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
} from 'lucide-react';
import { getMediaUrl } from '../../lib/utils';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { Button, DatePicker } from '../../components/ui';
import { useRestaurants } from '../restaurants/hooks/useRestaurants';
import { useBranches } from '../branches/hooks/useBranches';
import { ordersApi } from './api/ordersApi';
import type { Order, OrdersListResponse } from './api/ordersApi';
import { toast } from '../../components/ui';
import { useCurrencyStore } from '../../store/useCurrencyStore';
import { usePermissions } from '../../hooks/usePermissions';
import { ThermalReceiptModal } from './components/ThermalReceiptModal';
import { PrepTimeModal } from './components/PrepTimeModal';
import { TableLiveView } from './components/TableLiveView';
import {
  startContinuousAlarm,
  stopContinuousAlarm,
  playOrderChimeOnce,
  isSoundMuted,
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

export const OrdersPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { restaurants } = useRestaurants();
  const { branches } = useBranches();
  const { formatPrice } = useCurrencyStore();
  const { can, isBranchAllowed } = usePermissions();

  const initialRestaurantParam = searchParams.get('restaurantId') || '';
  const initialBranchParam = searchParams.get('branchId') || 'ALL';
  const todayYMD = useMemo(() => formatLocalYMD(new Date()), []);

  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string>(initialRestaurantParam);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(initialBranchParam);
  // Default tab is New Orders (PENDING) and default date filter is Today
  const [activeTab, setActiveTab] = useState<string>('PENDING');
  const [datePreset, setDatePreset] = useState<DatePreset>('TODAY');
  const [customStartDate, setCustomStartDate] = useState<string>(todayYMD);
  const [customEndDate, setCustomEndDate] = useState<string>(todayYMD);
  const [isCustomRangeOpen, setIsCustomRangeOpen] = useState<boolean>(false);
  const [draftStartDate, setDraftStartDate] = useState<string>(todayYMD);
  const [draftEndDate, setDraftEndDate] = useState<string>(todayYMD);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [mainView, setMainView] = useState<'orders' | 'tables'>('orders');

  const [data, setData] = useState<OrdersListResponse>({
    counts: { all: 0, pending: 0, preparing: 0, ready: 0, completed: 0, cancelled: 0 },
    orders: [],
  });

  // Modal for cancellation
  const [cancellingOrder, setCancellingOrder] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState<string>('Out of ingredients');
  const [customReason, setCustomReason] = useState<string>('');
  const [isSubmittingAction, setIsSubmittingAction] = useState<boolean>(false);

  // Modal for thermal receipt printing
  const [printingOrder, setPrintingOrder] = useState<Order | null>(null);

  // Modal for kitchen preparation time selection
  const [preppingOrder, setPreppingOrder] = useState<Order | null>(null);

  // Sound alert state
  const [isMuted, setIsMuted] = useState<boolean>(() => isSoundMuted());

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

  // Sync URL query params if user navigates from Overview branch card
  useEffect(() => {
    const rId = searchParams.get('restaurantId');
    const bId = searchParams.get('branchId');
    if (rId) setSelectedRestaurantId(rId);
    if (bId) setSelectedBranchId(bId);
  }, [searchParams]);

  // Auto-select restaurant
  useEffect(() => {
    if (restaurants.length > 0 && !selectedRestaurantId) {
      setSelectedRestaurantId(restaurants[0].id);
    }
  }, [restaurants, selectedRestaurantId]);

  // Fetch orders
  const fetchOrders = useCallback(async (showLoading = false) => {
    if (!selectedRestaurantId) return;
    if (showLoading) setIsRefreshing(true);

    try {
      const dateParams = getDateRangeParams(datePreset, customStartDate, customEndDate);
      const res = await ordersApi.getOrders(selectedRestaurantId, {
        status: activeTab === 'ALL' ? undefined : activeTab,
        branchId: selectedBranchId === 'ALL' ? undefined : selectedBranchId,
        ...dateParams,
      });
      setData(res);
    } catch (err: any) {
      console.error('Failed to load orders', err);
    } finally {
      if (showLoading) setIsRefreshing(false);
    }
  }, [selectedRestaurantId, selectedBranchId, activeTab, datePreset, customStartDate, customEndDate]);

  useEffect(() => {
    fetchOrders(true);

    const handleOrdersUpdated = () => {
      fetchOrders(false);
    };
    window.addEventListener('instadine:orders_updated', handleOrdersUpdated);
    window.addEventListener('instadine:new_order', handleOrdersUpdated);

    const socket = getOwnerSocket();
    const joinRoom = () => {
      if (selectedRestaurantId) {
        socket.emit('join:restaurant', { restaurantId: selectedRestaurantId });
      }
    };
    const handleReconnect = () => {
      joinRoom();
      fetchOrders(false);
    };

    joinRoom();
    socket.on('order:created', handleOrdersUpdated);
    socket.on('order:updated', handleOrdersUpdated);
    socket.on('connect', handleReconnect);

    return () => {
      window.removeEventListener('instadine:orders_updated', handleOrdersUpdated);
      window.removeEventListener('instadine:new_order', handleOrdersUpdated);
      socket.off('order:created', handleOrdersUpdated);
      socket.off('order:updated', handleOrdersUpdated);
      socket.off('connect', handleReconnect);
      if (selectedRestaurantId) {
        socket.emit('leave:restaurant', { restaurantId: selectedRestaurantId });
      }
    };
  }, [fetchOrders, selectedRestaurantId]);

  // Status transitions
  const handleUpdateStatus = async (orderId: string, nextStatus: string) => {
    setIsSubmittingAction(true);
    try {
      await ordersApi.updateOrderStatus(orderId, nextStatus);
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

  // Confirm prep time, payment status & deduct 1 credit
  const handleConfirmPrep = async (orderId: string, prepTimeMinutes: number, paymentStatus?: string) => {
    setIsSubmittingAction(true);
    try {
      const targetPaymentStatus = (paymentStatus === 'PENDING' ? 'PENDING' : 'PAID') as 'PAID' | 'PENDING';
      await ordersApi.updateOrderStatus(orderId, 'PREPARING', undefined, prepTimeMinutes, targetPaymentStatus);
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
      toast.error(err.message || 'Failed to accept order.');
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
      toast.info(`Order #${cancellingOrder.orderNumber} cancelled.`);
      setCancellingOrder(null);
      await fetchOrders(false);
    } catch (err: any) {
      toast.error(err.message || 'Failed to cancel order.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const filteredBranches = branches
    .filter((b) => !selectedRestaurantId || b.restaurantId === selectedRestaurantId)
    .filter((b) => isBranchAllowed(b.id));

  const currentBranch = useMemo(() => {
    if (selectedBranchId && selectedBranchId !== 'ALL') {
      return branches.find((b) => b.id === selectedBranchId) || null;
    }
    return filteredBranches[0] || branches[0] || null;
  }, [selectedBranchId, filteredBranches, branches]);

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
      <div className="space-y-6">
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
            {/* Restaurant Selector */}
            {restaurants.length > 1 && (
              <div className="flex items-center gap-2 bg-surface border border-border rounded-xl px-3 py-1.5 text-xs font-semibold shadow-xs hover:border-text/30 transition-colors w-full sm:w-auto min-w-0">
                <Building2 className="w-3.5 h-3.5 text-muted shrink-0" />
                <select
                  aria-label="Select Restaurant"
                  className="bg-transparent border-none text-text font-semibold focus:outline-none text-xs cursor-pointer w-full sm:w-auto truncate"
                  value={selectedRestaurantId}
                  onChange={(e) => {
                    setSelectedRestaurantId(e.target.value);
                    setSelectedBranchId('ALL');
                  }}
                >
                  {restaurants.map((rest) => (
                    <option key={rest.id} value={rest.id} className="bg-surface text-text">
                      {rest.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Branch Selector */}
            {filteredBranches.length > 0 && (
              <div className="flex items-center gap-2 bg-surface border border-border rounded-xl px-3 py-1.5 text-xs font-semibold shadow-xs hover:border-text/30 transition-colors w-full sm:w-auto min-w-[160px]">
                <Store className="w-3.5 h-3.5 text-muted shrink-0" />
                <select
                  aria-label="Filter by Outlet"
                  className="bg-transparent border-none text-text font-semibold focus:outline-none text-xs cursor-pointer w-full sm:w-auto truncate"
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                >
                  <option value="ALL" className="bg-surface text-text">All Outlets</option>
                  {filteredBranches.map((br) => (
                    <option key={br.id} value={br.id} className="bg-surface text-text">
                      {br.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Audible Alert Sound Toggle */}
            <button
              type="button"
              onClick={() => {
                const nextMuted = !isMuted;
                setIsMuted(nextMuted);
                setSoundMuted(nextMuted);
                if (!nextMuted) {
                  playOrderChimeOnce();
                  toast.success('Audible order alerts enabled.');
                } else {
                  toast.info('Audible order alerts muted.');
                }
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer shadow-xs whitespace-nowrap shrink-0 ${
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
              className="rounded-xl shadow-xs text-xs font-bold"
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

        {mainView === 'tables' ? (
          currentBranch ? (
            <TableLiveView
              branch={currentBranch}
              onSelectOrder={(orderId) => {
                const ord = data.orders.find((o) => o.id === orderId);
                if (ord) setPrintingOrder(ord);
              }}
            />
          ) : (
            <div className="p-12 text-center text-xs text-muted bg-surface rounded-2xl border border-border">
              Please configure an outlet to view the live floor plan.
            </div>
          )
        ) : (
          <>
            {/* Date Range Filter Bar */}
            {(() => {
              const datePresets: { id: DatePreset; label: string }[] = [
                { id: 'TODAY', label: 'Today' },
                { id: 'YESTERDAY', label: 'Yesterday' },
                { id: 'THIS_WEEK', label: 'This Week' },
                { id: 'THIS_MONTH', label: 'This Month' },
                { id: 'CUSTOM', label: 'Custom Range' },
                { id: 'ALL', label: 'All Time' },
              ];
              const openCustomModal = () => {
                setDraftStartDate(customStartDate);
                setDraftEndDate(customEndDate);
                setIsCustomRangeOpen(true);
              };

              return (
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
                  {/* Mobile (<640px): Clean Date Dropdown */}
                  <div className="flex sm:hidden items-center gap-2 bg-surface border border-border rounded-xl px-3 py-2 text-xs font-semibold shadow-xs w-full">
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
                  <div className="hidden sm:flex flex-wrap items-center gap-1.5">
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
                className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
                onClick={() => setIsCustomRangeOpen(false)}
              >
                <div
                  className="w-full max-w-sm bg-surface border border-border rounded-2xl shadow-2xl p-5 space-y-4"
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
                      className="p-1 rounded-lg text-muted hover:text-text hover:bg-surface-2 cursor-pointer"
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
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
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

        {/* Modern Segmented Tab Bar */}
        <div className="p-1 bg-surface-2 border border-border rounded-2xl flex items-center gap-1 overflow-x-auto scrollbar-none shadow-xs">
          {[
            { id: 'PENDING', label: 'New Orders', count: data.counts.pending, alert: data.counts.pending > 0 },
            { id: 'PREPARING', label: 'In Kitchen', count: data.counts.preparing },
            { id: 'READY', label: 'Ready', count: data.counts.ready },
            { id: 'COMPLETED', label: 'Completed', count: data.counts.completed },
            { id: 'CANCELLED', label: 'Cancelled', count: data.counts.cancelled },
            { id: 'ALL', label: 'All Orders', count: data.counts.all },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-1.5 lg:flex-1 px-3 py-1.5 sm:py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  isActive
                    ? 'bg-surface text-text shadow-sm border border-border'
                    : 'text-muted hover:text-text hover:bg-surface/60 border border-transparent'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black tracking-tight ${
                    tab.alert
                      ? 'bg-primary text-white shadow-xs animate-pulse'
                      : isActive
                      ? 'bg-primary/10 text-primary'
                      : 'bg-surface border border-border/70 text-muted'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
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
        ) : viewMode === 'grid' ? (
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
                    <div className="p-4 space-y-3">
                      {/* Order Number & Table Badge */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-2xl font-black text-text tracking-tight">
                          #{order.orderNumber}
                        </span>

                        {order.orderType === 'DINE_IN' && (
                          <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-surface-2 border border-border text-text text-xs font-bold shadow-2xs">
                            <Utensils className="w-3.5 h-3.5 text-primary" />
                            <span>Table {order.tableNumber || '-'}</span>
                          </div>
                        )}
                      </div>

                      {/* Customer Info */}
                      <div className="flex items-center gap-1.5 text-xs text-muted font-medium">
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
                      <div className="space-y-2.5 pt-1">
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
                        <div className="p-3 rounded-2xl bg-surface-2 border border-border text-xs">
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
                      <div className="pt-2 border-t border-border space-y-1.5 text-xs">
                        <div className="flex justify-between text-muted">
                          <span>Items Total</span>
                          <span className="font-semibold text-text">{formatPrice(order.subtotal)}</span>
                        </div>
                        {Number(order.tax) > 0 && (
                          <div className="flex justify-between text-muted">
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
                      <div className="flex items-center justify-between pt-1">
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
                          className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 border transition-all ${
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
                              <span>{order.paymentMethod === 'UPI' ? 'UPI Verified' : 'Cash Paid'}</span>
                            </>
                          ) : (
                            <>
                              {order.paymentMethod === 'UPI' ? (
                                <Smartphone className="w-3.5 h-3.5 text-indigo-500" />
                              ) : (
                                <Clock className="w-3.5 h-3.5 text-warning" />
                              )}
                              <span>{order.paymentMethod === 'UPI' ? 'UPI Pending' : 'Cash Pending'}</span>
                            </>
                          )}
                        </button>
                      </div>

                      {/* Action Buttons */}
                      <div className="pt-2 space-y-2">
                        {order.status === 'PENDING' && can('orders', 'accept') && (
                          <button
                            type="button"
                            onClick={() => handleOpenPrepModal(order)}
                            disabled={isSubmittingAction}
                            className="w-full py-2.5 px-4 rounded-2xl font-bold text-sm bg-primary hover:bg-primary-hover text-on-primary shadow-xs flex items-center justify-center gap-2 active:scale-[0.99] transition-all cursor-pointer"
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
                            className="w-full py-2.5 px-4 rounded-2xl font-bold text-sm bg-primary hover:bg-primary-hover text-on-primary shadow-xs flex items-center justify-center gap-2 active:scale-[0.99] transition-all cursor-pointer"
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
                            className="w-full py-2.5 px-4 rounded-2xl font-bold text-sm bg-success hover:opacity-90 text-white shadow-xs flex items-center justify-center gap-2 active:scale-[0.99] transition-all cursor-pointer"
                          >
                            <Check className="w-4 h-4 text-white" />
                            <span>Complete Order</span>
                          </button>
                        )}

                        {/* Print Receipt Action */}
                        <button
                          type="button"
                          onClick={() => setPrintingOrder(order)}
                          className="w-full py-2.5 px-3 rounded-xl border border-border bg-surface-2/80 hover:bg-surface-2 font-bold text-xs text-text flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5 text-primary" />
                          <span>Print Receipt / Bill</span>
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
                            className="w-full py-1 text-xs font-bold text-danger hover:underline flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          >
                            <X className="w-3.5 h-3.5 text-danger" />
                            <span>Cancel Order</span>
                          </button>
                        )}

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
                              {order.paymentMethod === 'UPI' ? 'UPI' : 'Cash'} • {isPaid ? 'Paid' : 'Unpaid'}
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
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-surface border border-border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
              <div className="flex items-center gap-3 text-danger">
                <div className="w-10 h-10 rounded-xl bg-danger/10 flex items-center justify-center flex-shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-text">
                    Cancel Order #{cancellingOrder.orderNumber}?
                  </h3>
                  <p className="text-xs text-muted">
                    This order will be cancelled immediately and marked in the system.
                  </p>
                </div>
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
                      className="flex items-center gap-2 p-2.5 rounded-xl border border-border bg-surface hover:bg-surface-2 cursor-pointer text-xs"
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

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCancellingOrder(null)}
                  disabled={isSubmittingAction}
                >
                  Keep Order
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={handleConfirmCancel}
                  isLoading={isSubmittingAction}
                >
                  Confirm Cancellation
                </Button>
              </div>
            </div>
          </div>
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
