import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  Plus,
  Minus,
  ShoppingBag,
  ArrowRight,
  Sun,
  Moon,
  AlertCircle,
  Loader2,
  ChevronLeft,
  Banknote,
  User,
  Phone,
  Receipt,
  Bell,
  ChefHat,
  ChevronRight,
  QrCode,
  Globe,
  Volume2,
  ShieldCheck,
  Check,
  Smartphone,
  ExternalLink,
  HelpCircle,
  Menu,
  X,
  MapPin,
} from 'lucide-react';
import { InstallAppButton } from './InstallAppButton';
import { QRCodeSVG } from 'qrcode.react';
import { rememberStore, setStoreAsInstallTarget } from '../../lib/installTarget';
import {
  fetchStorefrontBySlug,
  fetchBranchBySlug,
  resolveQrToken,
  fetchPlatformBranding,
  type PlatformBranding,
  isNetworkError,
} from '../../api/storefrontApi.ts';
import { placeCashOrder } from '../../api/ordersApi.ts';
import { useStorefrontTheme } from '../../store/useStorefrontTheme.ts';
import { useCartStore } from '../../store/useCartStore.ts';
import { DishDetailModal } from './DishDetailModal.tsx';
import { OrderTrackingModal } from '../order/OrderTrackingModal.tsx';
import { SaveUpiQrButton, showOpenUpiApp, showSaveUpiQr, type UpiType } from '../../components/SaveUpiQrButton';
import { MyOrdersModal } from '../order/MyOrdersModal.tsx';
import { QRScannerModal } from '../landing/QRScannerModal.tsx';
import { CustomerHelpDrawer } from '../help/CustomerHelpDrawer.tsx';
import { useCustomerOrders } from '../order/useCustomerOrders.ts';
import {
  requestNotificationPermission,
  unlockCustomerAudio,
} from '../../utils/customerAudio.ts';
import type {
  StorefrontMenuData,
  StorefrontItem,
  StorefrontCategory,
} from '../../types/storefront.ts';

import { getAssetUrl } from '../../lib/assets.ts';
import { API_BASE } from '../../lib/apiBase.ts';
import { buildUpiLink, computeOrderTotals, formatMoney } from '../../lib/money.ts';
import { newRequestId } from '../../lib/requestId.ts';
import { closeOnBackdrop } from '../../lib/backdrop.ts';

const STOREFRONT_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', flag: '🇬🇧' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', flag: '🇮🇳' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', flag: '🇮🇳' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', flag: '🇮🇳' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളம்', flag: '🇮🇳' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', flag: '🇮🇳' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', flag: '🇪🇸' },
  { code: 'fr', name: 'French', nativeName: 'Français', flag: '🇫🇷' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', flag: '🇦🇪' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', flag: '🇲🇾' },
];

export function StorefrontPage() {
  const { branchSlug: paramBranchSlug, qrToken } = useParams<{
    branchSlug?: string;
    qrToken?: string;
  }>();
  const [resolvedBranchSlug, setResolvedBranchSlug] = useState<string | undefined>(paramBranchSlug);
  const [qrLockedTable, setQrLockedTable] = useState<string>('');
  const [storefrontToken, setStorefrontToken] = useState<string | null>(null);
  const branchSlug = paramBranchSlug || resolvedBranchSlug;
  const navigate = useNavigate();

  // Installing the app from here (or opening it later) starts at this restaurant
  useEffect(() => {
    if (!branchSlug) return;
    rememberStore(branchSlug);
    return setStoreAsInstallTarget(branchSlug);
  }, [branchSlug]);

  const [menuData, setMenuData] = useState<StorefrontMenuData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [branding, setBranding] = useState<PlatformBranding | null>(null);
  const [storefrontLanguages, setStorefrontLanguages] = useState(STOREFRONT_LANGUAGES);

  useEffect(() => {
    fetchPlatformBranding().then(setBranding).catch(() => {});
  }, []);

  useEffect(() => {
    fetch(`${API_BASE}/ai/supported-languages`)
      .then((res) => res.json())
      .then((data: any[]) => {
        if (Array.isArray(data) && data.length > 0) {
          const defaultEn = { code: 'en', name: 'English', nativeName: 'English', flag: '🇬🇧' };
          const merged = [defaultEn, ...data.filter((d) => d.code !== 'en')];
          setStorefrontLanguages(merged);
        }
      })
      .catch(() => {});
  }, []);

  // Online / Offline State Tracking for PWA resilience
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (branchSlug) {
        fetchStorefrontBySlug(branchSlug).then(setMenuData).catch(() => {});
      }
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [branchSlug]);

  // Localization / Multilingual
  const [selectedLanguage, setSelectedLanguage] = useState<string>(() => {
    return localStorage.getItem('instadine_customer_lang') || 'en';
  });

  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  // The checkout UPI QR, for "Save QR" (personal UPI IDs)
  const checkoutQrRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isLangMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setIsLangMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isLangMenuOpen]);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isMobileMenuOpen]);

  const getTranslatedItem = useCallback(
    (item: StorefrontItem | null) => {
      if (!item) return { name: '', description: '' };
      if (!item.translations) {
        return { name: item.name, description: item.description };
      }
      const trans = (item.translations as any)[selectedLanguage];
      return {
        name: trans?.name || item.name,
        description: trans?.description || item.description,
      };
    },
    [selectedLanguage],
  );

  const getTranslatedCategory = useCallback(
    (category: StorefrontCategory | null) => {
      if (!category) return { name: '', description: '' };
      if (!category.translations) {
        return { name: category.name, description: category.description };
      }
      const trans = (category.translations as any)[selectedLanguage];
      return {
        name: trans?.name || category.name,
        description: trans?.description || category.description,
      };
    },
    [selectedLanguage],
  );

  // Filters
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Mobile category pills ref & centering
  const mobileCategoryPillsRef = useRef<HTMLDivElement>(null);

  const centerCategoryPill = useCallback((categoryId: string) => {
    requestAnimationFrame(() => {
      if (!mobileCategoryPillsRef.current) return;
      const container = mobileCategoryPillsRef.current;
      const activePill = container.querySelector<HTMLElement>(`[data-category-id="${categoryId}"]`);
      if (!activePill) return;

      const containerRect = container.getBoundingClientRect();
      const pillRect = activePill.getBoundingClientRect();
      const relativePillLeft = pillRect.left - containerRect.left + container.scrollLeft;
      const targetScrollLeft = relativePillLeft - container.clientWidth / 2 + pillRect.width / 2;

      container.scrollTo({
        left: Math.max(0, targetScrollLeft),
        behavior: 'smooth',
      });
    });
  }, []);

  const handleCategorySelect = (categoryId: string) => {
    setSelectedCategory(categoryId);
    centerCategoryPill(categoryId);
  };

  useEffect(() => {
    centerCategoryPill(selectedCategory);
  }, [selectedCategory, menuData, centerCategoryPill]);

  // Mobile cart drawer open/close
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  // Dish Details & Customization Modal
  const [selectedDishForModal, setSelectedDishForModal] = useState<StorefrontItem | null>(null);

  // Cart store
  const {
    items: storedCartItems,
    addItem,
    addItemWithDetails,
    updateQuantity,
    getItemQuantity,
    getItemNotes,
    clearCart,
    bindToBranch,
    reconcileWithMenu,
  } = useCartStore();
  // Tells the customer about dishes taken out of the cart (sold out / removed from the menu)
  const [cartNotice, setCartNotice] = useState<string | null>(null);
  // One id per checkout attempt, so a retry after a network error cannot create a second order
  const checkoutAttemptRef = useRef<{ id: string; cartKey: string } | null>(null);

  // Checkout order form state
  const [searchParams] = useSearchParams();
  const rawTableParam = searchParams.get('table') || searchParams.get('t') || '';
  const isTableFromQr = Boolean(rawTableParam.trim() || qrLockedTable.trim());

  const [orderType, setOrderType] = useState<'DINE_IN' | 'TAKEAWAY'>(
    isTableFromQr ? 'DINE_IN' : 'DINE_IN',
  );
  const [tableNumber, setTableNumber] = useState<string>(rawTableParam);
  const [customerName, setCustomerName] = useState<string>(
    () => localStorage.getItem('iqr_customer_name') || '',
  );
  const [customerPhone, setCustomerPhone] = useState<string>(
    () => localStorage.getItem('iqr_customer_phone') || '',
  );
  const [cookingInstructions, setCookingInstructions] = useState<string>('');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'CASH' | 'UPI'>('UPI');
  const [isPlacingOrder, setIsPlacingOrder] = useState<boolean>(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [placedOrderId, setPlacedOrderId] = useState<string | null>(null);
  const [isMyOrdersOpen, setIsMyOrdersOpen] = useState<boolean>(false);

  // Customer Geofencing / In-Store Location State
  const [customerCoords, setCustomerCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationStatus, setLocationStatus] = useState<
    'idle' | 'requesting' | 'granted' | 'denied' | 'error'
  >('idle');

  const calculateDistanceMeters = useCallback(
    (lat1: number, lng1: number, lat2: number, lng2: number) => {
      const toRad = (deg: number) => (deg * Math.PI) / 180;
      const R = 6371000;
      const dLat = toRad(lat2 - lat1);
      const dLng = toRad(lng2 - lng1);
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) *
          Math.cos(toRad(lat2)) *
          Math.sin(dLng / 2) *
          Math.sin(dLng / 2);
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    },
    [],
  );

  const requestCustomerLocation = useCallback((): Promise<{
    lat: number;
    lng: number;
  } | null> => {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setLocationStatus('error');
        resolve(null);
        return;
      }
      setLocationStatus('requesting');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setCustomerCoords(coords);
          setLocationStatus('granted');
          setCheckoutError(null);
          resolve(coords);
        },
        (err) => {
          setLocationStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'error');
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
      );
    });
  }, []);

  // Prompt for location when storefront loads if branch has geofence enabled
  useEffect(() => {
    const b = menuData?.branch;
    if (
      b &&
      b.geofenceEnabled !== false &&
      b.latitude != null &&
      b.longitude != null &&
      locationStatus === 'idle'
    ) {
      requestCustomerLocation();
    }
  }, [menuData?.branch, locationStatus, requestCustomerLocation]);

  // Clear stale checkout errors on modal open/close and re-check location when opening
  useEffect(() => {
    setCheckoutError(null);
    const b = menuData?.branch;
    if (
      isMobileCartOpen &&
      b &&
      b.geofenceEnabled !== false &&
      b.latitude != null &&
      b.longitude != null &&
      !customerCoords
    ) {
      requestCustomerLocation();
    }
  }, [isMobileCartOpen]);

  // Cloudflare Turnstile state & invisible widget ref
  const [turnstileToken, setTurnstileToken] = useState<string>('');
  const turnstileWidgetRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetId = useRef<string | null>(null);

  useEffect(() => {
    // If table is scanned from QR, ensure order type is locked to DINE_IN
    if (isTableFromQr && rawTableParam) {
      setTableNumber(rawTableParam);
      setOrderType('DINE_IN');
    }
  }, [isTableFromQr, rawTableParam]);

  // Payment choice follows the restaurant's settings, also when they change while this page is open:
  // a method that was switched off is never kept, and the customer's own choice is kept otherwise
  const paymentChosenRef = useRef(false);
  const choosePayment = (method: 'CASH' | 'UPI') => {
    paymentChosenRef.current = true;
    setSelectedPaymentMethod(method);
  };
  useEffect(() => {
    if (!menuData?.restaurant) return;
    const cfg = (menuData.restaurant as any)?.paymentConfig || {};
    // UPI only moves Indian rupees
    const upiOn = Boolean(cfg.enableUpi && cfg.upiId) && (menuData.branch?.currency || 'INR') === 'INR';
    const cashOn = cfg.enableCash !== false;
    setSelectedPaymentMethod((current) => {
      if (current === 'UPI' && !upiOn) return 'CASH';
      if (current === 'CASH' && !cashOn && upiOn) return 'UPI';
      if (!paymentChosenRef.current) return upiOn ? 'UPI' : 'CASH';
      return current;
    });
  }, [menuData]);

  // Pick up changes the restaurant made (payment methods, stock, prices) when the customer comes
  // back to this page and when they open the cart, without reloading the page
  const refreshMenu = useCallback(() => {
    if (!branchSlug) return;
    fetchStorefrontBySlug(branchSlug).then(setMenuData).catch(() => {});
  }, [branchSlug]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshMenu();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refreshMenu]);
  useEffect(() => {
    if (isMobileCartOpen) refreshMenu();
  }, [isMobileCartOpen, refreshMenu]);

  // Initialize invisible Cloudflare Turnstile verification
  useEffect(() => {
    let timer: any;
    const initTurnstile = () => {
      if (
        typeof window !== 'undefined' &&
        (window as any).turnstile &&
        turnstileWidgetRef.current &&
        !turnstileWidgetId.current
      ) {
        try {
          turnstileWidgetId.current = (window as any).turnstile.render(turnstileWidgetRef.current, {
            sitekey: (import.meta.env as any).VITE_TURNSTILE_SITE_KEY || '1x00000000000000000000AA', // Official always-pass Cloudflare invisible test key
            callback: (token: string) => {
              setTurnstileToken(token);
            },
            'expired-callback': () => {
              setTurnstileToken('');
              if (turnstileWidgetId.current) {
                (window as any).turnstile.reset(turnstileWidgetId.current);
              }
            },
            appearance: 'interaction-only',
          });
        } catch (e) {
          console.warn('Turnstile initialization notice:', e);
        }
      }
    };

    if (isMobileCartOpen) {
      timer = setTimeout(initTurnstile, 400);
    }
    return () => clearTimeout(timer);
  }, [isMobileCartOpen]);

  // Customer order session store
  const {
    orders: customerOrders,
    activeOrder,
    activeOrders,
    readyOrders,
    savePlacedOrder,
    updateOrderStatus,
  } = useCustomerOrders(branchSlug);

  // Every open order is watched live (and rings when ready) inside useCustomerOrders

  // Load menu data (supporting both legacy /r/:branchSlug and encrypted /s/:qrToken)
  useEffect(() => {
    if (!qrToken && !paramBranchSlug) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    if (qrToken) {
      resolveQrToken(qrToken)
        .then(async (resolved) => {
          if (cancelled) return;
          setResolvedBranchSlug(resolved.branchSlug);
          setStorefrontToken(resolved.storefrontToken);
          if (resolved.tableNumber) {
            setQrLockedTable(resolved.tableNumber);
            setTableNumber(resolved.tableNumber);
            setOrderType('DINE_IN');
          } else {
            setQrLockedTable('');
          }
          const data = await fetchStorefrontBySlug(resolved.branchSlug, { allowOfflineCache: true });
          if (!cancelled) {
            setMenuData(data);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            console.error(err);
            setError(err.message || 'Unable to load menu.');
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else if (paramBranchSlug) {
      setResolvedBranchSlug(paramBranchSlug);
      setQrLockedTable('');
      fetchStorefrontBySlug(paramBranchSlug, { allowOfflineCache: true })
        .then((data) => {
          if (!cancelled) {
            setMenuData(data);
            if (data.storefrontToken) {
              setStorefrontToken(data.storefrontToken);
            }
          }
        })
        .catch((err) => {
          if (!cancelled) {
            console.error(err);
            setError(err.message || 'Unable to load menu.');
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [paramBranchSlug, qrToken]);

  // The cart belongs to this branch only, and keeps only dishes the current menu still sells
  useEffect(() => {
    if (!menuData?.branch?.id) return;
    bindToBranch(menuData.branch.id);
    const removed = reconcileWithMenu(menuData.items || []);
    if (removed.length > 0) {
      const soldOut = removed.filter((r) => r.reason === 'sold-out').map((r) => r.name);
      const gone = removed.filter((r) => r.reason === 'not-on-menu').map((r) => r.name);
      const parts: string[] = [];
      if (soldOut.length) parts.push(`${soldOut.join(', ')} ${soldOut.length === 1 ? 'is' : 'are'} sold out`);
      if (gone.length) parts.push(`${gone.join(', ')} ${gone.length === 1 ? 'is' : 'are'} no longer on the menu`);
      setCartNotice(`Removed from your cart: ${parts.join('; ')}.`);
    }
  }, [menuData, bindToBranch, reconcileWithMenu]);

  useEffect(() => {
    if (!cartNotice) return;
    const t = window.setTimeout(() => setCartNotice(null), 9000);
    return () => window.clearTimeout(t);
  }, [cartNotice]);

  // Cart lines priced and named from the menu loaded now (never from when the dish was added)
  const cartItems = useMemo(() => {
    const byId = new Map((menuData?.items || []).map((i) => [i.id, i]));
    return storedCartItems.flatMap((ci) => {
      const item = byId.get(ci.item.id);
      if (!item || !item.isAvailable || item.isEnabled === false) return [];
      return [{ item, quantity: ci.quantity, notes: ci.notes }];
    });
  }, [menuData, storedCartItems]);

  // Dynamic Theme
  const { isDarkMode, toggleDarkMode } = useStorefrontTheme(menuData?.restaurant?.themeConfig);

  // Format currency
  const currencySymbol = useMemo(() => {
    const code = menuData?.branch?.currency || 'INR';
    if (code === 'INR') return '₹';
    if (code === 'USD') return '$';
    if (code === 'EUR') return '€';
    if (code === 'GBP') return '£';
    return code + ' ';
  }, [menuData]);

  // Filtered items
  const filteredItems = useMemo(() => {
    if (!menuData) return [];
    return menuData.items.filter((item) => {
      if (selectedCategory !== 'all' && item.categoryId !== selectedCategory) {
        return false;
      }
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesName = item.name.toLowerCase().includes(query);
        const matchesDesc = item.description?.toLowerCase().includes(query);
        return matchesName || matchesDesc;
      }
      return true;
    });
  }, [menuData, selectedCategory, searchQuery]);

  // Category counts
  const categoryCounts = useMemo(() => {
    if (!menuData) return {};
    const counts: Record<string, number> = { all: menuData.items.length };
    menuData.items.forEach((item) => {
      counts[item.categoryId] = (counts[item.categoryId] || 0) + 1;
    });
    return counts;
  }, [menuData]);

  if (loading) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6"
        style={{ backgroundColor: 'var(--sf-bg)', color: 'var(--sf-text)' }}
      >
        <Loader2 className="w-8 h-8 text-[var(--sf-primary)] animate-spin mb-3" />
        <p className="text-xs font-medium opacity-80">Loading digital menu...</p>
      </div>
    );
  }

  if (error || !menuData) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6 text-center"
        style={{ backgroundColor: 'var(--sf-bg)', color: 'var(--sf-text)' }}
      >
        <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center mb-3">
          <AlertCircle className="w-5 h-5" />
        </div>
        <h2 className="text-base font-bold mb-1">Branch Storefront Not Found</h2>
        <p className="text-[11px] opacity-75 max-w-sm mb-4">{error || 'Please check the QR link and try again.'}</p>
        <button
          onClick={() => navigate('/')}
          className="px-3.5 py-1.5 rounded-lg text-white text-xs font-semibold shadow-sm"
          style={{ backgroundColor: 'var(--sf-primary)' }}
        >
          Return to Scanner
        </button>
      </div>
    );
  }

  const { branch, restaurant, categories } = menuData;
  const unitPrice = (item: StorefrontItem) => Number(item.finalPrice || item.basePrice || 0);
  const rawSubtotal = cartItems.reduce((sum, ci) => sum + unitPrice(ci.item) * ci.quantity, 0);

  // Taxes are only applied if explicitly configured by the restaurant in payment settings
  const paymentConfig = (restaurant as any)?.paymentConfig || {};
  const isCashEnabled = paymentConfig.enableCash !== false; // default true
  // UPI links always carry cu=INR, so UPI is only offered where the branch charges in rupees
  const isInrBranch = (branch.currency || 'INR') === 'INR';
  const isUpiEnabled = Boolean(paymentConfig.enableUpi && paymentConfig.upiId) && isInrBranch;
  // Payee for paying a placed UPI order (shown on the tracking screen with the server's total)
  const upiPayment =
    paymentConfig.upiId && isInrBranch
      ? {
          restaurantId: restaurant.id,
          upiId: String(paymentConfig.upiId),
          payeeName: String(paymentConfig.upiName || restaurant.name || 'Restaurant'),
          restaurantName: restaurant.name || '',
          upiType: (paymentConfig.upiType === 'PERSONAL' || paymentConfig.upiType === 'MERCHANT' ? paymentConfig.upiType : '') as UpiType,
        }
      : null;

  const enableTax = Boolean(paymentConfig.enableTax);
  const taxRate =
    enableTax && typeof paymentConfig.taxRate === 'number' && paymentConfig.taxRate > 0
      ? paymentConfig.taxRate
      : 0;
  // Same rounding as the server, so the total shown is the total charged
  const totals = computeOrderTotals(rawSubtotal, taxRate);
  const subtotal = formatMoney(totals.subtotal);
  const tax = totals.tax;
  const grandTotal = formatMoney(totals.total);
  const totalItemCount = cartItems.reduce((sum, ci) => sum + ci.quantity, 0);

  // Checkout UPI card (QR + open-app button) for the cart total, as before
  const upiId = upiPayment?.upiId || '';
  const upiUrl = upiPayment
    ? buildUpiLink({
        upiId: upiPayment.upiId,
        payeeName: upiPayment.payeeName,
        amount: Number(totals.total),
        note: `Order at ${upiPayment.payeeName}`,
      })
    : '';

  const isTableValid = orderType !== 'DINE_IN' || Boolean(tableNumber.trim());
  const isNameValid = Boolean(customerName.trim());
  const isPhoneValid = Boolean(customerPhone.trim() && customerPhone.trim().length >= 7);
  const isFormValid = isTableValid && isNameValid && isPhoneValid && cartItems.length > 0;

  const activeCategoryName =
    selectedCategory === 'all'
      ? 'All Dishes'
      : (() => {
          const cat = categories.find((c) => c.id === selectedCategory);
          return cat ? getTranslatedCategory(cat).name : 'Dishes';
        })();

  return (
    <div
      className="min-h-screen flex flex-col font-sans transition-colors duration-200"
      style={{ backgroundColor: 'var(--sf-bg)', color: 'var(--sf-text)' }}
    >
      {/* =========================================================================
          TOP NAVBAR: Slim, reduced text sizes
         ========================================================================= */}
      <header
        className="hidden md:flex items-center justify-between px-4 lg:px-6 py-2.5 border-b sticky top-0 z-30 backdrop-blur-md"
        style={{
          backgroundColor: 'var(--sf-surface)',
          borderColor: 'var(--sf-border)',
        }}
      >
        {/* Left: Brand Avatar + Name + Location */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1 mr-3">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-base font-black shadow-sm shrink-0 overflow-hidden"
            style={{
              backgroundColor: 'var(--sf-primary)',
              color: 'var(--sf-primary-contrast)',
            }}
          >
            {(branch.logoUrl || restaurant.logoUrl) ? (
              <img
                src={getAssetUrl(branch.logoUrl || restaurant.logoUrl)!}
                alt={restaurant.name}
                className="w-full h-full object-cover"
              />
            ) : (
              restaurant.name ? restaurant.name.charAt(0).toUpperCase() : 'R'
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xs sm:text-sm font-bold tracking-tight leading-tight truncate" style={{ color: 'var(--sf-text)' }}>
                {restaurant.name}
              </h1>
              {tableNumber && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-primary/10 text-primary border border-primary/20 whitespace-nowrap shrink-0">
                  🍽️ {tableNumber.startsWith('Table') ? tableNumber : `Table ${tableNumber}`}
                </span>
              )}
            </div>
            {branch.address && (
              <p className="text-[10px] sm:text-[11px] mt-0.5 leading-none truncate" style={{ color: 'var(--sf-muted)' }}>
                {branch.address}
              </p>
            )}
          </div>
        </div>

        {/* Right: Search Input + Mode Toggle */}
        <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
          <div className="relative w-28 lg:w-44 xl:w-60">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes"
              className="w-full pl-7.5 pr-2.5 py-1.5 rounded-lg text-xs border focus:outline-none focus:ring-1 focus:ring-[var(--sf-primary)]"
              style={{
                backgroundColor: 'var(--sf-bg)',
                borderColor: 'var(--sf-border)',
                color: 'var(--sf-text)',
              }}
            />
          </div>

          {/* My Orders Button (Icon + Badge) */}
          <button
            onClick={() => setIsMyOrdersOpen(true)}
            aria-label="My Orders"
            className="p-2 rounded-lg border transition-all relative cursor-pointer shrink-0 flex items-center justify-center"
            style={{
              backgroundColor: activeOrder ? 'var(--sf-primary)' : 'var(--sf-surface)',
              borderColor: activeOrder ? 'var(--sf-primary)' : 'var(--sf-border)',
              color: activeOrder ? 'var(--sf-primary-contrast, #ffffff)' : 'var(--sf-text)',
            }}
            title="My Orders"
          >
            <Receipt className="w-4 h-4 shrink-0" />
            {customerOrders.length > 0 && (
              <span
                className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full text-[9px] font-black flex items-center justify-center shadow-xs"
                style={{
                  backgroundColor: activeOrder ? '#10b981' : 'var(--sf-primary)',
                  color: '#ffffff',
                }}
              >
                {customerOrders.length}
              </span>
            )}
          </button>

          {/* Scan another QR Button (Icon only) */}
          <button
            onClick={() => setIsScannerOpen(true)}
            aria-label="Scan QR"
            className="p-2 rounded-lg border transition-all cursor-pointer shrink-0 flex items-center justify-center"
            style={{
              backgroundColor: 'var(--sf-surface)',
              borderColor: 'var(--sf-border)',
              color: 'var(--sf-text)',
            }}
            title="Scan another table or restaurant QR"
          >
            <QrCode className="w-4 h-4 shrink-0" style={{ color: 'var(--sf-primary)' }} />
          </button>

          <InstallAppButton restaurantName={restaurant.name} />

          {/* Language Selector (Themed Popover) */}
          <div ref={langMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsLangMenuOpen((prev) => !prev)}
              aria-label="Select Menu Language"
              aria-expanded={isLangMenuOpen}
              className="p-2 rounded-lg border flex items-center justify-center cursor-pointer transition-colors"
              style={{
                backgroundColor: isLangMenuOpen ? 'var(--sf-primary)' : 'var(--sf-surface)',
                borderColor: isLangMenuOpen ? 'var(--sf-primary)' : 'var(--sf-border)',
                color: isLangMenuOpen ? 'var(--sf-primary-contrast, #ffffff)' : 'var(--sf-text)',
              }}
              title="Select Menu Language"
            >
              <Globe className="w-4 h-4 shrink-0" />
            </button>

            {isLangMenuOpen && (
              <div
                className="absolute right-0 top-full mt-2 w-44 rounded-xl border shadow-2xl py-1.5 z-50 max-h-72 overflow-y-auto"
                style={{
                  backgroundColor: 'var(--sf-surface)',
                  borderColor: 'var(--sf-border)',
                  color: 'var(--sf-text)',
                }}
              >
                {storefrontLanguages.map((l) => {
                  const isActive = selectedLanguage === l.code;
                  return (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => {
                        setSelectedLanguage(l.code);
                        localStorage.setItem('instadine_customer_lang', l.code);
                        setIsLangMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-semibold flex items-center justify-between gap-2 hover:opacity-80 transition-opacity cursor-pointer"
                      style={
                        isActive
                          ? {
                              backgroundColor: 'color-mix(in srgb, var(--sf-primary) 15%, transparent)',
                              color: 'var(--sf-primary)',
                            }
                          : undefined
                      }
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span>{l.flag}</span>
                        <span className="truncate">{l.nativeName}</span>
                      </span>
                      {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            onClick={() => setIsHelpOpen(true)}
            aria-label="Help & FAQs"
            className="p-2 rounded-lg border opacity-80 hover:opacity-100 transition-opacity cursor-pointer shrink-0 flex items-center justify-center"
            style={{
              backgroundColor: 'var(--sf-surface)',
              borderColor: 'var(--sf-border)',
              color: 'var(--sf-text)',
            }}
            title="Help & FAQs"
          >
            <HelpCircle className="w-4 h-4 shrink-0" />
          </button>

          <button
            onClick={toggleDarkMode}
            aria-label="Toggle theme"
            className="p-2 rounded-lg border opacity-80 hover:opacity-100 transition-opacity cursor-pointer shrink-0 flex items-center justify-center"
            style={{
              backgroundColor: 'var(--sf-surface)',
              borderColor: 'var(--sf-border)',
              color: 'var(--sf-text)',
            }}
            title="Toggle theme"
          >
            {isDarkMode ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />}
          </button>
        </div>
      </header>

      {/* =========================================================================
          MOBILE TOP HEADER (< 768px)
         ========================================================================= */}
      <div className="md:hidden px-3 sm:px-4 pt-3 pb-2">
        {/* Brand Row: logo, name, then table and address on one line; icons on the right */}
        <div className="flex items-center justify-between gap-2.5 mb-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-base font-bold shadow-sm shrink-0 overflow-hidden"
              style={{
                backgroundColor: 'var(--sf-primary)',
                color: 'var(--sf-primary-contrast)',
              }}
            >
              {(branch.logoUrl || restaurant.logoUrl) ? (
                <img
                  src={getAssetUrl(branch.logoUrl || restaurant.logoUrl)!}
                  alt={restaurant.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                restaurant.name ? restaurant.name.charAt(0).toUpperCase() : 'R'
              )}
            </div>

            <div className="min-w-0 flex-1">
              <h1 className="text-sm font-bold tracking-tight leading-tight truncate" style={{ color: 'var(--sf-text)' }}>
                {restaurant.name}
              </h1>
              {(tableNumber || branch.address) && (
                <div className="flex items-center gap-1.5 mt-1 min-w-0">
                  {tableNumber && (
                    <span className="px-1.5 py-px rounded-md text-[10px] font-bold bg-primary/10 text-primary border border-primary/25 whitespace-nowrap shrink-0">
                      {/^table/i.test(tableNumber) ? tableNumber : `Table ${tableNumber}`}
                    </span>
                  )}
                  {branch.address && (
                    <span className="text-[11px] truncate min-w-0" style={{ color: 'var(--sf-muted)' }}>
                      {branch.address}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <InstallAppButton restaurantName={restaurant.name} />
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="Open menu"
              className="w-10 h-10 rounded-xl border relative flex items-center justify-center transition-all cursor-pointer shrink-0"
              style={{
                backgroundColor: 'var(--sf-surface)',
                borderColor: 'var(--sf-border)',
                color: 'var(--sf-text)',
              }}
            >
              <Menu className="w-5 h-5" />
              {customerOrders.length > 0 && (
                <span
                  className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full text-[9px] font-black flex items-center justify-center shadow-xs"
                  style={{
                    backgroundColor: activeOrder ? '#10b981' : 'var(--sf-primary)',
                    color: '#ffffff',
                  }}
                >
                  {customerOrders.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Offline Cache Notice */}
        {(!isOnline || (menuData as any)?.isOfflineCached) && (
          <div className="mb-2 px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-500/30 text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-center justify-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
            <span>Offline Mode • Browsing saved menu cache</span>
          </div>
        )}

        {/* Search */}
        <div className="relative mb-2.5">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search dishes"
            className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs border focus:outline-none focus:ring-1 focus:ring-[var(--sf-primary)]"
            style={{
              backgroundColor: 'var(--sf-surface)',
              borderColor: 'var(--sf-border)',
              color: 'var(--sf-text)',
            }}
          />
        </div>

        {/* Horizontal Category Pills */}
        <div
          ref={mobileCategoryPillsRef}
          className="flex items-center gap-1.5 overflow-x-auto pb-1 mb-2 no-scrollbar scroll-smooth"
        >
          <button
            data-category-id="all"
            onClick={() => handleCategorySelect('all')}
            className="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all border shrink-0 cursor-pointer"
            style={
              selectedCategory === 'all'
                ? {
                    backgroundColor: 'var(--sf-primary)',
                    color: 'var(--sf-primary-contrast)',
                    borderColor: 'transparent',
                  }
                : {
                    backgroundColor: 'var(--sf-surface)',
                    borderColor: 'var(--sf-border)',
                    color: 'var(--sf-text)',
                  }
            }
          >
            All
          </button>

          {categories.map((cat) => (
            <button
              key={cat.id}
              data-category-id={cat.id}
              onClick={() => handleCategorySelect(cat.id)}
              className="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all border shrink-0 cursor-pointer"
              style={
                selectedCategory === cat.id
                  ? {
                      backgroundColor: 'var(--sf-primary)',
                      color: 'var(--sf-primary-contrast)',
                      borderColor: 'transparent',
                    }
                  : {
                      backgroundColor: 'var(--sf-surface)',
                      borderColor: 'var(--sf-border)',
                      color: 'var(--sf-text)',
                    }
              }
            >
              {getTranslatedCategory(cat).name}
            </button>
          ))}
        </div>

        {/* Section Title */}
        <div className="flex items-center justify-between mt-1 mb-2">
          <h2 className="text-sm font-bold" style={{ color: 'var(--sf-text)' }}>
            {activeCategoryName}
          </h2>
          <span className="text-[11px]" style={{ color: 'var(--sf-muted)' }}>
            {filteredItems.length} {filteredItems.length === 1 ? 'dish' : 'dishes'}
          </span>
        </div>
      </div>

      {/* Order Ready In-App Banners: one for every order that is ready (works on HTTP LAN and HTTPS) */}
      {readyOrders.length > 0 && !placedOrderId && (
        <div className="px-3 lg:px-6 pt-2.5 space-y-2">
          {readyOrders.map((ready) => (
            <button
              key={ready.id}
              type="button"
              onClick={() => setPlacedOrderId(ready.id)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-emerald-500/15 border-2 border-emerald-500 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer shadow-md"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-emerald-500 animate-bounce shrink-0" />
                <span className="truncate">🎉 Order #{ready.orderNumber} is ready · Tap to view</span>
              </span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          ))}
        </div>
      )}

      {/* In-Store Location Verification Banner (Desktop & Mobile) */}
      {branch.geofenceEnabled !== false &&
        branch.latitude != null &&
        branch.longitude != null &&
        locationStatus !== 'granted' && (
          <div className="px-3 lg:px-6 pt-2.5">
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 min-w-0">
                <MapPin className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="leading-snug">
                  {locationStatus === 'denied'
                    ? 'Location is blocked in your browser. Allow location in site settings, then click Enable.'
                    : `Enable location to verify you are within ${branch.orderRadiusMeters ?? 100}m of ${branch.name} before placing an order.`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => requestCustomerLocation()}
                disabled={locationStatus === 'requesting'}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {locationStatus === 'requesting'
                  ? 'Checking...'
                  : locationStatus === 'denied' || locationStatus === 'error'
                  ? 'Enable'
                  : 'Enable Location'}
              </button>
            </div>
          </div>
        )}

      {/* =========================================================================
          EXACT 15% / 60% / 25% SPLIT SCREEN (From 768px to 2560px)
          - 15% -> Category Sidebar (Left)
          - 60% -> Cards Grid (Center)
          - 25% -> Order Review Card (Right)
         ========================================================================= */}
      <div
        className="flex-1 w-full px-3 lg:px-6 py-4 flex flex-col md:grid gap-3 lg:gap-4"
        style={{
          gridTemplateColumns: 'minmax(0, 15fr) minmax(0, 60fr) minmax(0, 25fr)',
        }}
      >
        {/* ---------------------------------------------------------------------
            COLUMN 1 (15%): CATEGORY SIDEBAR
           --------------------------------------------------------------------- */}
        <aside className="hidden md:block w-full min-w-0">
          <div className="space-y-1 sticky top-16 max-h-[calc(100vh-5rem)] overflow-y-auto pr-1">
            <button
              onClick={() => handleCategorySelect('all')}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer"
              style={
                selectedCategory === 'all'
                  ? {
                      backgroundColor: 'var(--sf-surface)',
                      borderLeft: '3px solid var(--sf-primary)',
                      color: 'var(--sf-primary)',
                      fontWeight: 700,
                    }
                  : {
                      color: 'var(--sf-muted)',
                    }
              }
            >
              <span className="truncate">All</span>
              <span className="text-[10px] opacity-75 ml-1">{categoryCounts['all'] || 0}</span>
            </button>

            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => handleCategorySelect(cat.id)}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer"
                style={
                  selectedCategory === cat.id
                    ? {
                        backgroundColor: 'var(--sf-surface)',
                        borderLeft: '3px solid var(--sf-primary)',
                        color: 'var(--sf-primary)',
                        fontWeight: 700,
                      }
                    : {
                        color: 'var(--sf-muted)',
                      }
                }
              >
                <span className="truncate">{getTranslatedCategory(cat).name}</span>
                <span className="text-[10px] opacity-75 ml-1">{categoryCounts[cat.id] || 0}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* ---------------------------------------------------------------------
            COLUMN 2 (60%): DISH CARDS
           --------------------------------------------------------------------- */}
        <main className="w-full min-w-0">
          {/* Section Header */}
          <div className="hidden md:flex items-center justify-between mb-3">
            <h2 className="text-xs sm:text-sm font-bold whitespace-nowrap" style={{ color: 'var(--sf-text)' }}>
              {activeCategoryName}
            </h2>
            <span className="text-[11px]" style={{ color: 'var(--sf-muted)' }}>
              {filteredItems.length} {filteredItems.length === 1 ? 'dish' : 'dishes'}
            </span>
          </div>

          {/* -------------------------------------------------------------
              MOBILE DISH CARDS (< 768px)
             ------------------------------------------------------------- */}
          <div className={`md:hidden space-y-2.5 ${cartItems.length > 0 ? 'pb-20' : 'pb-4'}`}>
            {filteredItems.map((item) => {
              const qty = getItemQuantity(item.id);
              const isSoldOut = !item.isAvailable;
              const price = Number(item.finalPrice || item.basePrice || 0);
              const translated = getTranslatedItem(item);

              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedDishForModal(item)}
                  className={`rounded-xl border p-3 flex items-start justify-between gap-2.5 shadow-xs transition-all cursor-pointer hover:border-[var(--sf-primary)]/50 active:scale-[0.99] ${
                    isSoldOut ? 'opacity-70' : ''
                  }`}
                  style={{
                    backgroundColor: 'var(--sf-surface)',
                    borderColor: 'var(--sf-border)',
                  }}
                >
                  <div className="flex-1 min-w-0 pr-1">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <div
                        className={`w-3 h-3 border rounded-xs flex items-center justify-center shrink-0 ${
                          item.isVeg !== false ? 'border-emerald-600' : 'border-red-600'
                        }`}
                      >
                        <div
                          className={`w-1 h-1 rounded-full ${
                            item.isVeg !== false ? 'bg-emerald-600' : 'bg-red-600'
                          }`}
                        />
                      </div>

                      {item.isBestseller && (
                        <span className="px-1 py-0.2 rounded text-[8px] font-bold uppercase tracking-wide bg-amber-100 text-amber-900">
                          BESTSELLER
                        </span>
                      )}
                    </div>

                    <h3 className="font-bold text-xs sm:text-sm tracking-tight leading-snug truncate" style={{ color: 'var(--sf-text)' }}>
                      {translated.name}
                    </h3>

                    {translated.description && (
                      <p className="text-[10px] sm:text-[11px] line-clamp-1 mt-0.5 leading-relaxed" style={{ color: 'var(--sf-muted)' }}>
                        {translated.description}
                      </p>
                    )}

                    <p className="font-bold text-xs sm:text-sm mt-1.5" style={{ color: 'var(--sf-text)' }}>
                      {currencySymbol}
                      {formatMoney(price)}
                    </p>
                  </div>

                  <div className="relative w-24 h-24 rounded-xl overflow-hidden shrink-0 shadow-inner bg-gradient-to-tr from-[var(--sf-primary)] to-[var(--sf-primary)]/55 flex items-center justify-center">
                    {item.imageUrl && (
                      <img
                        src={getAssetUrl(item.imageUrl)!}
                        alt={item.name}
                        className="relative z-10 w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                    )}

                    {isSoldOut ? (
                      <div className="absolute inset-0 z-20 bg-black/60 flex items-center justify-center">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-white px-1.5 py-0.5 rounded bg-zinc-900/90">
                          SOLD OUT
                        </span>
                      </div>
                    ) : (
                      <div
                        className="absolute bottom-1 inset-x-1.5 z-20 flex justify-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {qty === 0 ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              addItem(item);
                            }}
                            className="w-full py-0.5 px-2 rounded-md text-[10px] font-bold uppercase tracking-wide shadow-sm active:scale-95 transition-transform text-center border"
                            style={{
                              backgroundColor: 'var(--sf-surface)',
                              color: 'var(--sf-primary)',
                              borderColor: 'var(--sf-border)',
                            }}
                          >
                            ADD
                          </button>
                        ) : (
                          <div
                            className="w-full py-0.5 rounded-md text-[10px] font-bold flex items-center justify-between shadow-sm"
                            style={{
                              backgroundColor: 'var(--sf-primary)',
                              color: 'var(--sf-primary-contrast)',
                            }}
                          >
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                updateQuantity(item.id, -1);
                              }}
                              className="px-1.5 py-0.5 hover:bg-black/10"
                            >
                              <Minus className="w-2.5 h-2.5" />
                            </button>
                            <span className="text-[10px]">{qty}</span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                updateQuantity(item.id, 1);
                              }}
                              className="px-1.5 py-0.5 hover:bg-black/10"
                            >
                              <Plus className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* -------------------------------------------------------------
              60% DESKTOP & TABLET DISH GRID (768px to 2560px)
              - 768px - 1280px: 2 wide columns
              - 1280px - 1536px: 3 wide columns
              - 1536px+: 4 wide columns
             ------------------------------------------------------------- */}
          <div className="hidden md:grid grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5 lg:gap-4 pb-8">
            {filteredItems.map((item) => {
              const qty = getItemQuantity(item.id);
              const isSoldOut = !item.isAvailable;
              const price = Number(item.finalPrice || item.basePrice || 0);
              const translated = getTranslatedItem(item);

              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedDishForModal(item)}
                  className={`rounded-xl border overflow-hidden flex flex-col justify-between shadow-xs transition-all cursor-pointer hover:border-[var(--sf-primary)]/50 hover:shadow-md active:scale-[0.99] ${
                    isSoldOut ? 'opacity-70' : ''
                  }`}
                  style={{
                    backgroundColor: 'var(--sf-surface)',
                    borderColor: 'var(--sf-border)',
                  }}
                >
                  {/* Compact Top Image Banner: Reduced height */}
                  <div className="relative aspect-[16/10] w-full bg-gradient-to-tr from-[var(--sf-primary)] to-[var(--sf-primary)]/55 flex items-center justify-center overflow-hidden shrink-0">
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-10 h-10 rounded-full border-2 border-white/40 flex items-center justify-center">
                        <div className="w-6 h-6 rounded-full border-2 border-white/60 flex items-center justify-center">
                          <div className="w-2 h-2 rounded-full bg-white/80" />
                        </div>
                      </div>
                    </div>

                    {item.imageUrl && (
                      <img
                        src={getAssetUrl(item.imageUrl)!}
                        alt={item.name}
                        className="relative z-10 w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                    )}

                    {/* Veg indicator badge */}
                    <div className="absolute top-2 left-2 bg-white/95 rounded-xs p-0.5 shadow-xs z-20">
                      <div
                        className={`w-3 h-3 border flex items-center justify-center ${
                          item.isVeg !== false ? 'border-emerald-600' : 'border-red-600'
                        }`}
                      >
                        <div
                          className={`w-1 h-1 rounded-full ${
                            item.isVeg !== false ? 'bg-emerald-600' : 'bg-red-600'
                          }`}
                        />
                      </div>
                    </div>

                    {isSoldOut && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full text-[8px] font-bold uppercase tracking-wide bg-zinc-900/90 text-white shadow-xs z-20">
                        SOLD OUT
                      </span>
                    )}
                  </div>

                  {/* Card Body: Reduced text sizes */}
                  <div className="p-3 flex flex-col justify-between flex-1">
                    <div>
                      <div className="flex items-start justify-between gap-1 mb-0.5">
                        <h3 className="font-bold text-xs sm:text-sm tracking-tight leading-snug truncate" style={{ color: 'var(--sf-text)' }}>
                          {translated.name}
                        </h3>
                        <span className="font-bold text-xs sm:text-sm whitespace-nowrap" style={{ color: 'var(--sf-text)' }}>
                          {currencySymbol}
                          {formatMoney(price)}
                        </span>
                      </div>

                      {translated.description && (
                        <p className="text-[10px] sm:text-[11px] line-clamp-1 leading-relaxed" style={{ color: 'var(--sf-muted)' }}>
                          {translated.description}
                        </p>
                      )}
                    </div>

                    {/* Card Footer */}
                    <div className="mt-2 pt-1.5 flex items-center justify-between border-t" style={{ borderColor: 'var(--sf-border)' }}>
                      <div>
                        {item.isBestseller && (
                          <span className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wide bg-orange-100 text-orange-800">
                            BESTSELLER
                          </span>
                        )}
                      </div>

                      <div onClick={(e) => e.stopPropagation()}>
                        {isSoldOut ? (
                          <span className="text-[10px] font-medium" style={{ color: 'var(--sf-muted)' }}>Unavailable</span>
                        ) : qty === 0 ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              addItem(item);
                            }}
                            className="px-3 py-0.5 rounded-md text-[11px] font-bold uppercase border active:scale-95 transition-transform cursor-pointer"
                            style={{
                              borderColor: 'var(--sf-primary)',
                              color: 'var(--sf-primary)',
                              backgroundColor: 'transparent',
                            }}
                          >
                            ADD
                          </button>
                        ) : (
                          <div
                            className="inline-flex items-center rounded-md overflow-hidden text-xs font-bold shadow-xs"
                            style={{
                              backgroundColor: 'var(--sf-primary)',
                              color: 'var(--sf-primary-contrast)',
                            }}
                          >
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                updateQuantity(item.id, -1);
                              }}
                              className="px-1.5 py-0.5 hover:bg-black/10 cursor-pointer"
                            >
                              <Minus className="w-2.5 h-2.5" />
                            </button>
                            <span className="px-1.5 text-[11px]">{qty}</span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                updateQuantity(item.id, 1);
                              }}
                              className="px-1.5 py-0.5 hover:bg-black/10 cursor-pointer"
                            >
                              <Plus className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </main>

        {/* ---------------------------------------------------------------------
            COLUMN 3 (25%): ORDER REVIEW CARD
           --------------------------------------------------------------------- */}
        <aside className="hidden md:block w-full min-w-0">
          <div
            className="rounded-xl border p-3.5 sticky top-16 shadow-xs flex flex-col justify-between"
            style={{
              backgroundColor: 'var(--sf-surface)',
              borderColor: 'var(--sf-border)',
            }}
          >
            <div>
              <div className="flex items-center justify-between pb-2 border-b mb-2.5" style={{ borderColor: 'var(--sf-border)' }}>
                <h2 className="font-bold text-xs sm:text-sm tracking-tight" style={{ color: 'var(--sf-text)' }}>
                  Your order
                </h2>
                <span className="text-[10px] opacity-75" style={{ color: 'var(--sf-muted)' }}>
                  {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'}
                </span>
              </div>

              {cartItems.length === 0 ? (
                <div className="py-6 text-center" style={{ color: 'var(--sf-muted)' }}>
                  <ShoppingBag className="w-6 h-6 mx-auto mb-1.5 opacity-40" />
                  <p className="text-xs font-medium">Your cart is empty</p>
                  <p className="text-[10px] mt-0.5 opacity-75">Select dishes to start your order</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {cartItems.map(({ item, quantity, notes }) => {
                    const price = Number(item.finalPrice || item.basePrice || 0);
                    const translated = getTranslatedItem(item);
                    return (
                      <div key={item.id} className="flex items-start justify-between gap-1.5 text-xs">
                        <div
                          className="flex-1 min-w-0 cursor-pointer group"
                          onClick={() => setSelectedDishForModal(item)}
                        >
                          <p className="font-bold text-xs truncate group-hover:underline" style={{ color: 'var(--sf-text)' }}>
                            {translated.name}
                          </p>
                          {translated.name !== item.name && (
                            <p className="text-[10px] opacity-75 italic truncate" style={{ color: 'var(--sf-muted)' }}>
                              {item.name}
                            </p>
                          )}
                          <p className="text-[10px]" style={{ color: 'var(--sf-muted)' }}>
                            {currencySymbol}
                            {formatMoney(price)} each
                          </p>
                          {notes && (
                            <p className="text-[10px] italic mt-0.5 line-clamp-2 px-1.5 py-0.5 rounded border" style={{ backgroundColor: 'var(--sf-bg)', borderColor: 'var(--sf-border)', color: 'var(--sf-muted)' }}>
                              Note: {notes}
                            </p>
                          )}
                        </div>

                        {/* Stepper */}
                        <div
                          className="inline-flex items-center rounded-md overflow-hidden text-xs font-bold"
                          style={{
                            backgroundColor: 'var(--sf-primary)',
                            color: 'var(--sf-primary-contrast)',
                          }}
                        >
                          <button
                            onClick={() => updateQuantity(item.id, -1)}
                            className="px-1 py-0.5 hover:bg-black/10"
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                          <span className="px-1 text-[11px]">{quantity}</span>
                          <button
                            onClick={() => updateQuantity(item.id, 1)}
                            className="px-1 py-0.5 hover:bg-black/10"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>

                        <span className="font-bold min-w-[40px] text-right text-xs" style={{ color: 'var(--sf-text)' }}>
                          {currencySymbol}
                          {formatMoney(price * quantity)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bill Summary & Place Order Button */}
            {cartItems.length > 0 && (
              <div className="pt-2.5 border-t mt-2.5 space-y-1" style={{ borderColor: 'var(--sf-border)' }}>
                <div className="flex justify-between text-[11px]" style={{ color: 'var(--sf-muted)' }}>
                  <span>Subtotal</span>
                  <span className="font-medium" style={{ color: 'var(--sf-text)' }}>
                    {currencySymbol}
                    {subtotal}
                  </span>
                </div>
                {tax > 0 && (
                  <div className="flex justify-between text-[11px]" style={{ color: 'var(--sf-muted)' }}>
                    <span>GST / Taxes ({taxRate}%)</span>
                    <span className="font-medium" style={{ color: 'var(--sf-text)' }}>
                      {currencySymbol}
                      {formatMoney(tax)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-xs font-bold pt-1 border-t" style={{ borderColor: 'var(--sf-border)', color: 'var(--sf-text)' }}>
                  <span>Total</span>
                  <span>
                    {currencySymbol}
                    {grandTotal}
                  </span>
                </div>

                <button
                  onClick={() => setIsMobileCartOpen(true)}
                  className="w-full mt-2 py-1.5 rounded-lg font-bold text-xs shadow-md active:scale-[0.99] transition-all flex items-center justify-center gap-1 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--sf-primary)',
                    color: 'var(--sf-primary-contrast)',
                  }}
                >
                  <span>Place order</span>
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* =========================================================================
          STOREFRONT COMPACT BRANDED FOOTER
         ========================================================================= */}
      <footer
        className={`mt-4 py-4 px-4 text-center border-t transition-colors ${cartItems.length > 0 ? 'mb-20 md:mb-6' : 'mb-4'}`}
        style={{
          borderColor: 'var(--sf-border)',
          color: 'var(--sf-text)',
        }}
      >
        <div className="max-w-lg mx-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs">
          <span className="font-bold tracking-tight" style={{ color: 'var(--sf-text)' }}>
            {restaurant?.name || branch?.name || 'Restaurant'}
          </span>
          <span style={{ color: 'var(--sf-muted)' }}>•</span>
          <span className="inline-flex items-center gap-1" style={{ color: 'var(--sf-muted)' }}>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Touchless Menu</span>
          </span>
          {branding?.showPoweredByBadge !== false && (
            <>
              <span style={{ color: 'var(--sf-muted)' }}>•</span>
              <a
                href={
                  branding?.poweredByLink || (
                    typeof window !== 'undefined' &&
                    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
                      ? `http://localhost:5173/auth/register?ref=storefront&from=${encodeURIComponent(branch?.slug || '')}`
                      : `/auth/register?ref=storefront&from=${encodeURIComponent(branch?.slug || '')}`
                  )
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:underline transition-all cursor-pointer"
                style={{ color: 'var(--sf-muted)' }}
                title={branding?.siteTagline || "Touchless QR storefront"}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span>
                  {branding?.poweredByText ? (
                    <span>{branding.poweredByText}</span>
                  ) : (
                    <>Powered by <strong className="font-extrabold text-[#0f766e] dark:text-[#2dd4bf]">InstaDine</strong></>
                  )}
                </span>
              </a>
            </>
          )}
          {branding?.customFooterNote && (
            <>
              <span style={{ color: 'var(--sf-muted)' }}>•</span>
              <span style={{ color: 'var(--sf-muted)' }}>{branding.customFooterNote}</span>
            </>
          )}
        </div>
      </footer>

      {/* Dishes dropped from the cart after the menu changed */}
      {cartNotice && (
        <div className="fixed top-3 inset-x-3 md:left-auto md:right-6 md:w-96 z-[60] animate-fade-in" role="status" aria-live="polite">
          <div className="p-3 rounded-xl shadow-xl border bg-amber-50 dark:bg-amber-950/80 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-100 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span className="flex-1 leading-snug">{cartNotice}</span>
            <button
              type="button"
              onClick={() => setCartNotice(null)}
              aria-label="Dismiss"
              className="p-1 -m-1 rounded-md opacity-70 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* =========================================================================
          MOBILE STICKY BOTTOM CART BAR (< 768px)
         ========================================================================= */}
      {cartItems.length > 0 && (
        <div className="md:hidden fixed bottom-3 inset-x-3 z-40 animate-fade-in">
          <div
            onClick={() => setIsMobileCartOpen(true)}
            className="rounded-xl p-3 shadow-xl flex items-center justify-between cursor-pointer"
            style={{
              backgroundColor: 'var(--sf-primary)',
              color: 'var(--sf-primary-contrast)',
            }}
          >
            <div className="font-bold text-xs">
              {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'} • {currencySymbol}
              {subtotal}
            </div>

            <div className="flex items-center gap-1 text-[11px] font-bold">
              <span>View cart</span>
              <ArrowRight className="w-3 h-3" />
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          ORDER CHECKOUT DRAWER / MODAL (Mobile + Desktop)
         ========================================================================= */}
      {isMobileCartOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in" {...closeOnBackdrop(() => setIsMobileCartOpen(false), !isPlacingOrder)}>
          <div
            className="rounded-t-3xl sm:rounded-3xl max-h-[92vh] w-full sm:max-w-lg overflow-y-auto p-4 sm:p-6 flex flex-col shadow-2xl"
            style={{
              backgroundColor: 'var(--sf-surface)',
              color: 'var(--sf-text)',
            }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between gap-2 pb-3 border-b mb-3 shrink-0"
              style={{ borderColor: 'var(--sf-border)' }}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <button
                  onClick={() => setIsMobileCartOpen(false)}
                  className="p-1 -ml-1 opacity-70 hover:opacity-100 rounded-lg hover:bg-black/5 shrink-0"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-bold leading-none truncate" style={{ color: 'var(--sf-text)' }}>
                    Checkout Order
                  </h2>
                  <p className="text-[11px] mt-1 truncate" style={{ color: 'var(--sf-muted)' }}>
                    {branch.name} {branch.address ? `• ${branch.address}` : ''}
                  </p>
                </div>
              </div>

              <span
                className="px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: 'var(--sf-primary)',
                  color: 'var(--sf-primary-contrast)',
                }}
              >
                {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'}
              </span>
            </div>

            {/* Error Banner */}
            {checkoutError && (
              <div className="mb-3 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{checkoutError}</span>
              </div>
            )}

            {/* 1. DISHES ORDERED (Fully visible, not clipped) */}
            <div className="mb-3 shrink-0">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold" style={{ color: 'var(--sf-text)' }}>
                  Your Dishes ({totalItemCount})
                </label>
                <span className="text-[10px]" style={{ color: 'var(--sf-muted)' }}>
                  Tap dish to customize
                </span>
              </div>
              <div
                className="border rounded-2xl p-2.5 space-y-2 max-h-56 overflow-y-auto"
                style={{
                  backgroundColor: 'var(--sf-bg)',
                  borderColor: 'var(--sf-border)',
                }}
              >
                {cartItems.map(({ item, quantity, notes }) => {
                  const price = Number(item.finalPrice || item.basePrice || 0);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2.5 py-1.5 border-b last:border-b-0 text-xs"
                      style={{ borderColor: 'var(--sf-border)' }}
                    >
                      <div
                        className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer"
                        onClick={() => {
                          setIsMobileCartOpen(false);
                          setSelectedDishForModal(item);
                        }}
                      >
                        <div
                          className={`w-3.5 h-3.5 border rounded-xs flex items-center justify-center shrink-0 ${
                            item.isVeg !== false ? 'border-emerald-600' : 'border-red-600'
                          }`}
                        >
                          <div
                            className={`w-1.5 h-1.5 rounded-full ${
                              item.isVeg !== false ? 'bg-emerald-600' : 'bg-red-600'
                            }`}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          {(() => {
                            const translated = getTranslatedItem(item);
                            return (
                              <>
                                <p className="font-bold text-xs leading-snug truncate" style={{ color: 'var(--sf-text)' }}>
                                  {translated.name}
                                </p>
                                {translated.name !== item.name && (
                                  <p className="text-[10px] opacity-75 italic truncate" style={{ color: 'var(--sf-muted)' }}>
                                    {item.name}
                                  </p>
                                )}
                              </>
                            );
                          })()}
                          <p className="text-[10px]" style={{ color: 'var(--sf-muted)' }}>
                            {currencySymbol}{formatMoney(price)} each
                          </p>
                          {notes && (
                            <p className="text-[10px] italic text-amber-600 dark:text-amber-400 truncate">
                              Note: {notes}
                            </p>
                          )}
                        </div>
                      </div>

                      <div
                        className="inline-flex items-center rounded-lg overflow-hidden text-xs font-bold shrink-0"
                        style={{
                          backgroundColor: 'var(--sf-primary)',
                          color: 'var(--sf-primary-contrast)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, -1)}
                          className="px-2 py-1 hover:bg-black/10"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-1.5 text-xs">{quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, 1)}
                          className="px-2 py-1 hover:bg-black/10"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <span
                        className="font-bold min-w-[48px] text-right text-xs shrink-0"
                        style={{ color: 'var(--sf-text)' }}
                      >
                        {currencySymbol}{formatMoney(price * quantity)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. Dining Preference Toggle: Dine-in (hidden when scanned from table QR) */}
            {!isTableFromQr && (
              <div className="mb-3 shrink-0">
                <label className="text-[11px] font-bold block mb-1" style={{ color: 'var(--sf-text)' }}>
                  Dining Preference
                </label>
                <div
                  className="grid grid-cols-1 p-1 rounded-xl border text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--sf-bg)',
                    borderColor: 'var(--sf-border)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setOrderType('DINE_IN')}
                    className={`py-1.5 px-3 rounded-lg text-center transition-all cursor-pointer ${
                      orderType === 'DINE_IN'
                        ? 'shadow-xs font-bold'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                    style={
                      orderType === 'DINE_IN'
                        ? {
                            backgroundColor: 'var(--sf-primary)',
                            color: 'var(--sf-primary-contrast)',
                          }
                        : {}
                    }
                  >
                    🍽️ Dine-in
                  </button>
                </div>
              </div>
            )}

            {/* 3. Customer Details & Table inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3 shrink-0">
              {orderType === 'DINE_IN' && (
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold block" style={{ color: 'var(--sf-text)' }}>
                      Table Number <span className="text-red-500">*</span>
                    </label>
                    {isTableFromQr && (
                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full flex items-center gap-1 border border-emerald-500/20">
                        <Check className="w-2.5 h-2.5 stroke-[3]" /> Auto-filled from QR
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder="e.g. Table 4, T-12..."
                    value={tableNumber}
                    readOnly={isTableFromQr}
                    onChange={(e) => setTableNumber(e.target.value)}
                    className={`w-full text-xs p-2 rounded-xl border focus:outline-none ${
                      isTableFromQr
                        ? 'opacity-90 font-bold bg-surface-2 cursor-not-allowed'
                        : 'focus:ring-1 focus:ring-[var(--sf-primary)]'
                    }`}
                    style={{
                      backgroundColor: 'var(--sf-bg)',
                      borderColor: 'var(--sf-border)',
                      color: 'var(--sf-text)',
                    }}
                  />
                </div>
              )}

              <div>
                <label className="text-[11px] font-bold block mb-1" style={{ color: 'var(--sf-text)' }}>
                  Your Name <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 absolute left-2.5 top-2.5 opacity-50" />
                  <input
                    type="text"
                    placeholder="e.g. Rahul"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full text-xs p-2 pl-8 rounded-xl border focus:outline-none focus:ring-1 focus:ring-[var(--sf-primary)]"
                    style={{
                      backgroundColor: 'var(--sf-bg)',
                      borderColor: 'var(--sf-border)',
                      color: 'var(--sf-text)',
                    }}
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold block mb-1" style={{ color: 'var(--sf-text)' }}>
                  Phone Number <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 absolute left-2.5 top-2.5 opacity-50" />
                  <input
                    type="tel"
                    placeholder="e.g. 9876543210"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full text-xs p-2 pl-8 rounded-xl border focus:outline-none focus:ring-1 focus:ring-[var(--sf-primary)]"
                    style={{
                      backgroundColor: 'var(--sf-bg)',
                      borderColor: 'var(--sf-border)',
                      color: 'var(--sf-text)',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* 4. Cooking Instructions */}
            <div className="mb-3 shrink-0">
              <label className="text-[11px] font-bold block mb-1" style={{ color: 'var(--sf-text)' }}>
                Cooking instructions / Special requests
              </label>
              <textarea
                rows={1}
                placeholder="Less spicy, no onion, extra chutney..."
                value={cookingInstructions}
                onChange={(e) => setCookingInstructions(e.target.value)}
                className="w-full text-xs p-2 rounded-xl border focus:outline-none focus:ring-1 focus:ring-[var(--sf-primary)]"
                style={{
                  backgroundColor: 'var(--sf-bg)',
                  borderColor: 'var(--sf-border)',
                  color: 'var(--sf-text)',
                }}
              />
            </div>

            {/* 5. Payment Method Selector */}
            <div className="mb-3 shrink-0">
              <label className="text-[11px] font-bold block mb-1.5" style={{ color: 'var(--sf-text)' }}>
                Payment Method
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {/* UPI Option */}
                {isUpiEnabled && (
                  <div
                    onClick={() => choosePayment('UPI')}
                    className={`flex items-center justify-between p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                      selectedPaymentMethod === 'UPI'
                        ? 'ring-2 ring-[var(--sf-primary)] shadow-xs'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{
                      backgroundColor: 'var(--sf-bg)',
                      borderColor: selectedPaymentMethod === 'UPI' ? 'var(--sf-primary)' : 'var(--sf-border)',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center shrink-0">
                        <Smartphone className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold flex items-center gap-1" style={{ color: 'var(--sf-text)' }}>
                          <span>Pay via UPI</span>
                          <span className="text-[8px] px-1 py-0.2 rounded font-black bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                            Instant
                          </span>
                        </div>
                        <p className="text-[10px] truncate" style={{ color: 'var(--sf-muted)' }}>
                          GPay, PhonePe, Paytm
                        </p>
                      </div>
                    </div>
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        selectedPaymentMethod === 'UPI'
                          ? 'border-[var(--sf-primary)] bg-[var(--sf-primary)] text-[var(--sf-primary-contrast)]'
                          : 'border-zinc-300 dark:border-zinc-700'
                      }`}
                    >
                      {selectedPaymentMethod === 'UPI' && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </div>
                  </div>
                )}

                {/* Cash Option */}
                {isCashEnabled && (
                  <div
                    onClick={() => choosePayment('CASH')}
                    className={`flex items-center justify-between p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                      selectedPaymentMethod === 'CASH'
                        ? 'ring-2 ring-[var(--sf-primary)] shadow-xs'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{
                      backgroundColor: 'var(--sf-bg)',
                      borderColor: selectedPaymentMethod === 'CASH' ? 'var(--sf-primary)' : 'var(--sf-border)',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                        <Banknote className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold" style={{ color: 'var(--sf-text)' }}>
                          Cash on Counter
                        </div>
                        <p className="text-[10px] truncate" style={{ color: 'var(--sf-muted)' }}>
                          Pay at cashier desk
                        </p>
                      </div>
                    </div>
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        selectedPaymentMethod === 'CASH'
                          ? 'border-[var(--sf-primary)] bg-[var(--sf-primary)] text-[var(--sf-primary-contrast)]'
                          : 'border-zinc-300 dark:border-zinc-700'
                      }`}
                    >
                      {selectedPaymentMethod === 'CASH' && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </div>
                  </div>
                )}
              </div>

              {/* UPI Execution Card when UPI is selected - Always visible QR Code */}
              {selectedPaymentMethod === 'UPI' && isUpiEnabled && (
                <div
                  className="mt-2.5 p-3.5 rounded-2xl border text-xs flex flex-col items-center gap-3 animate-in fade-in duration-200"
                  style={{
                    backgroundColor: 'var(--sf-bg)',
                    borderColor: 'var(--sf-border)',
                  }}
                >
                  {/* Notice if mandatory fields are not yet filled */}
                  {!isFormValid && (
                    <div className="w-full p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] font-medium flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                      <span>
                        {!isTableValid
                          ? 'Enter your Table Number above to activate UPI payment'
                          : !isNameValid
                          ? 'Enter your Name above to activate UPI payment'
                          : !isPhoneValid
                          ? 'Enter a valid Phone Number (min 7 digits) to activate UPI payment'
                          : 'Add dishes to cart to activate payment'}
                      </span>
                    </div>
                  )}

                  {/* Dynamic UPI QR Code */}
                  <div
                    ref={checkoutQrRef}
                    className={`p-3 bg-white rounded-2xl border border-zinc-200 shadow-xs flex flex-col items-center transition-all ${
                      !isFormValid ? 'opacity-30 grayscale pointer-events-none select-none' : ''
                    }`}
                  >
                    <QRCodeSVG
                      value={isFormValid ? upiUrl : ''}
                      size={155}
                      level="M"
                      includeMargin={false}
                    />
                    <div className="mt-2 text-center">
                      <p className="text-[11px] font-bold text-zinc-900 tracking-tight">
                        Scan to Pay {currencySymbol}{grandTotal}
                      </p>
                      <p className="text-[10px] text-zinc-500 font-medium">
                        Google Pay • PhonePe • Paytm • CRED • BHIM
                      </p>
                    </div>
                  </div>

                  {/* UPI Payee & VPA Details */}
                  {upiId && (
                    <div
                      className="px-2.5 py-1 rounded-full text-[10px] font-mono border flex items-center gap-1.5"
                      style={{
                        backgroundColor: 'var(--sf-surface)',
                        borderColor: 'var(--sf-border)',
                        color: 'var(--sf-muted)',
                      }}
                    >
                      <span className="font-semibold" style={{ color: 'var(--sf-text)' }}>UPI ID:</span>
                      <span>{upiId}</span>
                    </div>
                  )}

                  {/* 1-Tap Mobile UPI Intent Trigger Button */}
                  <div className="w-full space-y-1">
                    {!showOpenUpiApp(upiPayment?.upiType) ? null : isFormValid ? (
                      <a
                        href={upiUrl}
                        className="w-full py-2.5 px-3 rounded-xl font-bold text-xs transition-all text-center flex items-center justify-center gap-2 cursor-pointer border shadow-xs active:scale-[0.99]"
                        style={{
                          backgroundColor: 'var(--sf-surface)',
                          borderColor: 'var(--sf-primary)',
                          color: 'var(--sf-primary)',
                        }}
                        title="Tap to open Google Pay, PhonePe, Paytm, or CRED"
                      >
                        <Smartphone className="w-4 h-4" />
                        <span>Open UPI App to Pay {currencySymbol}{grandTotal}</span>
                        <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="w-full py-2.5 px-3 rounded-xl font-bold text-xs text-center flex items-center justify-center gap-2 opacity-50 cursor-not-allowed border border-dashed border-zinc-300 dark:border-zinc-700 text-zinc-400 bg-zinc-100/60 dark:bg-zinc-800/60"
                      >
                        <Smartphone className="w-4 h-4" />
                        <span>Open UPI App to Pay {currencySymbol}{grandTotal}</span>
                      </button>
                    )}
                    {showOpenUpiApp(upiPayment?.upiType) && (
                      <p className="text-[10px] text-center" style={{ color: 'var(--sf-muted)' }}>
                        {isFormValid
                          ? 'On mobile: Tap above to open your UPI app, or scan the QR code above.'
                          : 'Complete mandatory fields above to enable payment.'}
                      </p>
                    )}
                    {/* Personal UPI IDs: UPI apps block "open app" links, so save the QR and scan it from the gallery */}
                    {upiPayment && showSaveUpiQr(upiPayment.upiType) && (
                      <SaveUpiQrButton
                        qrRef={checkoutQrRef}
                        payeeName={upiPayment.payeeName}
                        amountLabel={`${currencySymbol}${grandTotal}`}
                        upiId={upiPayment.upiId}
                        disabled={!isFormValid}
                        variant={showOpenUpiApp(upiPayment.upiType) ? 'outline' : 'solid'}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bill Summary */}
            <div
              className="border-t pt-2.5 mb-3 space-y-1 text-[11px]"
              style={{ borderColor: 'var(--sf-border)', color: 'var(--sf-muted)' }}
            >
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span style={{ color: 'var(--sf-text)' }}>
                  {currencySymbol}
                  {subtotal}
                </span>
              </div>
              {tax > 0 && (
                <div className="flex justify-between">
                  <span>GST / Taxes ({taxRate}%)</span>
                  <span style={{ color: 'var(--sf-text)' }}>
                    {currencySymbol}
                    {formatMoney(tax)}
                  </span>
                </div>
              )}
              <div
                className="flex justify-between text-xs font-bold pt-1 border-t"
                style={{ borderColor: 'var(--sf-border)', color: 'var(--sf-text)' }}
              >
                <span>Total Due</span>
                <span>
                  {currencySymbol}
                  {grandTotal}
                </span>
              </div>
            </div>

            {/* Place Cash Order Button */}
            {/* Cloudflare Turnstile Invisible CAPTCHA container */}
            <div ref={turnstileWidgetRef} className="my-1 flex justify-center scale-90" />
            <div
              className="flex items-center justify-center gap-1.5 text-[10px] opacity-70 mb-2 font-medium"
              style={{ color: 'var(--sf-muted)' }}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>Protected by Cloudflare Turnstile • Human Verified</span>
            </div>

            {checkoutError && (
              <div className="mb-2.5 p-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">{checkoutError}</span>
              </div>
            )}

            <button
              onClick={async () => {
                if (cartItems.length === 0) return;

                if (!customerName.trim()) {
                  setCheckoutError('Please enter your name.');
                  return;
                }

                if (!customerPhone.trim() || customerPhone.trim().length < 7) {
                  setCheckoutError('Please enter a valid phone number.');
                  return;
                }

                if (orderType === 'DINE_IN' && !tableNumber.trim()) {
                  setCheckoutError('Please enter your table number.');
                  return;
                }

                unlockCustomerAudio();
                setIsPlacingOrder(true);
                setCheckoutError(null);

                // Verify in-store geofence if configured on this branch
                let coords = customerCoords;
                const requiresGeofence =
                  branch.geofenceEnabled !== false &&
                  branch.latitude != null &&
                  branch.longitude != null;

                if (requiresGeofence) {
                  if (!coords) {
                    coords = await requestCustomerLocation();
                  }
                  if (!coords) {
                    setCheckoutError(
                      'Location access is required to verify you are at the restaurant. Please enable location permissions and try again.',
                    );
                    setIsPlacingOrder(false);
                    return;
                  }
                  const distanceMeters = calculateDistanceMeters(
                    coords.lat,
                    coords.lng,
                    branch.latitude!,
                    branch.longitude!,
                  );
                  const allowedRadius = branch.orderRadiusMeters ?? 100;
                  if (distanceMeters > allowedRadius) {
                    setCheckoutError(
                      `You appear to be ${Math.round(distanceMeters)}m away from ${branch.name}. Orders can only be placed within ${allowedRadius}m of the restaurant.`,
                    );
                    setIsPlacingOrder(false);
                    return;
                  }
                }

                // Same cart as the attempt that failed (network error / timeout): send the same id, so if
                // that order did reach the restaurant the API hands it back instead of making a second one
                const cartKey = JSON.stringify([
                  branch.id,
                  cartItems.map((ci) => [ci.item.id, ci.quantity, ci.notes || '']),
                ]);
                if (!checkoutAttemptRef.current || checkoutAttemptRef.current.cartKey !== cartKey) {
                  checkoutAttemptRef.current = { id: newRequestId(), cartKey };
                }

                const orderPayload = {
                  clientRequestId: checkoutAttemptRef.current.id,
                  branchSlug: branch.slug,
                  customerName: customerName.trim(),
                  customerPhone: customerPhone.trim(),
                  tableNumber: orderType === 'DINE_IN' ? tableNumber.trim() : null,
                  orderType,
                  orderNotes: cookingInstructions.trim() || undefined,
                  paymentMethod: selectedPaymentMethod,
                  turnstileToken: turnstileToken || undefined,
                  language: selectedLanguage,
                  customerLat: coords?.lat,
                  customerLng: coords?.lng,
                  items: cartItems.map((ci) => ({
                    productId: ci.item.id,
                    quantity: ci.quantity,
                    notes: ci.notes,
                  })),
                };

                try {
                  let res;
                  try {
                    res = await placeCashOrder(orderPayload, storefrontToken);
                  } catch (firstErr: any) {
                    const msg = String(firstErr?.message || '').toLowerCase();
                    if (
                      msg.includes('session has expired') ||
                      msg.includes('missing storefront ordering session')
                    ) {
                      const freshToken = qrToken
                        ? (await resolveQrToken(qrToken)).storefrontToken
                        : (await fetchBranchBySlug(branch.slug)).storefrontToken;
                      if (!freshToken) throw firstErr;
                      setStorefrontToken(freshToken);
                      res = await placeCashOrder(orderPayload, freshToken);
                    } else {
                      throw firstErr;
                    }
                  }

                  // Persist customer profile for seamless PWA experience
                  try {
                    localStorage.setItem('iqr_customer_name', customerName.trim());
                    localStorage.setItem('iqr_customer_phone', customerPhone.trim());
                  } catch {}

                  checkoutAttemptRef.current = null;
                  savePlacedOrder(res.order);
                  clearCart();
                  setIsMobileCartOpen(false);
                  setPlacedOrderId(res.order.id);
                  // Request browser notification permission so alert sounds & banners fire reliably
                  requestNotificationPermission().catch(() => {});
                } catch (err: any) {
                  const timedOut = err?.name === 'AbortError' || err?.name === 'TimeoutError';
                  if (timedOut || isNetworkError(err)) {
                    setCheckoutError(
                      'Connection problem: we could not confirm your order. Check your internet and tap the button again. You will not get a second order.',
                    );
                  } else {
                    setCheckoutError(err.message || 'Failed to place order.');
                  }
                  // The restaurant may have just changed payment methods, prices or stock: load them again
                  if (/not enabled|sold out|no longer available/i.test(String(err?.message || ''))) refreshMenu();
                } finally {
                  setIsPlacingOrder(false);
                }
              }}
              disabled={isPlacingOrder || !isFormValid}
              className={`w-full py-3 rounded-2xl font-bold text-xs shadow-lg transition-all text-center flex items-center justify-center gap-2 ${
                isFormValid && !isPlacingOrder
                  ? 'active:scale-[0.99] cursor-pointer'
                  : 'opacity-50 cursor-not-allowed'
              }`}
              style={
                isFormValid
                  ? {
                      backgroundColor: 'var(--sf-primary)',
                      color: 'var(--sf-primary-contrast)',
                    }
                  : {
                      backgroundColor: 'var(--sf-surface-2, rgba(0,0,0,0.12))',
                      color: 'var(--sf-muted)',
                    }
              }
            >
              {isPlacingOrder ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Placing order...</span>
                </>
              ) : !isFormValid ? (
                <>
                  <AlertCircle className="w-4 h-4" />
                  <span>
                    {!isTableValid
                      ? 'Enter Table Number to Continue'
                      : !isNameValid
                      ? 'Enter Your Name to Continue'
                      : !isPhoneValid
                      ? 'Enter Phone Number to Continue'
                      : 'Add dishes to cart'}
                  </span>
                </>
              ) : selectedPaymentMethod === 'UPI' ? (
                <>
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>
                    Confirm UPI Order • {currencySymbol}
                    {grandTotal}
                  </span>
                </>
              ) : (
                <>
                  <Banknote className="w-4 h-4" />
                  <span>
                    Pay Cash on Counter • {currencySymbol}
                    {grandTotal}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* =========================================================================
          PERSISTENT ACTIVE ORDER STATUS BAR (PWA Dynamic Tracker)
         ========================================================================= */}
      {activeOrder && !placedOrderId && !isMobileCartOpen && !isMyOrdersOpen && (
        <div
          className={`fixed inset-x-3 md:inset-x-auto md:right-6 md:w-96 z-40 animate-in fade-in slide-in-from-bottom-3 duration-200 ${
            cartItems.length > 0 ? 'bottom-16 md:bottom-5' : 'bottom-3 md:bottom-5'
          }`}
        >
          <div
            onClick={() => setPlacedOrderId(activeOrder.id)}
            className={`p-2.5 sm:p-3 rounded-2xl shadow-2xl border flex items-center justify-between gap-2 cursor-pointer active:scale-[0.99] transition-all ${
              activeOrder.status === 'READY'
                ? 'ring-2 ring-emerald-500 shadow-emerald-500/20'
                : 'ring-1 ring-black/5 hover:shadow-xl'
            }`}
            style={{
              backgroundColor: 'var(--sf-surface)',
              borderColor: activeOrder.status === 'READY' ? '#10b981' : 'var(--sf-primary)',
              color: 'var(--sf-text)',
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center font-bold text-white shrink-0 shadow-xs ${
                  activeOrder.status === 'READY' ? 'bg-emerald-500 animate-bounce' : ''
                }`}
                style={activeOrder.status !== 'READY' ? { backgroundColor: 'var(--sf-primary)' } : undefined}
              >
                {activeOrder.status === 'READY' ? (
                  <Bell className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                ) : (
                  <ChefHat className="w-4 h-4 sm:w-5 sm:h-5 animate-pulse" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-nowrap">
                  <span className="text-xs font-black tracking-tight whitespace-nowrap shrink-0">
                    Order #{activeOrder.orderNumber}
                  </span>
                  <span
                    className={`px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold whitespace-nowrap shrink-0 ${
                      activeOrder.status === 'READY'
                        ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 animate-pulse'
                        : 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
                    }`}
                  >
                    {activeOrder.status === 'READY' ? (
                      <>
                        <span className="sm:hidden">🎉 Ready!</span>
                        <span className="hidden sm:inline">🎉 Ready to Collect!</span>
                      </>
                    ) : activeOrder.status === 'PREPARING' ? (
                      <>
                        <span className="sm:hidden">Preparing</span>
                        <span className="hidden sm:inline">Kitchen Preparing</span>
                      </>
                    ) : (
                      <>
                        <span className="sm:hidden">Received</span>
                        <span className="hidden sm:inline">Order Received</span>
                      </>
                    )}
                  </span>
                </div>
                <p className="text-[11px] opacity-75 truncate mt-0.5">
                  {activeOrder.itemCount} {activeOrder.itemCount === 1 ? 'dish' : 'dishes'} • {currencySymbol}
                  {formatMoney(activeOrder.totalAmount)}
                  {activeOrders.length > 1 && <span className="font-bold"> • +{activeOrders.length - 1} more</span>}
                  <span className="hidden sm:inline">
                    {' '}• {activeOrder.status === 'READY' ? 'Tap to view' : 'Tap to track'}
                  </span>
                </p>
              </div>
            </div>

            <div
              className={`flex items-center gap-1 text-[11px] sm:text-xs font-black shrink-0 px-2.5 py-1.5 rounded-xl whitespace-nowrap ${
                activeOrder.status === 'READY'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-orange-500/10'
              }`}
              style={activeOrder.status !== 'READY' ? { color: 'var(--sf-primary)' } : undefined}
            >
              {activeOrder.status === 'READY' && (
                <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 animate-pulse shrink-0" />
              )}
              <span className="sm:hidden">
                {activeOrder.status === 'READY' ? 'Ticket' : 'Track'}
              </span>
              <span className="hidden sm:inline">
                {activeOrder.status === 'READY' ? 'View Ticket' : 'Live Track'}
              </span>
              <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            </div>
          </div>
        </div>
      )}

      {/* Live Order Tracking Modal */}
      {placedOrderId && (
        <OrderTrackingModal
          key={placedOrderId}
          orderId={placedOrderId}
          currencySymbol={currencySymbol}
          upiPayment={upiPayment}
          onClose={() => setPlacedOrderId(null)}
          onOrderAgain={() => setPlacedOrderId(null)}
          onStatusUpdate={(order) => {
            updateOrderStatus(order.id, order.status, order.paymentStatus);
          }}
        />
      )}

      {/* Customer Session Orders History Modal */}
      {isMyOrdersOpen && (
        <MyOrdersModal
          orders={customerOrders}
          currencySymbol={currencySymbol}
          onClose={() => setIsMyOrdersOpen(false)}
          onSelectOrder={(orderId) => {
            setIsMyOrdersOpen(false);
            setPlacedOrderId(orderId);
          }}
        />
      )}

      {/* Dish Detail & Customization Modal */}
      <DishDetailModal
        item={selectedDishForModal}
        currencySymbol={currencySymbol}
        displayName={getTranslatedItem(selectedDishForModal).name}
        displayDescription={getTranslatedItem(selectedDishForModal).description}
        initialQuantity={selectedDishForModal ? getItemQuantity(selectedDishForModal.id) : 1}
        initialNotes={selectedDishForModal ? getItemNotes(selectedDishForModal.id) : ''}
        onClose={() => setSelectedDishForModal(null)}
        onConfirm={(item, quantity, notes) => {
          addItemWithDetails(item, quantity, notes);
        }}
      />

      {/* In-App QR Scanner Modal to scan another table or restaurant */}
      <QRScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
      />

      {/* Customer Help & FAQs Right Drawer */}
      <CustomerHelpDrawer
        isOpen={isHelpOpen}
        onClose={() => setIsHelpOpen(false)}
        branchSlug={branchSlug || ''}
        brandName={menuData?.restaurant?.name || 'InstaDine'}
      />

      {/* Mobile Right-Side Navigation Drawer */}
      <div
        aria-hidden={!isMobileMenuOpen}
        className={`fixed inset-0 md:hidden flex justify-end bg-black/60 overscroll-contain transition-opacity duration-200 ${
          isMobileMenuOpen ? 'z-50 opacity-100 pointer-events-auto' : '-z-10 opacity-0 pointer-events-none'
        }`}
        onClick={() => setIsMobileMenuOpen(false)}
      >
        <div
          className={`w-full max-w-[300px] h-full flex flex-col border-l shadow-2xl overscroll-contain transition-transform duration-200 ease-out will-change-transform ${
            isMobileMenuOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
          style={{
            backgroundColor: 'var(--sf-surface)',
            borderColor: 'var(--sf-border)',
            color: 'var(--sf-text)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
            {/* Drawer Header */}
            <div
              className="flex items-center justify-between px-4 py-3.5 border-b shrink-0"
              style={{ borderColor: 'var(--sf-border)' }}
            >
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">{restaurant.name}</h3>
                <p className="text-[11px] truncate" style={{ color: 'var(--sf-muted)' }}>
                  Quick Actions & Settings
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(false)}
                aria-label="Close menu"
                className="p-2 rounded-xl border transition-colors cursor-pointer shrink-0"
                style={{
                  backgroundColor: 'var(--sf-bg)',
                  borderColor: 'var(--sf-border)',
                  color: 'var(--sf-text)',
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
              {/* Scan QR */}
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsScannerOpen(true);
                }}
                className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl border text-xs font-bold transition-all cursor-pointer"
                style={{
                  backgroundColor: 'var(--sf-bg)',
                  borderColor: 'var(--sf-border)',
                  color: 'var(--sf-text)',
                }}
              >
                <span className="flex items-center gap-2.5">
                  <QrCode className="w-4 h-4 text-[var(--sf-primary)] shrink-0" />
                  <span>Scan Table QR</span>
                </span>
                <ChevronRight className="w-4 h-4 opacity-50" />
              </button>

              {/* My Orders */}
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsMyOrdersOpen(true);
                }}
                className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl border text-xs font-bold transition-all cursor-pointer"
                style={{
                  backgroundColor: activeOrder ? 'var(--sf-primary)' : 'var(--sf-bg)',
                  borderColor: activeOrder ? 'var(--sf-primary)' : 'var(--sf-border)',
                  color: activeOrder ? 'var(--sf-primary-contrast, #ffffff)' : 'var(--sf-text)',
                }}
              >
                <span className="flex items-center gap-2.5">
                  <Receipt className="w-4 h-4 shrink-0" />
                  <span>My Orders</span>
                </span>
                <span className="flex items-center gap-1.5">
                  {customerOrders.length > 0 && (
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-black"
                      style={{
                        backgroundColor: activeOrder
                          ? 'rgba(255,255,255,0.22)'
                          : 'var(--sf-primary)',
                        color: '#ffffff',
                      }}
                    >
                      {customerOrders.length}
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 opacity-60" />
                </span>
              </button>

              {/* Language Selector */}
              <div
                className="px-3.5 py-3 rounded-xl border space-y-2"
                style={{
                  backgroundColor: 'var(--sf-bg)',
                  borderColor: 'var(--sf-border)',
                }}
              >
                <label className="flex items-center gap-2 text-xs font-bold">
                  <Globe className="w-4 h-4 text-[var(--sf-primary)] shrink-0" />
                  <span>Menu Language</span>
                </label>
                <select
                  aria-label="Select Menu Language"
                  value={selectedLanguage}
                  onChange={(e) => {
                    setSelectedLanguage(e.target.value);
                    localStorage.setItem('instadine_customer_lang', e.target.value);
                  }}
                  className="w-full px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer focus:outline-none"
                  style={{
                    backgroundColor: 'var(--sf-surface)',
                    borderColor: 'var(--sf-border)',
                    color: 'var(--sf-text)',
                  }}
                >
                  {storefrontLanguages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.flag} {l.nativeName}
                    </option>
                  ))}
                </select>
              </div>

              {/* Theme Toggle */}
              <button
                type="button"
                onClick={toggleDarkMode}
                className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl border text-xs font-bold transition-all cursor-pointer"
                style={{
                  backgroundColor: 'var(--sf-bg)',
                  borderColor: 'var(--sf-border)',
                  color: 'var(--sf-text)',
                }}
              >
                <span className="flex items-center gap-2.5">
                  {isDarkMode ? (
                    <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <Moon className="w-4 h-4 text-indigo-500 shrink-0" />
                  )}
                  <span>{isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                </span>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-extrabold border"
                  style={{
                    backgroundColor: 'var(--sf-surface)',
                    borderColor: 'var(--sf-border)',
                    color: 'var(--sf-muted)',
                  }}
                >
                  {isDarkMode ? 'Dark' : 'Light'}
                </span>
              </button>

              {/* Help & FAQs */}
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsHelpOpen(true);
                }}
                className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl border text-xs font-bold transition-all cursor-pointer"
                style={{
                  backgroundColor: 'var(--sf-bg)',
                  borderColor: 'var(--sf-border)',
                  color: 'var(--sf-text)',
                }}
              >
                <span className="flex items-center gap-2.5">
                  <HelpCircle className="w-4 h-4 text-[var(--sf-primary)] shrink-0" />
                  <span>Help & FAQs</span>
                </span>
                <ChevronRight className="w-4 h-4 opacity-50" />
              </button>

            </div>
          </div>
        </div>
    </div>
  );
}
