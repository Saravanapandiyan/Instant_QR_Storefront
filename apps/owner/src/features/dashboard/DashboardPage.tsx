import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Copy,
  Check,
  CheckCircle2,
  Circle,
  UtensilsCrossed,
  Clock,
  ChefHat,
  Bell,
  XCircle,
  ArrowRight,
  Printer,
  Plus,
  Coins,
  Utensils,
  ShoppingBag,
  Banknote,
  Smartphone,
  Store,
  MapPin,
  ChevronRight,
  TrendingUp,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { Button, toast } from '../../components/ui';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useBranches } from '../branches/hooks/useBranches';
import { useRestaurants } from '../restaurants/hooks/useRestaurants';
import { useCurrencyStore } from '../../store/useCurrencyStore';
import { useScope } from '../../hooks/useScope';
import { useAuthStore } from '../../store/useAuthStore';
import { usePermissions } from '../../hooks/usePermissions';
import { InstagramQRModal } from '../branches/components/InstagramQRModal';
import { ThermalReceiptModal } from '../orders/components/ThermalReceiptModal';
import { QuickSetupWizard } from '../quick-setup/QuickSetupWizard';
import { getProducts, getCategories } from '../menu/api/menu-api';
import { getOwnerSocket, joinRoom } from '../../lib/socket';
import { ordersApi, type Order } from '../orders/api/ordersApi';
import { useEncryptedBranchTokens } from '../../lib/urls';
import { ROUTES } from '../../constants/routes';
import type { Branch } from '@instant-qr/shared-types';
import { tableLabel } from '../../lib/utils';

function isLocalToday(isoDate: string): boolean {
  const d = new Date(isoDate);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function isLocalYesterday(isoDate: string): boolean {
  const d = new Date(isoDate);
  const y = new Date();
  y.setDate(y.getDate() - 1);
  return d.getFullYear() === y.getFullYear() && d.getMonth() === y.getMonth() && d.getDate() === y.getDate();
}

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [isQuickSetupOpen, setIsQuickSetupOpen] = useState(false);
  const [qrModalBranch, setQrModalBranch] = useState<Branch | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [acceptingOrderId, setAcceptingOrderId] = useState<string | null>(null);
  const [printingOrder, setPrintingOrder] = useState<Order | null>(null);
  const { formatPrice } = useCurrencyStore();
  // Phones: the newest orders first, only a few, with a link to the full list
  const isMobile = useIsMobile();
  const [showAllLive, setShowAllLive] = useState(false);
  const user = useAuthStore((state) => state.user);
  const { can } = usePermissions();

  // Fetch restaurants and branches
  const { restaurants, isLoading: isRestaurantsLoading } = useRestaurants();
  const { branches, isLoading: isBranchesLoading } = useBranches();

  // Auto-open Quick Setup Wizard on first-time signup when owner has 0 branches
  useEffect(() => {
    if (!isBranchesLoading && !isRestaurantsLoading && branches.length === 0) {
      try {
        const isDismissed = sessionStorage.getItem('instadine_quick_setup_dismissed');
        if (!isDismissed) {
          setIsQuickSetupOpen(true);
        }
      } catch {
        setIsQuickSetupOpen(true);
      }
    }
  }, [isBranchesLoading, isRestaurantsLoading, branches.length]);

  // Restaurant and outlet are chosen once in the top bar and shared by every page
  const {
    restaurant: scopedRestaurant,
    restaurantId: selectedRestaurantId,
    branchId: selectedBranchId,
    branch: scopedBranch,
    outlets,
    setRestaurantId,
    setBranchId,
  } = useScope();

  // The outlets shown: the chosen one, or all outlets of the chosen restaurant
  const filteredBranches = useMemo(
    () => (scopedBranch ? [scopedBranch] : outlets),
    [scopedBranch, outlets],
  );

  const restaurantIdsKey = restaurants.map((r) => r.id).sort().join(',');

  // Fetch real Digital Menu stats across restaurants
  const { data: menuStats, isLoading: isMenuLoading } = useQuery({
    queryKey: ['overview-menu-stats', user?.id, restaurantIdsKey],
    enabled: restaurants.length > 0 && !!user?.id,
    queryFn: async () => {
      const results = await Promise.all(
        restaurants.map(async (rest) => {
          const [prods, cats] = await Promise.all([
            getProducts(rest.id).catch(() => []),
            getCategories(rest.id).catch(() => []),
          ]);
          return { restaurantId: rest.id, productsCount: prods.length, categoriesCount: cats.length };
        }),
      );
      return results;
    },
  });

  const { totalDishes, totalCategories } = useMemo(() => {
    if (!menuStats || !Array.isArray(menuStats)) {
      return { totalDishes: 0, totalCategories: 0 };
    }
    const target = menuStats.filter((m) => m.restaurantId === selectedRestaurantId);

    return {
      totalDishes: target.reduce((sum, m) => sum + m.productsCount, 0),
      totalCategories: target.reduce((sum, m) => sum + m.categoriesCount, 0),
    };
  }, [menuStats, selectedRestaurantId]);

  // Orders of the restaurant chosen in the top bar. No timer: the list reloads when the server
  // reports a new or changed order, after a reconnect, and when the owner comes back to the tab.
  const canViewOrders = can('orders', 'view');
  const { data: allOrders = [], isLoading: isOrdersLoading } = useQuery({
    queryKey: ['overview-orders', user?.id, selectedRestaurantId],
    enabled: Boolean(selectedRestaurantId) && canViewOrders && !!user?.id,
    queryFn: async () => {
      const res = await ordersApi.getOrders(selectedRestaurantId).catch(() => ({ orders: [] as Order[] }));
      return [...(res.orders || [])].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
    },
  });

  // Totals worked out on the server (the list above holds only the latest orders). Same query
  // key prefix, so it reloads together with the list on every order event.
  const todayStartIso = (() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  })();
  const { data: orderSummary } = useQuery({
    queryKey: ['overview-orders', 'summary', user?.id, selectedRestaurantId, selectedBranchId, todayStartIso],
    enabled: Boolean(selectedRestaurantId) && canViewOrders && !!user?.id,
    queryFn: () =>
      ordersApi.getSummary(selectedRestaurantId, {
        branchId: selectedBranchId === 'ALL' ? undefined : selectedBranchId,
        todayStart: todayStartIso,
      }),
  });

  useEffect(() => {
    if (!selectedRestaurantId || !canViewOrders) return;
    const socket = getOwnerSocket();
    let timer = 0;
    // Several events often arrive together (accept, pay, prepare): reload once
    const reload = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['overview-orders'] });
      }, 600);
    };
    const release = joinRoom('restaurant', selectedRestaurantId);
    // Catch up after a reconnect (joinRoom rejoins the room itself)
    const onReconnect = () => reload();
    const onVisible = () => document.visibilityState === 'visible' && reload();
    socket.on('order:created', reload);
    socket.on('order:updated', reload);
    socket.on('connect', onReconnect);
    window.addEventListener('instadine:orders_updated', reload);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      release();
      socket.off('order:created', reload);
      socket.off('order:updated', reload);
      socket.off('connect', onReconnect);
      window.removeEventListener('instadine:orders_updated', reload);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [selectedRestaurantId, canViewOrders, queryClient]);

  const { getBranchStorefrontHref, getBranchDisplayPath } = useEncryptedBranchTokens(
    branches.map((b) => b.slug),
  );

  const handleCopyUrl = (slug: string) => {
    const fullUrl = getBranchStorefrontHref(slug);
    navigator.clipboard.writeText(fullUrl);
    setCopiedSlug(slug);
    toast.success('Customer storefront link copied!');
    setTimeout(() => setCopiedSlug(null), 2000);
  };

  const handleQuickAcceptOrder = async (order: Order) => {
    setAcceptingOrderId(order.id);
    try {
      await ordersApi.updateOrderStatus(order.id, 'PREPARING');
      toast.success(`Order #${order.orderNumber} accepted into kitchen!`);
      await queryClient.invalidateQueries({ queryKey: ['overview-orders'] });
    } catch (err: any) {
      toast.error(err.message || 'Failed to accept order.');
    } finally {
      setAcceptingOrderId(null);
    }
  };

  const handleGoToBranchMenu = (branch: Branch) => {
    setRestaurantId(branch.restaurantId);
    setBranchId(branch.id);
    navigate(`${ROUTES.MENU}?restaurantId=${branch.restaurantId}&branchId=${branch.id}`);
  };

  const handleGoToBranchOrders = (branch: Branch) => {
    setRestaurantId(branch.restaurantId);
    setBranchId(branch.id);
    navigate(`${ROUTES.ORDERS}?restaurantId=${branch.restaurantId}&branchId=${branch.id}`);
  };

  const filteredOrders = useMemo(() => {
    let list = allOrders.filter((o) => o.restaurantId === selectedRestaurantId);
    if (selectedBranchId !== 'ALL') {
      list = list.filter((o) => o.branchId === selectedBranchId);
    }
    return list;
  }, [allOrders, selectedRestaurantId, selectedBranchId]);

  // Phones: extra figures for today's cards (from orders already loaded)
  const phoneInsights = useMemo(() => {
    const today = filteredOrders.filter((o) => isLocalToday(o.createdAt));
    const notCancelled = filteredOrders.filter((o) => o.status !== 'CANCELLED');
    const todayValid = today.filter((o) => o.status !== 'CANCELLED');
    const yesterday = notCancelled.filter((o) => isLocalYesterday(o.createdAt));
    const sum = (list: Order[]) => list.reduce((acc, o) => acc + Number(o.totalAmount || 0), 0);
    const todaySales = sum(todayValid);
    const yesterdaySales = sum(yesterday);
    const unpaid = todayValid.filter((o) => o.paymentStatus !== 'PAID');
    return {
      salesChange: yesterdaySales > 0 ? Math.round(((todaySales - yesterdaySales) / yesterdaySales) * 100) : null,
      averageOrder: todayValid.length ? todaySales / todayValid.length : 0,
      itemsSold: todayValid.reduce(
        (acc, o) => acc + ((o.items || []) as any[]).reduce((n, item) => n + Number(item.quantity || 0), 0),
        0,
      ),
      unpaidAmount: sum(unpaid),
      unpaidCount: unpaid.length,
      cancelled: today.filter((o) => o.status === 'CANCELLED').length,
    };
  }, [filteredOrders]);


  // Compute wired metrics
  const {
    activeBranchesCount,
    todayOrdersCount,
    totalValidOrdersCount,
    activeQueueOrdersCount,
    todayActiveQueueCount,
    totalVolume,
    paidVolume,
    todayVolume,
    liveFeedOrders,
    dineInCount,
    todayDineInCount,
    cashCount,
    todayCashCount,
    cashCollected,
    todayCashCollected,
    onlineCount,
    todayOnlineCount,
    onlineCollected,
    todayOnlineCollected,
  } = useMemo(() => {
    const activeBranches = filteredBranches.filter((b) => b.isActive).length;
    const valid = filteredOrders.filter((o) => o.status !== 'CANCELLED');
    const todayAll = filteredOrders.filter((o) => isLocalToday(o.createdAt));
    const todayValid = valid.filter((o) => isLocalToday(o.createdAt));
    const activeStatuses = new Set<Order['status']>(['PENDING', 'CONFIRMED', 'PREPARING', 'READY']);
    const activeQueue = filteredOrders.filter((o) => activeStatuses.has(o.status));

    // Overview "Live orders" card strictly displays TODAY's orders
    const todayActiveQueue = todayAll.filter((o) => activeStatuses.has(o.status));
    const todayInactiveRecent = todayAll.filter((o) => !activeStatuses.has(o.status));
    const feed = [...todayActiveQueue, ...todayInactiveRecent].slice(0, 5);

    const sumTotal = valid.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    const sumPaid = valid
      .filter((o) => o.paymentStatus === 'PAID')
      .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    const sumToday = todayValid.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

    // 1. Dine-In Counts
    const dineInOrders = valid.filter((o) => o.orderType === 'DINE_IN');
    const todayDineInOrders = todayValid.filter((o) => o.orderType === 'DINE_IN');

    // 2. Cash vs Online Collections
    const isCashOrder = (o: Order) => o.paymentMethod === 'CASH' || (o.paymentMethod as string) === 'CASH_ON_COUNTER';
    const cashOrders = valid.filter(isCashOrder);
    const todayCashOrders = todayValid.filter(isCashOrder);
    const sumCashCollected = cashOrders
      .filter((o) => o.paymentStatus === 'PAID')
      .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    const sumTodayCashCollected = todayCashOrders
      .filter((o) => o.paymentStatus === 'PAID')
      .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

    const onlineOrders = valid.filter((o) => !isCashOrder(o));
    const todayOnlineOrders = todayValid.filter((o) => !isCashOrder(o));
    const sumOnlineCollected = onlineOrders
      .filter((o) => o.paymentStatus === 'PAID')
      .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    const sumTodayOnlineCollected = todayOnlineOrders
      .filter((o) => o.paymentStatus === 'PAID')
      .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

    // Totals: from the server summary when loaded (counts every order); the sums above only
    // cover the latest orders in the list, so they are just the fallback.
    const all = orderSummary?.allTime;
    const today = orderSummary?.today;
    if (all && today) {
      return {
        activeBranchesCount: activeBranches,
        todayOrdersCount: today.count,
        totalValidOrdersCount: all.count,
        activeQueueOrdersCount: activeQueue.length,
        todayActiveQueueCount: todayActiveQueue.length,
        totalVolume: all.volume,
        paidVolume: all.paidVolume,
        todayVolume: today.volume,
        liveFeedOrders: feed,
        dineInCount: all.dineInCount,
        todayDineInCount: today.dineInCount,
        cashCount: all.cashCount,
        todayCashCount: today.cashCount,
        cashCollected: all.cashCollected,
        todayCashCollected: today.cashCollected,
        onlineCount: all.onlineCount,
        todayOnlineCount: today.onlineCount,
        onlineCollected: all.onlineCollected,
        todayOnlineCollected: today.onlineCollected,
      };
    }

    return {
      activeBranchesCount: activeBranches,
      todayOrdersCount: todayValid.length,
      totalValidOrdersCount: valid.length,
      activeQueueOrdersCount: activeQueue.length,
      todayActiveQueueCount: todayActiveQueue.length,
      totalVolume: sumTotal,
      paidVolume: sumPaid,
      todayVolume: sumToday,
      liveFeedOrders: feed,
      dineInCount: dineInOrders.length,
      todayDineInCount: todayDineInOrders.length,
      cashCount: cashOrders.length,
      todayCashCount: todayCashOrders.length,
      cashCollected: sumCashCollected,
      todayCashCollected: sumTodayCashCollected,
      onlineCount: onlineOrders.length,
      todayOnlineCount: todayOnlineOrders.length,
      onlineCollected: sumOnlineCollected,
      todayOnlineCollected: sumTodayOnlineCollected,
    };
  }, [filteredBranches, filteredOrders, orderSummary]);

  // Derive checklist completion strictly from real loaded data
  const hasBranch = branches.length > 0;
  const hasMenuItems = totalDishes > 0;
  const hasPaymentsConnected = restaurants.length > 0; // Cash on Counter enabled by default
  const hasFirstOrder = allOrders.length > 0;

  const checklistItems = [
    { label: 'Create a branch', isDone: hasBranch, onStart: () => navigate(ROUTES.BRANCHES) },
    { label: 'Add menu items & categories', isDone: hasMenuItems, onStart: () => navigate(ROUTES.MENU) },
    { label: 'Connect payments', isDone: hasPaymentsConnected, onStart: () => navigate(ROUTES.PAYMENTS) },
    {
      label: 'Receive your first dine-in order',
      isDone: hasFirstOrder,
      onStart: () => {
        if (branches[0]) {
          setQrModalBranch(branches[0]);
        } else {
          navigate(ROUTES.BRANCHES);
        }
      },
    },
  ];

  const completedSteps = checklistItems.filter((i) => i.isDone).length;
  const allStepsComplete = completedSteps === checklistItems.length;

  const renderOrderStatusPill = (status: Order['status']) => {
    switch (status) {
      case 'PENDING':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary text-white">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            New Order
          </span>
        );
      case 'CONFIRMED':
      case 'PREPARING':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary-soft text-primary-soft-text border border-primary/20">
            <ChefHat className="w-3 h-3 text-primary" />
            In Kitchen
          </span>
        );
      case 'READY':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
            <Bell className="w-3 h-3 text-emerald-600" />
            Ready
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-2 text-muted border border-border">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            Completed
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-danger/10 text-danger border border-danger/20">
            <XCircle className="w-3 h-3" />
            Cancelled
          </span>
        );
    }
  };

  // Stat cards, shown above the orders on larger screens and below them on phones
  const statsBlock = (
    <>
        {/* Stats Row: 4 primary metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 md:gap-3.5">
          {/* Card 1: Total branches */}
          <div className="p-3 md:p-4 rounded-[12px] border border-border bg-surface shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-none min-w-0">
            <span className="text-[11px] md:text-xs font-medium text-muted uppercase tracking-normal md:tracking-wider">
              Total branches
            </span>
            <div className="text-[22px] md:text-[28px] font-bold text-text leading-tight my-1 truncate">
              {isBranchesLoading ? (
                <div className="h-7 w-12 bg-surface-2 rounded-[4px] animate-pulse my-1" />
              ) : (
                filteredBranches.length
              )}
            </div>
            <div className="text-[12px] font-medium text-success">
              {activeBranchesCount} active {activeBranchesCount === 1 ? 'location' : 'locations'}
            </div>
          </div>

          {/* Card 2: Digital Menu */}
          <div className="p-3 md:p-4 rounded-[12px] border border-border bg-surface shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-none min-w-0">
            <span className="text-[11px] md:text-xs font-medium text-muted uppercase tracking-normal md:tracking-wider">
              Digital Menu
            </span>
            <div className="text-[22px] md:text-[28px] font-bold text-text leading-tight my-1 truncate">
              {isMenuLoading ? (
                <div className="h-7 w-20 bg-surface-2 rounded-[4px] animate-pulse my-1" />
              ) : (
                `${totalDishes} ${totalDishes === 1 ? 'Dish' : 'Dishes'}`
              )}
            </div>
            <button
              type="button"
              onClick={() => navigate(ROUTES.MENU)}
              className="text-[12px] font-medium text-primary hover:underline cursor-pointer"
            >
              {totalCategories} {totalCategories === 1 ? 'category' : 'categories'} &bull; Manage dishes &rarr;
            </button>
          </div>

          {/* Card 3: Total Orders */}
          <div
            onClick={() => canViewOrders && navigate(ROUTES.ORDERS)}
            className={`p-4 rounded-[12px] border border-border bg-surface shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-none ${
              canViewOrders ? 'cursor-pointer hover:border-primary/40 transition-colors' : ''
            }`}
          >
            <span className="text-[11px] md:text-xs font-medium text-muted uppercase tracking-normal md:tracking-wider">
              Total orders
            </span>
            <div className="text-[22px] md:text-[28px] font-bold text-text leading-tight my-1 truncate">
              {isOrdersLoading && canViewOrders ? (
                <div className="h-7 w-12 bg-surface-2 rounded-[4px] animate-pulse my-1" />
              ) : canViewOrders ? (
                todayOrdersCount
              ) : (
                <span className="text-muted text-base font-medium">Restricted</span>
              )}
            </div>
            <div className="text-[12px] font-medium text-muted">
              {canViewOrders
                ? `today's orders • ${activeQueueOrdersCount} active in kitchen (${totalValidOrdersCount} total)`
                : 'view orders permission required'}
            </div>
          </div>

          {/* Card 4: Gross revenue */}
          <div className="p-3 md:p-4 rounded-[12px] border border-border bg-surface shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-none min-w-0">
            <span className="text-[11px] md:text-xs font-medium text-muted uppercase tracking-normal md:tracking-wider">
              Gross revenue
            </span>
            <div className="text-[22px] md:text-[28px] font-bold text-text leading-tight my-1 truncate">
              {isOrdersLoading && can('overview', 'viewSales') ? (
                <div className="h-7 w-20 bg-surface-2 rounded-[4px] animate-pulse my-1" />
              ) : can('overview', 'viewSales') ? (
                formatPrice(totalVolume)
              ) : (
                <span className="text-muted text-base font-medium">Restricted</span>
              )}
            </div>
            <div className="text-[12px] font-medium text-muted">
              {can('overview', 'viewSales')
                ? `${formatPrice(paidVolume)} paid • ${formatPrice(todayVolume)} today`
                : 'view sales permission required'}
            </div>
          </div>
        </div>

        {/* Channels & Payment Breakdown Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 md:gap-4">
          {/* Card 5: Dine-in Orders */}
          <div className="p-3 md:p-4 rounded-[12px] border border-border bg-surface shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-none min-w-0">
            <div className="flex items-center justify-between text-muted">
              <span className="text-xs font-medium uppercase tracking-wider">Dine-in orders</span>
              <div className="w-7 h-7 rounded-lg bg-primary-soft text-primary-soft-text flex items-center justify-center">
                <Utensils size={14} />
              </div>
            </div>
            <div className="text-[26px] font-bold text-text leading-tight my-1">
              {isOrdersLoading ? (
                <div className="h-7 w-12 bg-surface-2 rounded-[4px] animate-pulse my-1" />
              ) : (
                todayDineInCount
              )}
            </div>
            <div className="text-[12px] font-medium text-muted">
              in-store today &bull; {dineInCount} all-time
            </div>
          </div>

          {/* Card 7: Cash on Counter */}
          <div className="p-3 md:p-4 rounded-[12px] border border-border bg-surface shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-none min-w-0">
            <div className="flex items-center justify-between text-muted">
              <span className="text-xs font-medium uppercase tracking-wider">Cash on counter</span>
              <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center">
                <Banknote size={14} />
              </div>
            </div>
            <div className="text-[26px] font-bold text-text leading-tight my-1">
              {isOrdersLoading ? (
                <div className="h-7 w-16 bg-surface-2 rounded-[4px] animate-pulse my-1" />
              ) : (
                formatPrice(todayCashCollected)
              )}
            </div>
            <div className="text-[12px] font-medium text-muted">
              {todayCashCount} cash orders today &bull; {formatPrice(cashCollected)} total
            </div>
          </div>

          {/* Card 8: Online / UPI Payments */}
          <div className="p-3 md:p-4 rounded-[12px] border border-border bg-surface shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-none min-w-0">
            <div className="flex items-center justify-between text-muted">
              <span className="text-xs font-medium uppercase tracking-wider">Online & UPI payments</span>
              <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                <Smartphone size={14} />
              </div>
            </div>
            <div className="text-[26px] font-bold text-text leading-tight my-1">
              {isOrdersLoading ? (
                <div className="h-7 w-16 bg-surface-2 rounded-[4px] animate-pulse my-1" />
              ) : (
                formatPrice(todayOnlineCollected)
              )}
            </div>
            <div className="text-[12px] font-medium text-muted">
              {todayOnlineCount} online orders today &bull; {formatPrice(onlineCollected)} total
            </div>
          </div>
        </div>
    </>
  );

  // The same restaurant the top banner uses for its credit warning
  const creditRestaurant = scopedRestaurant || restaurants[0];

  return (
    <DashboardLayout
      branchCount={branches.length}
      restaurantCount={restaurants.length}
    >
      {/* On phones the live orders come first; on larger screens the order is unchanged */}
      <div className="flex flex-col gap-4 md:gap-6">
        {/* Clean, Compact Dashboard Header */}
        {/* Phones: hidden, the title and the restaurant/outlet choice are in the top bar */}
        <div className="order-1 hidden md:flex flex-row md:items-center md:justify-between gap-2 md:gap-4">
          <div className="hidden md:block min-w-0">
            <h1 className="text-xl sm:text-2xl font-semibold text-text tracking-tight">
              Overview
            </h1>
            <p className="text-xs sm:text-sm text-muted">
              Manage your branches, digital QR table stands, and orders.
            </p>
          </div>
          <div className="hidden md:flex flex-wrap md:flex-nowrap items-center gap-2.5 md:w-auto shrink-0">
            {/* Prepaid Credits Balance Button */}
            <button
              type="button"
              onClick={() => navigate(ROUTES.BILLING)}
              className="h-10 md:h-auto flex items-center justify-between sm:justify-start gap-2 px-3 md:px-3.5 py-2 rounded-xl border border-border bg-surface text-text hover:bg-surface-2 transition-all cursor-pointer shadow-2xs whitespace-nowrap"
              title="View Prepaid Credit Balance & Recharge"
            >
              <span className="flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-primary shrink-0" />
                <span className="text-xs font-black">
                  {typeof creditRestaurant?.creditBalance === 'number'
                    ? `${creditRestaurant.creditBalance} Credits`
                    : 'Credits'}
                </span>
              </span>
              <span className="hidden sm:inline text-[10px] text-primary font-bold hover:underline">
                Recharge &rarr;
              </span>
            </button>

            {branches.length === 0 && (
              <button
                type="button"
                onClick={() => setIsQuickSetupOpen(true)}
                className="flex-1 sm:flex-initial justify-center px-4 py-2 rounded-xl bg-primary text-white font-bold text-xs shadow-md hover:bg-primary/90 transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                5-Min Setup (AI) &rarr;
              </button>
            )}
          </div>
        </div>

        {/* 5-Minute Setup Action Banner */}
        {branches.length === 0 && (
          <div className="order-3 p-4 md:p-5 rounded-2xl bg-gradient-to-r from-primary/15 via-primary/5 to-surface border border-primary/25 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 md:gap-4 shadow-sm">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="min-w-0">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 whitespace-nowrap mb-1.5">
                  100 free credits included
                </span>
                <h3 className="text-sm sm:text-base font-bold text-text">
                  <span className="md:hidden">Set up your storefront in minutes</span>
                  <span className="hidden md:inline">Launch Storefront in 5 Minutes (AI-Powered)</span>
                </h3>
                <p className="text-xs text-muted mt-0.5">
                  <span className="md:hidden">Snap your menu; AI adds the dishes, descriptions and photos.</span>
                  <span className="hidden md:inline">
                    Upload your paper menu photo &mdash; Smart AI extracts dishes, auto-generates descriptions, and pairs appetizing food photos!
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsQuickSetupOpen(true)}
              className="min-h-11 md:min-h-0 justify-center px-5 py-2.5 rounded-xl bg-primary text-white font-bold text-xs shadow-md hover:bg-primary/90 transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              Start quick setup &rarr;
            </button>
          </div>
        )}

        {/* Larger screens: the stats above the orders, as before */}
        <div className="order-5 md:order-4 hidden md:block space-y-6">
{statsBlock}
        </div>

        {/* Responsive Layout: 2:1 when setup checklist is active, Full-Width once setup steps complete */}
        <div className="order-4 md:order-6 grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Main Content: Live Orders & Branches */}
          <div className={allStepsComplete ? 'lg:col-span-3 space-y-6' : 'lg:col-span-2 space-y-6'}>
            {/* Phones: today's figures first, then the live orders */}
            <div className="md:hidden space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h2 className="text-base font-bold text-text">Today</h2>
                  <button
                    type="button"
                    onClick={() => navigate(ROUTES.BILLING)}
                    className="h-8 px-2.5 rounded-lg border border-border bg-surface-2 flex items-center gap-1.5 text-xs font-bold text-text cursor-pointer"
                    aria-label="Credits balance, open plans and credits"
                  >
                    <Coins className="w-3.5 h-3.5 text-primary" />
                    {typeof creditRestaurant?.creditBalance === 'number' ? `${creditRestaurant.creditBalance} credits` : 'Credits'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: 'Orders', value: String(todayOrdersCount), icon: ShoppingBag, tone: 'bg-primary/10 text-primary' },
                    { label: 'In progress', value: String(todayActiveQueueCount), icon: ChefHat, tone: 'bg-orange-500/10 text-orange-600' },
                    {
                      label: 'Sales',
                      value: formatPrice(todayVolume),
                      icon: Coins,
                      tone: 'bg-amber-500/10 text-amber-600',
                      note:
                        phoneInsights.salesChange === null
                          ? undefined
                          : `${phoneInsights.salesChange >= 0 ? '▲' : '▼'} ${Math.abs(phoneInsights.salesChange)}% vs yesterday`,
                      noteTone: (phoneInsights.salesChange ?? 0) >= 0 ? 'text-emerald-600' : 'text-danger',
                    },
                    { label: 'Dine-in orders', value: String(todayDineInCount), icon: Utensils, tone: 'bg-sky-500/10 text-sky-600' },
                    { label: 'Cash collected', value: formatPrice(todayCashCollected), icon: Banknote, tone: 'bg-emerald-500/10 text-emerald-600' },
                    { label: 'UPI / online', value: formatPrice(todayOnlineCollected), icon: Smartphone, tone: 'bg-indigo-500/10 text-indigo-500' },
                    { label: 'Average order', value: formatPrice(phoneInsights.averageOrder), icon: TrendingUp, tone: 'bg-teal-500/10 text-teal-600' },
                    { label: 'Items sold', value: String(phoneInsights.itemsSold), icon: UtensilsCrossed, tone: 'bg-rose-500/10 text-rose-500' },
                    {
                      label: 'Not paid yet',
                      value: formatPrice(phoneInsights.unpaidAmount),
                      icon: Clock,
                      tone: 'bg-yellow-500/10 text-yellow-600',
                      note: phoneInsights.unpaidCount ? `${phoneInsights.unpaidCount} ${phoneInsights.unpaidCount === 1 ? 'order' : 'orders'}` : undefined,
                      noteTone: 'text-muted',
                    },
                    { label: 'Cancelled', value: String(phoneInsights.cancelled), icon: XCircle, tone: 'bg-red-500/10 text-red-500' },
                  ].map((tile) => {
                    const Icon = tile.icon;
                    return (
                      <div key={tile.label} className="rounded-2xl border border-border bg-surface p-3.5 min-w-0 min-h-[104px] flex flex-col justify-between gap-2">
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-muted leading-tight">{tile.label}</span>
                          <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${tile.tone}`}>
                            <Icon size={18} />
                          </span>
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xl font-bold text-text leading-tight tabular-nums break-all">{tile.value}</span>
                          {'note' in tile && tile.note && (
                            <span className={`block text-[10px] font-semibold leading-tight mt-0.5 ${tile.noteTone}`}>{tile.note}</span>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>

            {/* 1) Live Orders Card (Today Only): larger screens; phones use Live Orders */}
            <div className="hidden md:block p-5 rounded-[12px] border border-border bg-surface shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-none">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-success animate-pulse shrink-0" />
                  <h2 className="text-base font-semibold text-text tracking-tight whitespace-nowrap">
                    Live orders
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-2 text-muted border border-border whitespace-nowrap">
                    Today
                  </span>
                  {todayActiveQueueCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary/10 text-primary whitespace-nowrap">
                      {todayActiveQueueCount} active
                    </span>
                  )}
                </div>
                {canViewOrders && (
                  <button
                    type="button"
                    onClick={() => navigate(ROUTES.ORDERS)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <span>Open kitchen queue</span>
                    <ArrowRight size={13} />
                  </button>
                )}
              </div>

              {isOrdersLoading && canViewOrders ? (
                <div className="space-y-2.5">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-16 rounded-xl bg-surface-2 animate-pulse" />
                  ))}
                </div>
              ) : liveFeedOrders.length > 0 && canViewOrders ? (
                <div className="space-y-2.5">
                  {(isMobile && !showAllLive
                    ? [...liveFeedOrders]
                        .sort((a, b) => Number(['COMPLETED', 'CANCELLED'].includes(a.status)) - Number(['COMPLETED', 'CANCELLED'].includes(b.status)))
                        .slice(0, 3)
                    : liveFeedOrders
                  ).map((order) => {
                    const itemSummary = order.items
                      .slice(0, 2)
                      .map((it) => `${it.quantity}× ${it.productName}`)
                      .join(', ');
                    const extraCount = order.items.length > 2 ? ` +${order.items.length - 2} more` : '';

                    return (
                      <div
                        key={order.id}
                        className="p-3.5 rounded-xl border border-border bg-surface-2/40 hover:bg-surface-2/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-text">
                              #{order.orderNumber}
                            </span>
                            {renderOrderStatusPill(order.status)}
                            {order.tableNumber && (
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-primary-soft text-primary-soft-text">
                                {tableLabel(order.tableNumber)}
                              </span>
                            )}
                            <span className="text-[11px] font-medium text-muted">
                              {order.branch?.name}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                            <span className="font-semibold text-text">{order.customerName}</span>
                            <span>&bull;</span>
                            <span className="truncate max-w-[260px]">
                              {itemSummary}
                              {extraCount}
                            </span>
                            <span>&bull;</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock size={11} />
                              {new Date(order.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                          <div className="text-left sm:text-right">
                            <div className="text-sm font-bold text-text">
                              {formatPrice(order.totalAmount)}
                            </div>
                            <div
                              className={`text-[10px] font-semibold ${
                                order.paymentStatus === 'PAID'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {order.paymentStatus === 'PAID' ? 'Cash Paid' : 'Cash Pending'}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setPrintingOrder(order)}
                            className="p-1.5 rounded-lg text-text bg-surface-2 hover:bg-border transition-colors border border-border cursor-pointer"
                            title="Print Thermal Receipt"
                          >
                            <Printer size={15} className="text-primary" />
                          </button>

                          {order.status === 'PENDING' && can('orders', 'update') ? (
                            <Button
                              variant="primary"
                              size="sm"
                              isLoading={acceptingOrderId === order.id}
                              onClick={() => handleQuickAcceptOrder(order)}
                            >
                              Accept
                            </Button>
                          ) : (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => navigate(ROUTES.ORDERS)}
                            >
                              View
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {isMobile && !showAllLive && liveFeedOrders.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setShowAllLive(true)}
                      className="w-full min-h-11 rounded-xl border border-border bg-surface-2 text-sm font-semibold text-primary cursor-pointer"
                    >
                      Show all {liveFeedOrders.length} orders today
                    </button>
                  )}
                </div>
              ) : (
                /* Empty state: when no orders exist today */
                <div className="border border-dashed border-border rounded-[10px] p-8 text-center bg-surface-2/40">
                  <div className="w-9 h-9 rounded-[8px] bg-primary-soft text-primary-soft-text flex items-center justify-center mx-auto mb-2.5">
                    <UtensilsCrossed size={18} />
                  </div>
                  <h3 className="text-sm font-semibold text-text">
                    No orders today yet
                  </h3>
                  <p className="text-xs text-muted mt-0.5 mb-4 max-w-sm mx-auto">
                    Orders placed by diners via QR stands today will appear here in real time.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="whitespace-nowrap"
                      onClick={() => {
                        if (branches[0]) {
                          setQrModalBranch(branches[0]);
                        } else {
                          navigate(ROUTES.BRANCHES);
                        }
                      }}
                    >
                      Print QR stands
                    </Button>
                    {allOrders.length > 0 && canViewOrders && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="whitespace-nowrap"
                        onClick={() => navigate(ROUTES.ORDERS)}
                      >
                        View all orders
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 2) Your Branches Section: larger screens; phones use the Branches page */}
            <div className="hidden md:block space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-text tracking-tight">
                  Your branches {restaurants.length > 1 || selectedBranchId !== 'ALL' ? `(${filteredBranches.length})` : ''}
                </h2>
                <button
                  type="button"
                  onClick={() => navigate(ROUTES.BRANCHES)}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  View all {filteredBranches.length > (allStepsComplete ? 6 : 4) ? `(${filteredBranches.length})` : ''}
                </button>
              </div>

              {filteredBranches.length === 0 && !isBranchesLoading && (
                <div className="border border-dashed border-border rounded-[12px] p-8 text-center bg-surface">
                  <p className="text-sm text-muted">
                    {branches.length === 0
                      ? 'No branches created yet. Use 5-Min Setup, or open the Branches page to add your first location.'
                      : 'No branches match the selected concept or outlet filter.'}
                  </p>
                </div>
              )}

              {filteredBranches.length > 0 && (
                <div
                  className={
                    allStepsComplete
                      ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
                      : 'grid grid-cols-1 md:grid-cols-2 gap-4'
                  }
                >
                  {filteredBranches.slice(0, allStepsComplete ? 6 : 4).map((branch) => (
                    <div
                      key={branch.id}
                      className="p-4 rounded-[12px] border border-border bg-surface shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-none flex flex-col justify-between"
                    >
                      {/* Clean Branch Header (QR thumbnail removed) */}
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-text truncate">
                            {branch.name}
                          </h3>
                          <div className="flex items-center gap-1.5 text-xs font-medium shrink-0">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                branch.isActive ? 'bg-success' : 'bg-muted'
                              }`}
                            />
                            <span className={branch.isActive ? 'text-success' : 'text-muted'}>
                              {branch.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                        </div>

                        {branch.address && (
                          <p className="text-xs text-muted truncate mt-1">
                            {branch.address}
                          </p>
                        )}

                        {/* Encrypted QR storefront link in a monospace pill with copy button */}
                        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-surface-2 text-muted font-mono text-[11px] mt-2.5 max-w-full">
                          <span className="truncate">{getBranchDisplayPath(branch.slug)}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(branch.slug)}
                            title="Copy branch link"
                            aria-label="Copy branch link"
                            className="text-muted hover:text-text cursor-pointer shrink-0"
                          >
                            {copiedSlug === branch.slug ? (
                              <Check size={12} className="text-success" />
                            ) : (
                              <Copy size={12} />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Wired quick action buttons */}
                      <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-border">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="w-full"
                          onClick={() => handleGoToBranchMenu(branch)}
                        >
                          Menu
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="w-full"
                          onClick={() => setQrModalBranch(branch)}
                        >
                          Print QR
                        </Button>
                        <Button
                          variant="primary-soft"
                          size="sm"
                          className="w-full"
                          onClick={() => handleGoToBranchOrders(branch)}
                        >
                          Orders
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column (1/3): "Get your restaurant live" checklist card */}
          {!allStepsComplete && (
            <div className="lg:col-span-1 p-5 rounded-[12px] border border-border bg-surface shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-none space-y-4">
              <div>
                <h2 className="text-base font-semibold text-text tracking-tight">
                  Get your restaurant live
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  {completedSteps} of {checklistItems.length} steps complete
                </p>

                {/* 6px progress bar (primary) */}
                <div className="w-full h-[6px] bg-surface-2 rounded-full overflow-hidden my-3">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-300"
                    style={{ width: `${(completedSteps / checklistItems.length) * 100}%` }}
                  />
                </div>
              </div>

              {/* 4 Checklist Steps */}
              <div className="space-y-3 pt-1">
                {checklistItems.map((step) => (
                  <div
                    key={step.label}
                    className="flex items-center justify-between text-xs gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {step.isDone ? (
                        <CheckCircle2 size={16} className="text-success shrink-0" />
                      ) : (
                        <Circle size={16} className="text-muted shrink-0" />
                      )}
                      <span
                        className={
                          step.isDone
                            ? 'text-muted line-through truncate'
                            : 'text-text font-medium truncate'
                        }
                      >
                        {step.label}
                      </span>
                    </div>

                    {!step.isDone && (
                      <button
                        type="button"
                        onClick={step.onStart}
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer shrink-0"
                      >
                        Start
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Storefront QR Studio Modal */}
      <InstagramQRModal
        branch={qrModalBranch}
        restaurant={
          qrModalBranch
            ? restaurants.find((r) => r.id === qrModalBranch.restaurantId) || null
            : null
        }
        isOpen={Boolean(qrModalBranch)}
        onClose={() => setQrModalBranch(null)}
      />

      {/* Thermal Receipt Print Modal */}
      <ThermalReceiptModal
        isOpen={Boolean(printingOrder)}
        onClose={() => setPrintingOrder(null)}
        order={printingOrder}
        restaurant={
          printingOrder
            ? restaurants.find((r) => r.id === printingOrder.restaurantId) || null
            : null
        }
        branch={
          printingOrder
            ? branches.find((b) => b.id === printingOrder.branchId) || null
            : null
        }
      />
      {/* 5-Minute Quick Setup Wizard */}
      {isQuickSetupOpen && (
        <QuickSetupWizard
          onComplete={() => {
            setIsQuickSetupOpen(false);
            try {
              sessionStorage.setItem('instadine_quick_setup_dismissed', '1');
            } catch {}
            queryClient.invalidateQueries();
          }}
          onCancel={() => {
            setIsQuickSetupOpen(false);
            try {
              sessionStorage.setItem('instadine_quick_setup_dismissed', '1');
            } catch {}
          }}
        />
      )}
    </DashboardLayout>
  );
};
