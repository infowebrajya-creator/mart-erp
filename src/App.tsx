import React, { useState, useEffect, useRef, useMemo, Component, Suspense, lazy } from 'react';
import { 
  ShoppingBag, ShoppingCart, Package, Boxes, Users, Receipt, Settings, Store, 
  Headphones, LogOut, FileSpreadsheet, Download, Smartphone, Monitor,
  ShieldCheck, X, Calculator, LayoutGrid, ChevronDown, Maximize2, Minimize2,
  Sparkles, Lock, Wrench, Tag, BarChart3, Bell
} from 'lucide-react';
import { BillingSection } from './components/billing/BillingSection';
import { useBillingTheme } from './hooks/useBillingTheme';
import { ToastContainer, ToastMessage } from './components/common/Toast';
import { PinUnlockModal } from './components/common/PinUnlockModal';
import { usePwaInstall } from './utils/usePwaInstall';
import {
  useAuthStore,
  getDeviceActiveUser,
  setDeviceActiveUser,
  touchDeviceActiveUserHeartbeat,
} from './store/useAuthStore';
import { ROLE_PERMISSION_PRESETS } from './store/useStaffStore';
import { useKeyboardShortcuts } from './utils/keyboard';
import { useProductStore, isDemoStationeryProduct } from './store/useProductStore';
import { useBatchStore } from './store/useBatchStore';
import { useCustomerStore } from './store/useCustomerStore';
import { useSalesStore } from './store/useSalesStore';
import { useBillingStore } from './store/useBillingStore';
import { useSettingsStore } from './store/useSettingsStore';
import { useChatbotStore } from './store/useChatbotStore';
import { initializeRealtimeLiveSync, updateRealtimePresence, useRealtimeStore } from './lib/realtimeSync';
import { getSupabaseClient } from './lib/supabase';
import { db } from './lib/db';

import { LoginPage } from './components/auth/LoginPage';

// Code-split heavy views to guarantee instant 0ms first-contentful-paint
const ProductsSection = lazy(() => import('./components/products/ProductsSection').then(m => ({ default: m.ProductsSection })));
const InventorySection = lazy(() => import('./components/inventory/InventorySection').then(m => ({ default: m.InventorySection })));
const CustomersSection = lazy(() => import('./components/customers/CustomersSection').then(m => ({ default: m.CustomersSection })));
const SalesSection = lazy(() => import('./components/sales/SalesSection').then(m => ({ default: m.SalesSection })));
const PromotionsSection = lazy(() => import('./components/promotions/PromotionsSection').then(m => ({ default: m.PromotionsSection })));
const SettingsSection = lazy(() => import('./components/settings/SettingsSection').then(m => ({ default: m.SettingsSection })));

class WorkspaceErrorBoundary extends Component<
  { children: React.ReactNode; onReset: () => void },
  { hasError: boolean; errorMsg: string }
> {
  constructor(props: { children: React.ReactNode; onReset: () => void }) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMsg: error?.message || 'Unexpected rendering error' };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[WorkspaceErrorBoundary]', error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="max-w-md mx-auto mt-12 p-6 bg-white border border-rose-200 rounded-2xl text-center shadow-sm space-y-3">
          <h3 className="text-base font-black text-rose-900">Something went wrong in this tab</h3>
          <p className="text-xs text-slate-600">{this.state.errorMsg}</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, errorMsg: '' });
              this.props.onReset();
            }}
            className="px-4 py-2 rounded-lg text-xs font-extrabold text-white bg-[#2563EB] hover:bg-[#1D4ED8] cursor-pointer"
          >
            Back to Billing
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
const SupportModal = lazy(() => import('./components/common/SupportModal').then(m => ({ default: m.SupportModal })));
const ShareReportsModal = lazy(() => import('./components/caReports/ShareReportsModal').then(m => ({ default: m.ShareReportsModal })));
const PwaInstallModal = lazy(() => import('./components/common/PwaInstallModal').then(m => ({ default: m.PwaInstallModal })));
const DailyCashRegisterModal = lazy(() => import('./components/cashRegister/DailyCashRegisterModal').then(m => ({ default: m.DailyCashRegisterModal })));
const CashSessionFlowModal = lazy(() => import('./components/cashRegister/CashSessionFlowModal').then(m => ({ default: m.CashSessionFlowModal })));
import { useCashSessionStore } from './store/useCashSessionStore';
const AICopilotModal = lazy(() => import('./components/common/AICopilotModal').then(m => ({ default: m.AICopilotModal })));
const MultiDeviceSyncModal = lazy(() => import('./components/common/MultiDeviceSyncModal').then(m => ({ default: m.MultiDeviceSyncModal })));
const EssentialReportsModal = lazy(() => import('./components/common/EssentialReportsModal').then(m => ({ default: m.EssentialReportsModal })));
const InventoryChangeLogModal = lazy(() => import('./components/inventory/InventoryChangeLogModal').then(m => ({ default: m.InventoryChangeLogModal })));
const NotificationBoxModal = lazy(() => import('./components/common/NotificationBoxModal').then(m => ({ default: m.NotificationBoxModal })));
import { APP_NOTIFICATIONS, LATEST_NOTIFICATION_ID } from './data/notifications';

export type MainSection = 'billing' | 'products' | 'inventory' | 'customers' | 'sales' | 'promotions' | 'settings';

const VALID_SECTIONS: MainSection[] = ['billing', 'products', 'inventory', 'customers', 'sales', 'promotions', 'settings'];

function getInitialSection(): MainSection {
  // Always open on the Invoicing counter as the primary main home page
  if (typeof window !== 'undefined') {
    if (window.location.hash && window.location.hash !== '#billing') {
      try {
        window.history.replaceState(null, '', window.location.pathname + '#billing');
      } catch (_) {}
    }
  }
  return 'billing';
}

export function App() {
  const { isAuthenticated, user } = useAuthStore();
  const { openClosingModal, resetLoginGate } = useCashSessionStore();
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false);
  const [isInventoryChangeLogOpen, setIsInventoryChangeLogOpen] = useState(false);
  const [isNotificationBoxOpen, setIsNotificationBoxOpen] = useState(false);
  const [lastSeenNotifId, setLastSeenNotifId] = useState<string>(() => {
    try {
      return localStorage.getItem('webrajya_last_seen_notif_id') || '';
    } catch {
      return '';
    }
  });

  const unreadNotifCount = useMemo(() => {
    if (!lastSeenNotifId) return APP_NOTIFICATIONS.length;
    const idx = APP_NOTIFICATIONS.findIndex((n) => n.id === lastSeenNotifId);
    return idx === -1 ? APP_NOTIFICATIONS.length : idx;
  }, [lastSeenNotifId]);

  const markAllNotificationsRead = () => {
    setLastSeenNotifId(LATEST_NOTIFICATION_ID);
    try {
      localStorage.setItem('webrajya_last_seen_notif_id', LATEST_NOTIFICATION_ID);
    } catch {}
  };

  useEffect(() => {
    if (!isAuthenticated || !user) {
      resetLoginGate();
      return;
    }
    if (!getDeviceActiveUser()) {
      const remember = localStorage.getItem('webrajya_remember_device') !== 'false';
      setDeviceActiveUser(user, remember);
    }
    touchDeviceActiveUserHeartbeat();
    const hb = setInterval(() => {
      touchDeviceActiveUserHeartbeat();
    }, 30000);
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'webrajya_device_active_user' && !e.newValue) {
        useAuthStore.getState().logout();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      clearInterval(hb);
      window.removeEventListener('storage', onStorage);
    };
  }, [isAuthenticated, user, resetLoginGate]);
  const loadProducts = useProductStore((state) => state.loadProducts);
  const loadCustomers = useCustomerStore((state) => state.loadCustomers);
  const loadInvoices = useSalesStore((state) => state.loadInvoices);
  const cartItemsCount = useBillingStore((state) => state.items.length);
  const [billingTheme] = useBillingTheme();
  const products = useProductStore((state) => state.products);
  const lowStockCount = useMemo(
    () => products.filter(p => p.isActive !== false && p.stockQty <= p.minStockLevel && p.stockQty >= 0).length,
    [products]
  );

  // Preload lazy workspace tab chunks during idle time after login for instant tab switching
  useEffect(() => {
    if (!isAuthenticated) return;
    const preloadTabs = () => {
      void import('./components/products/ProductsSection');
      void import('./components/inventory/InventorySection');
      void import('./components/customers/CustomersSection');
      void import('./components/sales/SalesSection');
      void import('./components/settings/SettingsSection');
    };
    const w = window as any;
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(preloadTabs, { timeout: 2000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = setTimeout(preloadTabs, 1200);
    return () => clearTimeout(t);
  }, [isAuthenticated]);
  const toggleChatbot = useChatbotStore((state) => state.toggleOpen);
  const { status: realtimeStatus, connectedDevices, latencyMs } = useRealtimeStore();

  // Invoicing is the main default page whenever opening the app
  const [activeSection, setActiveSection] = useState<MainSection>(getInitialSection);
  const activeSectionRef = useRef<MainSection>(activeSection);
  activeSectionRef.current = activeSection;

  const { shopProfile, billingSettings, loadSettings } = useSettingsStore();
  const isPinLockActive = Boolean(billingSettings?.pinLockEnabled && billingSettings?.adminPinHash);
  const PROTECTED_SECTIONS: MainSection[] = ['products', 'inventory', 'settings'];
  const [unlockedSection, setUnlockedSection] = useState<MainSection | null>(null);
  const [pendingProtectedAction, setPendingProtectedAction] = useState<{
    section: MainSection;
    afterUnlock?: () => void;
  } | null>(null);

  const navigateToSection = (target: MainSection, afterUnlock?: () => void) => {
    if (PROTECTED_SECTIONS.includes(target) && isPinLockActive) {
      if (activeSection === target && unlockedSection === target) {
        afterUnlock?.();
        return;
      }
      setPendingProtectedAction({ section: target, afterUnlock });
      return;
    }
    setUnlockedSection(null);
    setActiveSection(target);
    afterUnlock?.();
  };

  const navigateToSectionRef = useRef(navigateToSection);
  navigateToSectionRef.current = navigateToSection;

  useEffect(() => {
    if (window.location.hash !== `#${activeSection}`) {
      window.location.hash = activeSection;
    }
  }, [activeSection]);

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '') as MainSection;
      if (hash === activeSectionRef.current) return;
      if (['billing', 'products', 'inventory', 'customers', 'sales', 'settings'].includes(hash)) {
        navigateToSectionRef.current(hash);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    if (!PROTECTED_SECTIONS.includes(activeSection) && unlockedSection !== null) {
      setUnlockedSection(null);
    }
  }, [activeSection, unlockedSection]);

  const [isCashRegisterOpen, setIsCashRegisterOpen] = useState(false);
  const [isEssentialReportsOpen, setIsEssentialReportsOpen] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);

  // Fullscreen state with bi-directional event synchronization
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const isDocFullscreen = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      );
      setIsFullscreen(isDocFullscreen);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!isFullscreen) {
        const docEl = document.documentElement as any;
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen();
        } else if (docEl.webkitRequestFullscreen) {
          await docEl.webkitRequestFullscreen();
        } else if (docEl.msRequestFullscreen) {
          await docEl.msRequestFullscreen();
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if ((document as any).webkitExitFullscreen) {
          await (document as any).webkitExitFullscreen();
        } else if ((document as any).msExitFullscreen) {
          await (document as any).msExitFullscreen();
        }
      }
    } catch (err) {
      console.warn('Fullscreen toggle failed or blocked by browser permissions:', err);
    }
  };

  const isSyncingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const initializeAppData = async () => {
      // Clear any legacy localStorage / IndexedDB cache in live online mode
      if (typeof window !== 'undefined') {
        try {
          localStorage.clear();
          await db.transaction('rw', [
            db.products, db.invoices, db.drafts, db.stockMovements,
            db.customers, db.suppliers, db.purchaseInvoices, db.keyValueSettings
          ], async () => {
            await db.stockMovements.clear();
            await db.products.clear();
            await db.invoices.clear();
            await db.drafts.clear();
            await db.purchaseInvoices.clear();
            await db.suppliers.clear();
            await db.customers.clear();
            await db.keyValueSettings.delete('activeBillingCart');
          });
          useBillingStore.getState().clearBill();
        } catch (_) {}
      }

      if (cancelled) return;

      // Initial data load from new Supabase Realtime project
      loadProducts(true);
      useBatchStore.getState().loadBatches(true);
      loadCustomers(true);
      loadInvoices(true);
      loadSettings();
      initializeRealtimeLiveSync();
      void updateRealtimePresence();

      // Phase 4: Weekly automatic storage retention (prunes >45d audit_logs, >90d drafts, >180d stock_movements)
      try {
        const lastPrune = Number(localStorage.getItem('webrajya_last_db_prune') || 0);
        const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
        if (Date.now() - lastPrune > SEVEN_DAYS_MS) {
          const sb = getSupabaseClient();
          if (sb) {
            Promise.resolve(sb.rpc('prune_old_records'))
              .then(({ error }) => {
                if (!error) {
                  localStorage.setItem('webrajya_last_db_prune', String(Date.now()));
                }
              })
              .catch(() => {});
          }
        }
      } catch (_) {}
    };

    initializeAppData();

    // Event-driven & adaptive background synchronization with Mutex
    let lastSilentSyncAt = Date.now();
    const MIN_SYNC_COOLDOWN_MS = 120_000; // 2 minutes cooldown between focus/fallback syncs

    const runSilentSync = async (force = false) => {
      if (isSyncingRef.current || (typeof document !== 'undefined' && document.visibilityState !== 'visible')) {
        return;
      }
      // Skip REST polling when Supabase Realtime WebSocket is connected (live updates arrive via push)
      const isRealtimeConnected = useRealtimeStore.getState().status === 'connected';
      if (!force && isRealtimeConnected) {
        return;
      }
      const now = Date.now();
      if (!force && now - lastSilentSyncAt < MIN_SYNC_COOLDOWN_MS) {
        return;
      }

      isSyncingRef.current = true;
      try {
        await Promise.allSettled([
          loadCustomers(true),
          loadInvoices(true),
          loadSettings()
        ]);
        lastSilentSyncAt = Date.now();
      } catch (_) {
        // Silent background suppression
      } finally {
        isSyncingRef.current = false;
      }
    };

    // Fallback 5-minute safety net (only runs when Realtime WebSocket is disconnected)
    const heartbeatInterval = setInterval(() => {
      void runSilentSync(false);
    }, 300_000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void runSilentSync(false);
      }
    };

    const handleOnlineSync = () => {
      void runSilentSync(true);
    };

    window.addEventListener('online', handleOnlineSync);
    window.addEventListener('focus', handleVisibilityChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      clearInterval(heartbeatInterval);
      window.removeEventListener('online', handleOnlineSync);
      window.removeEventListener('focus', handleVisibilityChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadProducts, loadCustomers, loadInvoices, loadSettings]);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isAddProductOpenFromApp, setIsAddProductOpenFromApp] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [isShareReportsOpen, setIsShareReportsOpen] = useState(false);

  const { 
    hasNativePrompt, isInstalled, isStandalone, isIos, promptInstall 
  } = usePwaInstall();
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [installModalTab, setInstallModalTab] = useState<'windows' | 'pwa'>('windows');
  const isInsideElectron = typeof window !== 'undefined' && !!window.electronAPI?.isElectron;

  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(event.target as Node)) {
        setIsToolsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsToolsMenuOpen(false);
      }
    };
    if (isToolsMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isToolsMenuOpen]);

  const [showBackupAlert, setShowBackupAlert] = useState<boolean>(false);

  const addToast = (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => {
    if (type !== 'error' && type !== 'warning') return;
    const id = 'toast_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    setToasts((prev) => {
      // Avoid stacking duplicate toast messages
      const isDuplicate = prev.some(t => t.title === title && t.description === description);
      if (isDuplicate) return prev;
      // Keep maximum 3 visible toasts on screen
      const trimmed = prev.length >= 3 ? prev.slice(-2) : prev;
      return [...trimmed, { id, type, title, description }];
    });
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Global Keyboard Navigation Shortcuts
  useKeyboardShortcuts({
    onF2_NewBill: () => {
      setActiveSection('billing');
    },
    onF4_SearchProduct: () => {
      setActiveSection('billing');
    },
    onF8_QuickPay: () => {
      if (activeSection !== 'billing') setActiveSection('billing');
    },
    onF9_SaveAndPrint: () => {
      if (activeSection !== 'billing') setActiveSection('billing');
    },
    onF10_HoldDraft: () => {
      if (activeSection !== 'billing') setActiveSection('billing');
    }
  });

  const isAdmin = user?.role === 'admin' || Boolean(user?.permissions?.settings) || Boolean(user?.permissions?.staffAdmin);
  const effectivePermissions = user?.permissions || ROLE_PERMISSION_PRESETS[user?.role || 'admin'];

  const allNavItems: { id: MainSection; label: string; icon: React.ReactNode; shortcut: string; adminOnly?: boolean }[] = [
    { id: 'billing', label: 'Invoicing', icon: <ShoppingCart className="w-4 h-4 text-current" />, shortcut: 'F2' },
    { id: 'products', label: 'Products', icon: <Package className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'inventory', label: 'Stock', icon: <Boxes className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'customers', label: 'Khata', icon: <Users className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'sales', label: 'Sales', icon: <Receipt className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'promotions', label: 'Offers', icon: <Tag className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4 text-current" />, shortcut: '', adminOnly: true },
  ];
  const navItems = allNavItems.filter((item) => effectivePermissions[item.id] !== false);
  const desktopNavItems = navItems.filter((item) => item.id !== 'settings');
  const canAccessSettings = effectivePermissions['settings'] !== false;

  // Render Login Page if user is not authenticated
  if (!isAuthenticated) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F7F4EC] flex items-center justify-center font-bold text-[#0F172A]">Loading WebRajya...</div>}>
        <LoginPage onOpenSupport={() => setIsSupportOpen(true)} />
        {isSupportOpen && <SupportModal isOpen={isSupportOpen} onClose={() => setIsSupportOpen(false)} />}
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#F3F6FC] text-[#15294D] flex flex-col antialiased">
      {/* Unified Single-Row Application Header (#10213F with Gold Bottom Border) */}
      <header className={`no-print bg-[#10213F] text-white shrink-0 border-b-2 border-[#E5AD45] shadow-sm sticky top-0 z-40 px-3 lg:px-5 flex items-center justify-between gap-2 safe-area-pt ${
        billingTheme === 'compact' ? 'min-h-[52px] md:h-[52px]' : 'min-h-[64px] md:h-[74px]'
      }`}>
        {/* LEFT: Brand Identity + Vertical Separator */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 rounded-[8px] bg-white p-0.5 shadow-xs shrink-0 flex items-center justify-center overflow-hidden border border-white/20">
            <img src="/logo.png" alt="WebRajya Invoice" className="w-full h-full object-contain" />
          </div>
          <div className="flex flex-col leading-none">
            <h1 className="text-[15px] font-bold text-white tracking-wide uppercase leading-tight">
              WEBRAJYA
            </h1>
            <span className="text-[11px] font-bold text-[#E5AD45] tracking-[0.14em] uppercase leading-tight">
              INVOICE
            </span>
          </div>
          <div className="hidden md:block h-8 w-px bg-white/15 ml-2 mr-1" />
        </div>

        {/* CENTER: Desktop Navigation Items */}
        <nav className="hidden md:flex items-center gap-1 overflow-x-auto no-scrollbar py-1 min-w-0">
          {desktopNavItems.map((item) => {
            const isActive = activeSection === item.id;
            const tooltip = item.shortcut ? `${item.label} (${item.shortcut})` : item.label;
            return (
              <button
                key={item.id}
                onClick={() => navigateToSection(item.id)}
                title={tooltip}
                aria-label={item.label}
                className={`relative flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-[8px] text-[13px] font-semibold tracking-wide transition-colors cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-[#2161E8] text-white shadow-xs'
                    : 'text-white/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.id === 'billing' && cartItemsCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#E5484D] text-white text-[10px] tabular-nums font-bold flex items-center justify-center">
                    {cartItemsCount}
                  </span>
                )}
                {item.id === 'inventory' && lowStockCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#F97316] text-white text-[10px] tabular-nums font-bold flex items-center justify-center">
                    {lowStockCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* RIGHT: Tools Dropdown, Settings, Fullscreen & Logout */}
        <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
          {/* Mobile-only Live Sync & User Pill */}
          <button
            type="button"
            onClick={() => setIsSyncModalOpen(true)}
            className={`md:hidden inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold border cursor-pointer ${
              realtimeStatus === 'connected'
                ? 'bg-[#0B1830] text-emerald-300 border-emerald-500/40'
                : 'bg-[#0B1830] text-amber-300 border-amber-400/40'
            }`}
            title="Live Sync Status"
          >
            <span className={`w-1.5 h-1.5 rounded-full ${realtimeStatus === 'connected' ? 'bg-[#159B55]' : 'bg-amber-400'}`} />
            <span>{realtimeStatus === 'connected' ? 'Live' : 'Sync'}</span>
          </button>

          <div
            className="md:hidden flex items-center gap-1 px-2 py-1 rounded-md bg-[#334155] border border-white/15 text-white text-[10px] font-bold max-w-[90px]"
            title={`Logged in as ${user?.name || user?.email || 'Admin'}`}
          >
            <span className="truncate">{user?.name || user?.email || 'Admin'}</span>
          </div>

          {/* Single Unified Menu for App Download, CA Reports, Register & Support */}
          <div className="relative" ref={toolsMenuRef}>
            <button
              type="button"
              onClick={() => setIsToolsMenuOpen((prev) => !prev)}
              className={`text-[13px] font-medium px-2.5 lg:px-3 py-1.5 rounded-[8px] border flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                isToolsMenuOpen
                  ? 'bg-[#2161E8] text-white border-[#2161E8]'
                  : 'bg-[#192F56] hover:bg-[#223C6A] text-white/95 hover:text-white border-white/15'
              }`}
              title="Tools (Install App, CA Reports, Cash Register, Support)"
              aria-expanded={isToolsMenuOpen}
              aria-haspopup="true"
            >
              <Wrench className="w-3.5 h-3.5 text-white/85 shrink-0" />
              <span>Tools</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-white/70 shrink-0 transition-transform duration-200 ${
                  isToolsMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {/* Dropdown Menu Popup */}
            {isToolsMenuOpen && (
              <div 
                className="absolute right-0 top-full mt-2 w-72 sm:w-80 bg-white rounded-xl shadow-2xl border border-slate-200 p-1.5 text-slate-800 z-50 animate-in fade-in zoom-in-95 duration-150"
                role="menu"
              >
                <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Quick Tools & Services
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                    6 Tools
                  </span>
                </div>

                <div className="py-1 space-y-1">
                  {/* 1. WebRajya AI Chatbot */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      toggleChatbot(true);
                      setIsToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-indigo-50 border border-transparent hover:border-indigo-200 transition-all group cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-white p-1 flex items-center justify-center shrink-0 shadow-xs border border-slate-200 group-hover:scale-105 transition-transform">
                      <img src="/logo.png" alt="WebRajya Logo" className="w-full h-full object-contain" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-xs text-slate-800 group-hover:text-indigo-950 flex items-center gap-1.5">
                          WebRajya AI Chatbot
                        </span>
                        <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                          Free AI
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        Ask questions, software directions & store help
                      </p>
                    </div>
                  </button>

                  {/* 2. App Download / Install */}
                  {!isInsideElectron ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setInstallModalTab(typeof navigator !== 'undefined' && /win/i.test(navigator.userAgent) ? 'windows' : 'pwa');
                        setIsInstallModalOpen(true);
                        setIsToolsMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-emerald-50 border border-transparent hover:border-emerald-200 transition-all group cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                        <Download className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-xs text-slate-800 group-hover:text-emerald-950">
                            {isInstalled || isStandalone ? 'App Ready' : 'Download / Install App'}
                          </span>
                          <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            {isInstalled || isStandalone ? 'Ready' : 'PC & Mobile'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          Windows desktop .exe & Mobile PWA
                        </p>
                      </div>
                    </button>
                  ) : (
                    <div className="w-full flex items-center gap-3 p-2 rounded-lg text-left bg-emerald-50/70 border border-emerald-200/80">
                      <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Monitor className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-xs text-emerald-950">Windows App Active</span>
                          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-200 text-emerald-900 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse"></span>
                            v1.0
                          </span>
                        </div>
                        <p className="text-[11px] text-emerald-700 truncate mt-0.5">Desktop Edition Installed</p>
                      </div>
                    </div>
                  )}

                  {/* Reports Quick Hub */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsEssentialReportsOpen(true);
                      setIsToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-[#F8FAFC] border border-transparent hover:border-[#E2E8F0] transition-colors group cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] text-[#2161E8] border border-[#DBEAFE] flex items-center justify-center shrink-0 group-hover:bg-[#2161E8] group-hover:text-white transition-colors">
                      <BarChart3 className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-xs text-[#0F172A]">
                          Reports
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                          5 Essential
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                        Sales, Gross Profit, Low Stock, Khata & GST
                      </p>
                    </div>
                  </button>

                  {/* 2. CA Reports */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsShareReportsOpen(true);
                      setIsToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-[#F8FAFC] border border-transparent hover:border-[#E2E8F0] transition-colors group cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-[#F1F5F9] text-[#10213F] border border-[#E2E8F0] flex items-center justify-center shrink-0 group-hover:bg-[#10213F] group-hover:text-white transition-colors">
                      <FileSpreadsheet className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-xs text-[#0F172A]">
                          CA Reports
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                          Excel / PDF
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                        Share monthly sales & tax data with CA
                      </p>
                    </div>
                  </button>

                  {/* 3. Daily Cash Register */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsCashRegisterOpen(true);
                      setIsToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-[#F8FAFC] border border-transparent hover:border-[#E2E8F0] transition-colors group cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] flex items-center justify-center shrink-0 group-hover:bg-[#B45309] group-hover:text-white transition-colors">
                      <Calculator className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-xs text-[#0F172A]">
                          Cash Register
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                          Daily Cash
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                        Daily cash drawer & day-end balance
                      </p>
                    </div>
                  </button>

                  {/* 4. Support */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSupportOpen(true);
                      setIsToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-[#F8FAFC] border border-transparent hover:border-[#E2E8F0] transition-colors group cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-[#F1F5F9] text-[#10213F] border border-[#E2E8F0] flex items-center justify-center shrink-0 group-hover:bg-[#10213F] group-hover:text-white transition-colors">
                      <Headphones className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-xs text-[#0F172A]">
                          Support
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                          Helpline
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                        Call / WhatsApp: 9630013483
                      </p>
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Notification Bell (Updates & Fixes) */}
          <button
            type="button"
            onClick={() => setIsNotificationBoxOpen(true)}
            className="relative inline-flex items-center justify-center p-2 rounded-[8px] border bg-[#192F56] hover:bg-[#223C6A] text-white/95 hover:text-white border-white/15 transition-colors cursor-pointer"
            title="Software Updates & Fixes"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow-xs">
                {unreadNotifCount}
              </span>
            )}
          </button>

          {/* Fullscreen Kiosk Mode Toggle (Laptop / Desktop Viewports Only) */}
          {canAccessSettings && (
            <button
              type="button"
              onClick={() => navigateToSection('settings')}
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeSection === 'settings'
                  ? 'bg-[#2161E8] text-white border-[#2161E8]'
                  : 'bg-[#192F56] hover:bg-[#223C6A] text-white/95 hover:text-white border-white/15'
              }`}
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>Settings</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className={`hidden lg:inline-flex items-center justify-center p-2 rounded-[8px] border transition-colors cursor-pointer ${
              isFullscreen
                ? 'bg-[#2161E8] text-white border-[#2161E8]'
                : 'bg-[#192F56] hover:bg-[#223C6A] text-white/90 hover:text-white border-white/15'
            }`}
            title={isFullscreen ? 'Exit Full Screen (Esc / F11)' : 'Enter Full Screen (F11 Kiosk Mode)'}
            aria-label={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4 shrink-0" />
            ) : (
              <Maximize2 className="w-4 h-4 shrink-0" />
            )}
          </button>

          <button
            onClick={() => openClosingModal()}
            className="bg-[#192F56] hover:bg-[#223C6A] text-white/95 hover:text-white font-medium text-[13px] px-2.5 lg:px-3 py-1.5 rounded-[8px] border border-white/15 flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Close Cash Session & Logout"
          >
            <LogOut className="w-3.5 h-3.5 text-white/85 shrink-0" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      {/* 7-Day Safety Net Automated Backup Reminder */}
      {showBackupAlert && (
        <div className="no-print bg-gradient-to-r from-amber-600 to-amber-700 text-white px-3 sm:px-4 py-2 text-xs flex items-center justify-between shadow-sm shrink-0 border-b border-amber-800">
          <div className="flex items-center gap-2 min-w-0 pr-2">
            <ShieldCheck className="w-4 h-4 text-amber-200 shrink-0" />
            <span className="truncate">
              <strong>Database Safety Reminder:</strong> No offline backup taken in the last 7 days. Download your JSON backup to protect sales and stock records.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                navigateToSection('settings', () => setShowBackupAlert(false));
              }}
              className="px-2.5 py-1 bg-white hover:bg-amber-50 text-amber-900 rounded-md font-black text-[11px] shadow-2xs transition-colors cursor-pointer"
            >
              Backup Now
            </button>
            <button
              onClick={() => {
                sessionStorage.setItem('webrajya_backup_banner_dismissed', 'true');
                setShowBackupAlert(false);
              }}
              className="p-1 hover:bg-white/20 rounded transition-colors text-white/90 cursor-pointer"
              title="Dismiss for this session"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Workspace Body: Full-Width Main Content */}
      <div className="flex-1 flex flex-col min-h-0">
        {/* Main Workspace Area (#F3F6FC background) */}
        <main className={`no-print flex-1 min-w-0 p-2 pb-28 w-full mx-auto overflow-x-hidden ${
          billingTheme === 'compact' ? 'md:px-3 md:py-2 md:pb-2' : 'md:px-4 md:py-3 md:pb-2'
        }`}>
          <WorkspaceErrorBoundary onReset={() => setActiveSection('billing')}>
            <Suspense fallback={
              <div className="flex items-center justify-center min-h-[350px] text-xs font-bold text-[#64748B]">
                <div className="w-5 h-5 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mr-2" />
                Loading workspace...
              </div>
            }>
              {/* Keep POS BillingSection mounted to eliminate re-mount lag when switching tabs */}
              <div className={activeSection === 'billing' ? 'block' : 'hidden'}>
                <BillingSection 
                  isActiveTab={activeSection === 'billing'}
                  onToast={addToast} 
                  onOpenSyncModal={() => setIsSyncModalOpen(true)}
                  onOpenAddProductModal={() => {
                    navigateToSection('products', () => setIsAddProductOpenFromApp(true));
                  }} 
                />
              </div>
            {isPinLockActive && PROTECTED_SECTIONS.includes(activeSection) && unlockedSection !== activeSection ? (
              <div className="max-w-md mx-auto mt-12 p-6 bg-white border border-[#D8E1EC] rounded-2xl text-center shadow-sm space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#DBEAFE] text-[#2563EB] flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6" />
                </div>
                <h3 className="text-base font-black text-[#172B4D]">PIN Lock Enabled</h3>
                <p className="text-xs text-[#64748B]">
                  Enter your admin PIN to access {activeSection === 'products' ? 'Products' : activeSection === 'inventory' ? 'Stock' : 'Settings'}.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveSection('billing')}
                    className="px-4 py-2 rounded-lg text-xs font-bold text-[#475569] bg-slate-100 hover:bg-slate-200 cursor-pointer"
                  >
                    Back to Billing
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingProtectedAction({ section: activeSection })}
                    className="px-4 py-2 rounded-lg text-xs font-extrabold text-white bg-[#2563EB] hover:bg-[#1D4ED8] cursor-pointer"
                  >
                    Unlock with PIN
                  </button>
                </div>
              </div>
            ) : (
              <>
                {activeSection === 'products' && (
                  <ProductsSection 
                    onToast={addToast} 
                    isAddModalOpenFromExternal={isAddProductOpenFromApp}
                    onCloseExternalModal={() => setIsAddProductOpenFromApp(false)}
                  />
                )}
                {activeSection === 'inventory' && <InventorySection onToast={addToast} />}
                {activeSection === 'customers' && <CustomersSection onToast={addToast} />}
                {activeSection === 'sales' && <SalesSection onToast={addToast} onNavigateToBilling={() => navigateToSection('billing')} />}
                {activeSection === 'promotions' && <PromotionsSection onToast={addToast} />}
                {activeSection === 'settings' && (isAdmin ? (
                  <SettingsSection onToast={addToast} />
                ) : (
                  <div className="p-8 text-center text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl">
                    Access Denied: Administrator role required to view Settings.
                  </div>
                ))}
              </>
            )}
            </Suspense>
          </WorkspaceErrorBoundary>
        </main>
      </div>

      {/* Mobile Fixed 5-Tab Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#10213F] text-white border-t border-[#E5AD45] flex items-center justify-around py-1.5 px-2 shadow-2xl safe-area-pb">
        {navItems
          .filter((item) => ['billing', 'inventory', 'customers', 'sales'].includes(item.id))
          .map((item) => {
            const isActive = activeSection === item.id;
            const shortLabel = item.id === 'billing' ? 'Billing' : item.label;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setIsMobileMoreOpen(false);
                  navigateToSection(item.id);
                }}
                className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-[10px] font-bold transition-all cursor-pointer flex-1 active:scale-95 ${
                  isActive
                    ? 'bg-[#2161E8] text-white shadow-xs font-black'
                    : 'text-blue-200/80 hover:text-white'
                }`}
              >
                <div className="relative w-5 h-5 flex items-center justify-center">
                  {item.icon}
                  {item.id === 'billing' && cartItemsCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#EF4444] text-white text-[9px] font-mono font-black flex items-center justify-center border border-[#10213F]">
                      {cartItemsCount}
                    </span>
                  )}
                  {item.id === 'inventory' && lowStockCount > 0 && (
                    <span className="absolute -top-1.5 -right-3 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[8px] font-mono font-black flex items-center justify-center border border-[#10213F]">
                      {lowStockCount > 99 ? '99+' : lowStockCount}
                    </span>
                  )}
                </div>
                <span className="mt-0.5 leading-none truncate max-w-full">{shortLabel}</span>
              </button>
            );
          })}

        <button
          type="button"
          onClick={() => setIsMobileMoreOpen((prev) => !prev)}
          className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-[10px] font-bold transition-all cursor-pointer flex-1 active:scale-95 ${
            isMobileMoreOpen || ['products', 'promotions', 'settings'].includes(activeSection)
              ? 'bg-[#2161E8] text-white shadow-xs font-black'
              : 'text-blue-200/80 hover:text-white'
          }`}
        >
          <LayoutGrid className="w-5 h-5" />
          <span className="mt-0.5 leading-none">More</span>
        </button>
      </nav>

      {/* Mobile "More" Menu Bottom Sheet (Products, Offers, Settings, Sync, User) */}
      {isMobileMoreOpen && (
        <div
          onClick={() => setIsMobileMoreOpen(false)}
          className="md:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-end animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-white rounded-t-2xl p-4 pb-8 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-black text-[#10213F]">All Menu & Tools</h3>
                <p className="text-[11px] text-slate-500">
                  Logged in as <strong className="text-[#10213F]">{user?.name || user?.email || 'Admin'}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileMoreOpen(false)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <button
                type="button"
                onClick={() => { setIsMobileMoreOpen(false); navigateToSection('products'); }}
                className="p-3 rounded-xl bg-blue-50 border border-blue-100 flex flex-col items-center gap-1.5 text-xs font-bold text-[#10213F]"
              >
                <Package className="w-5 h-5 text-[#2161E8]" />
                <span>Products</span>
              </button>
              <button
                type="button"
                onClick={() => { setIsMobileMoreOpen(false); navigateToSection('promotions'); }}
                className="p-3 rounded-xl bg-amber-50 border border-amber-100 flex flex-col items-center gap-1.5 text-xs font-bold text-[#10213F]"
              >
                <Tag className="w-5 h-5 text-amber-600" />
                <span>Offers</span>
              </button>
              {canAccessSettings && (
                <button
                  type="button"
                  onClick={() => { setIsMobileMoreOpen(false); navigateToSection('settings'); }}
                  className="p-3 rounded-xl bg-slate-100 border border-slate-200 flex flex-col items-center gap-1.5 text-xs font-bold text-[#10213F]"
                >
                  <Settings className="w-5 h-5 text-slate-700" />
                  <span>Settings</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => { setIsMobileMoreOpen(false); setIsSyncModalOpen(true); }}
                className="p-3 rounded-xl bg-emerald-50 border border-emerald-100 flex flex-col items-center gap-1.5 text-xs font-bold text-[#10213F]"
              >
                <Sparkles className="w-5 h-5 text-emerald-600" />
                <span>Live Sync</span>
              </button>
              <button
                type="button"
                onClick={() => { setIsMobileMoreOpen(false); setIsCashRegisterOpen(true); }}
                className="p-3 rounded-xl bg-indigo-50 border border-indigo-100 flex flex-col items-center gap-1.5 text-xs font-bold text-[#10213F]"
              >
                <Calculator className="w-5 h-5 text-indigo-600" />
                <span>Register</span>
              </button>
              <button
                type="button"
                onClick={() => { setIsMobileMoreOpen(false); openClosingModal(); }}
                className="p-3 rounded-xl bg-rose-50 border border-rose-100 flex flex-col items-center gap-1.5 text-xs font-bold text-rose-700"
              >
                <LogOut className="w-5 h-5 text-rose-600" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals rendered on-demand inside Suspense */}
      <Suspense fallback={null}>
        {/* Support Contact Modal */}
        {isSupportOpen && <SupportModal isOpen={isSupportOpen} onClose={() => setIsSupportOpen(false)} />}

        {/* Share Reports with CA Modal */}
        {isShareReportsOpen && (
          <ShareReportsModal
            isOpen={isShareReportsOpen}
            onClose={() => setIsShareReportsOpen(false)}
            onToast={addToast}
          />
        )}

        {/* PWA / Windows Install Modal (Laptop, Tablet & Mobile) */}
        {isInstallModalOpen && (
          <PwaInstallModal
            isOpen={isInstallModalOpen}
            onClose={() => setIsInstallModalOpen(false)}
            onInstall={promptInstall}
            hasNativePrompt={hasNativePrompt}
            isInstalled={isInstalled}
            isIos={isIos}
            initialTab={installModalTab}
          />
        )}

        {/* Mandatory Login / Logout Cash Session Flow */}
        <CashSessionFlowModal />

        {/* Daily Cash Register & Day-End Cash Closure Modal */}
        {isCashRegisterOpen && (
          <DailyCashRegisterModal
            isOpen={isCashRegisterOpen}
            onClose={() => setIsCashRegisterOpen(false)}
            shopProfile={shopProfile}
            onToast={addToast}
          />
        )}

        {isEssentialReportsOpen && (
          <EssentialReportsModal
            isOpen={isEssentialReportsOpen}
            onClose={() => setIsEssentialReportsOpen(false)}
            onNavigate={(sec) => navigateToSection(sec)}
            onOpenCaReports={() => setIsShareReportsOpen(true)}
            onOpenCashRegister={() => setIsCashRegisterOpen(true)}
            onOpenInventoryChangeLog={() => setIsInventoryChangeLogOpen(true)}
            onToast={addToast}
          />
        )}

        {isInventoryChangeLogOpen && (
          <InventoryChangeLogModal
            isOpen={isInventoryChangeLogOpen}
            onClose={() => setIsInventoryChangeLogOpen(false)}
            onToast={addToast}
          />
        )}

        {isNotificationBoxOpen && (
          <NotificationBoxModal
            isOpen={isNotificationBoxOpen}
            onClose={() => {
              markAllNotificationsRead();
              setIsNotificationBoxOpen(false);
            }}
            lastSeenId={lastSeenNotifId}
            onMarkAllRead={markAllNotificationsRead}
          />
        )}

        {/* Multi-Device Live Sync Status & Diagnostic Modal */}
        {isSyncModalOpen && (
          <MultiDeviceSyncModal
            isOpen={isSyncModalOpen}
            onClose={() => setIsSyncModalOpen(false)}
            onNavigateToSettings={() => {
              setIsSyncModalOpen(false);
              navigateToSection('settings');
            }}
          />
        )}

        {/* 100% Free WebRajya Invoice Chatbot */}
        <AICopilotModal
          onNavigateSection={(sec) => {
            navigateToSection(sec);
          }}
          onOpenModal={(modalType) => {
            navigateToSection('inventory', () => {
              setTimeout(() => {
                window.dispatchEvent(new CustomEvent('open-inventory-modal', { detail: modalType }));
              }, 80);
            });
          }}
        />
      </Suspense>

      {/* PIN Lock Gate Modal for Products, Stock & Settings */}
      <PinUnlockModal
        isOpen={pendingProtectedAction !== null}
        title={`Unlock ${
          pendingProtectedAction?.section === 'products'
            ? 'Products'
            : pendingProtectedAction?.section === 'inventory'
            ? 'Stock'
            : 'Settings'
        }`}
        subtitle="Enter your admin PIN to open this section"
        expectedPinHash={billingSettings?.adminPinHash || ''}
        onClose={() => {
          const wasBlockedCurrent =
            pendingProtectedAction &&
            activeSection === pendingProtectedAction.section &&
            unlockedSection !== activeSection;
          setPendingProtectedAction(null);
          if (wasBlockedCurrent) {
            setActiveSection('billing');
          }
        }}
        onSuccess={() => {
          if (!pendingProtectedAction) return;
          const { section, afterUnlock } = pendingProtectedAction;
          setPendingProtectedAction(null);
          setUnlockedSection(section);
          setActiveSection(section);
          afterUnlock?.();
        }}
      />

      {/* Toast Notification Container */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
