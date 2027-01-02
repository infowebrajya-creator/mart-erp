import React, { useState, useEffect, useRef, useMemo, Component, Suspense, lazy } from 'react';
import { 
  ShoppingBag, ShoppingCart, Package, Boxes, Users, Receipt, Settings, Store, 
  Headphones, LogOut, FileSpreadsheet, Download, Smartphone, Monitor,
  ShieldCheck, X, Calculator, LayoutGrid, ChevronDown, Maximize2, Minimize2,
  Sparkles, Lock, Wrench, Tag, BarChart3, Bell,
  ChevronRight, ListTodo, Trash2, RefreshCw
} from 'lucide-react';
import { BillingSection } from './components/billing/BillingSection';
import { useBillingTheme } from './hooks/useBillingTheme';
import { ToastContainer, ToastMessage } from './components/common/Toast';
import { PinUnlockModal } from './components/common/PinUnlockModal';
import { SecretAdminVaultModal, SecretVaultTab } from './components/common/SecretAdminVaultModal';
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
import {
  initializeRealtimeLiveSync,
  updateRealtimePresence,
  useRealtimeStore,
  flushOfflineBuffer,
  refreshPendingOfflineCount,
} from './lib/realtimeSync';
import { verifySecuritySecret, logVaultAccessAudit } from './lib/securityVerify';
import { getSupabaseClient } from './lib/supabase';
import { db } from './lib/db';

import { LoginPage } from './components/auth/LoginPage';

// Code-split heavy views to guarantee instant 0ms first-contentful-paint
const ProductsSection = lazy(() => import('./components/products/ProductsSection').then(m => ({ default: m.ProductsSection })));
const InventorySection = lazy(() => import('./components/inventory/InventorySection').then(m => ({ default: m.InventorySection })));
const CustomersSection = lazy(() => import('./components/customers/CustomersSection').then(m => ({ default: m.CustomersSection })));
const SalesSection = lazy(() => import('./components/sales/SalesSection').then(m => ({ default: m.SalesSection })));
const PromotionsSection = lazy(() => import('./components/promotions/PromotionsSection').then(m => ({ default: m.PromotionsSection })));
const TodoSection = lazy(() => import('./components/todos/TodoSection').then(m => ({ default: m.TodoSection })));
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

export type MainSection = 'billing' | 'products' | 'inventory' | 'customers' | 'sales' | 'promotions' | 'todos' | 'settings';

const VALID_SECTIONS: MainSection[] = ['billing', 'products', 'inventory', 'customers', 'sales', 'promotions', 'todos', 'settings'];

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
    }, 180_000);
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
  const { status: realtimeStatus, connectedDevices, latencyMs, pendingOfflineCount } = useRealtimeStore();
  const [isFlushingPending, setIsFlushingPending] = useState(false);

  useEffect(() => {
    void refreshPendingOfflineCount();
    const timer = setInterval(() => {
      void refreshPendingOfflineCount();
    }, 10_000);
    return () => clearInterval(timer);
  }, []);

  const handleFlushPendingQueue = async () => {
    if (isFlushingPending) return;
    setIsFlushingPending(true);
    try {
      await flushOfflineBuffer();
      await refreshPendingOfflineCount();
    } finally {
      setIsFlushingPending(false);
    }
  };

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
    const MIN_SYNC_COOLDOWN_MS = 300_000; // 5 minutes cooldown between focus/fallback syncs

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

    // Fallback 10-minute safety net (only runs when Realtime WebSocket is disconnected)
    const heartbeatInterval = setInterval(() => {
      void runSilentSync(false);
    }, 600_000);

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
  const [isToolsModifierHeld, setIsToolsModifierHeld] = useState(false);
  const [pendingSecretVaultTab, setPendingSecretVaultTab] = useState<SecretVaultTab | 'ca_reports' | null>(null);
  const [secretVaultTab, setSecretVaultTab] = useState<SecretVaultTab | null>(null);
  const toolsMenuRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click or Escape key, and track Cmd/Ctrl modifier while open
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
      setIsToolsModifierHeld(Boolean(event.metaKey || event.ctrlKey));
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      setIsToolsModifierHeld(Boolean(event.metaKey || event.ctrlKey));
    };
    const handleBlur = () => setIsToolsModifierHeld(false);
    if (isToolsMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('keyup', handleKeyUp);
      window.addEventListener('blur', handleBlur);
    } else {
      setIsToolsModifierHeld(false);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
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
    { id: 'todos', label: 'To-Do', icon: <ListTodo className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4 text-current" />, shortcut: '', adminOnly: true },
  ];
  const navItems = allNavItems.filter((item) => item.id === 'todos' || effectivePermissions[item.id] !== false);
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
    <div className="min-h-screen bg-[#F3F6FC] md:bg-[#EDEFF0] text-[#15294D] md:text-[#171B1F] flex flex-col antialiased">
      {/* Unified Single-Row Application Header (Mobile unchanged; Desktop uses PRO POS #FFFFFF + #1F4E8C + 1px #CDD2D6) */}
      <header className={`ios-nav no-print bg-[#10213F] md:bg-white text-white md:text-[#171B1F] shrink-0 border-b-2 border-[#E5AD45] md:border-b md:border-[#CDD2D6] shadow-sm md:shadow-none sticky top-0 z-40 px-3 lg:px-4 items-center justify-between gap-2 safe-area-pt ${
        activeSection === 'inventory' || activeSection === 'customers' || activeSection === 'sales' || activeSection === 'todos' ? 'hidden md:flex' : 'flex'
      } min-h-[64px] md:min-h-[56px] md:h-[56px]`}>
        {/* LEFT: Brand Identity + Vertical Separator */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 rounded-[8px] md:rounded-[6px] bg-white p-0.5 shadow-xs md:shadow-none shrink-0 flex items-center justify-center overflow-hidden border border-white/20 md:border-[#CDD2D6]">
            <img src="/logo.png" alt="PRO MART POS by WebRajya" className="w-full h-full object-contain" />
          </div>
          <div className="flex flex-col leading-none">
            <h1 className="text-[15px] font-bold md:font-semibold text-white md:text-[#171B1F] tracking-wide md:tracking-normal uppercase md:normal-case leading-tight">
              PRO MART
            </h1>
            <span className="text-[11px] font-bold md:font-medium text-[#E5AD45] md:text-[#4C555E] tracking-[0.14em] md:tracking-normal uppercase md:normal-case leading-tight">
              POS by WebRajya
            </span>
          </div>
          <div className="hidden md:block h-6 w-px bg-[#CDD2D6] ml-2 mr-1" />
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
                className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-[13px] font-medium transition-colors duration-[80ms] cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-[#1F4E8C] text-white font-semibold'
                    : 'text-[#4C555E] hover:bg-[#EDEFF0] hover:text-[#171B1F]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.id === 'billing' && cartItemsCount > 0 && (
                  <span className={`min-w-[18px] h-[18px] px-1.5 rounded-[4px] text-[11px] tabular-nums font-semibold flex items-center justify-center ${
                    isActive ? 'bg-white/20 text-white' : 'bg-[#C62828] text-white'
                  }`}>
                    {cartItemsCount}
                  </span>
                )}
                {item.id === 'inventory' && lowStockCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1.5 rounded-[4px] bg-[#E8A317] text-[#171B1F] text-[11px] tabular-nums font-semibold flex items-center justify-center">
                    {lowStockCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* RIGHT: Tools Dropdown, Settings, Fullscreen & Logout */}
        <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
          {/* Mobile-only Live Sync & Pending Queue Pill */}
          <button
            type="button"
            onClick={() => {
              if (pendingOfflineCount > 0) {
                void handleFlushPendingQueue();
              } else {
                setIsSyncModalOpen(true);
              }
            }}
            className={`md:hidden inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold border cursor-pointer ${
              pendingOfflineCount > 0
                ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                : realtimeStatus === 'connected'
                ? 'bg-[#0B1830] text-emerald-300 border-emerald-500/40'
                : 'bg-[#0B1830] text-amber-300 border-amber-400/40'
            }`}
            title={pendingOfflineCount > 0 ? 'Tap to flush pending offline records to cloud' : 'Live Sync Status'}
          >
            {pendingOfflineCount > 0 ? (
              <>
                <RefreshCw className={`w-2.5 h-2.5 ${isFlushingPending ? 'animate-spin' : ''}`} />
                <span>{pendingOfflineCount} Pending</span>
              </>
            ) : (
              <>
                <span className={`w-1.5 h-1.5 rounded-full ${realtimeStatus === 'connected' ? 'bg-[#159B55]' : 'bg-amber-400'}`} />
                <span>{realtimeStatus === 'connected' ? 'Live' : 'Sync'}</span>
              </>
            )}
          </button>

          {/* Desktop Pending Sync Queue Pill + 1-Tap Flush */}
          {pendingOfflineCount > 0 ? (
            <button
              type="button"
              onClick={() => { void handleFlushPendingQueue(); }}
              disabled={isFlushingPending}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100 text-xs font-bold transition-colors cursor-pointer"
              title="Unsynced offline bills or stock updates waiting. Click to flush to Supabase now."
            >
              <RefreshCw className={`w-3.5 h-3.5 text-amber-700 ${isFlushingPending ? 'animate-spin' : ''}`} />
              <span className="tabular-nums">{pendingOfflineCount} Pending</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsSyncModalOpen(true)}
              className="hidden lg:inline-flex items-center gap-1.5 px-2 py-1.5 rounded-[6px] bg-white hover:bg-[#EDEFF0] border border-[#CDD2D6] text-[#171B1F] text-xs font-medium transition-colors cursor-pointer"
              title="All local bills & stock changes synced to Supabase"
            >
              <span className={`w-2 h-2 rounded-full ${realtimeStatus === 'connected' ? 'bg-[#15803D]' : 'bg-amber-500'}`} />
              <span>{realtimeStatus === 'connected' ? 'Synced' : 'Offline'}</span>
            </button>
          )}

          <div
            className="md:hidden flex items-center gap-1 px-2 py-1 rounded-md bg-[#334155] border border-white/15 text-white text-[10px] font-bold max-w-[90px]"
            title={`Logged in as ${user?.name || user?.email || 'Admin'}`}
          >
            <span className="truncate">{user?.name || user?.email || 'Admin'}</span>
          </div>

          {/* Single Unified Menu for App Download, CA Reports, Register & Support (Desktop; on mobile moved to More sheet) */}
          <div className="relative hidden md:block" ref={toolsMenuRef}>
            <button
              type="button"
              onClick={() => setIsToolsMenuOpen((prev) => !prev)}
              className={`text-[13px] font-medium px-2.5 lg:px-3 py-1.5 rounded-[6px] border flex items-center gap-1.5 whitespace-nowrap transition-colors duration-[80ms] cursor-pointer ${
                isToolsMenuOpen
                  ? 'bg-[#1F4E8C] text-white border-[#1F4E8C]'
                  : 'bg-white hover:bg-[#EDEFF0] text-[#171B1F] border-[#CDD2D6]'
              }`}
              title="Tools (Install App, CA Reports, Cash Register, Support)"
              aria-expanded={isToolsMenuOpen}
              aria-haspopup="true"
            >
              <Wrench className={`w-3.5 h-3.5 shrink-0 ${isToolsMenuOpen ? 'text-white' : 'text-[#4C555E]'}`} />
              <span>Tools</span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                  isToolsMenuOpen ? 'rotate-180 text-white' : 'text-[#4C555E]'
                }`}
              />
            </button>

            {/* Dropdown Menu Popup */}
            {isToolsMenuOpen && (
              <div 
                className="absolute right-0 top-full mt-2 w-72 sm:w-80 bg-white rounded-xl shadow-2xl border border-slate-200 p-1.5 text-slate-800 z-50 animate-in fade-in zoom-in-95 duration-150"
                role="menu"
              >
                <div className="px-3 py-2 border-b border-[#E2E8F0] flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#64748B]">
                    Quick tools & services
                  </span>
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                    6 tools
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
                    className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-[#F8FAFC] border border-transparent hover:border-[#E2E8F0] transition-colors group cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-white p-1 flex items-center justify-center shrink-0 border border-[#E2E8F0]">
                      <img src="/logo.png" alt="WebRajya Logo" className="w-full h-full object-contain" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-xs text-[#0F172A]">
                          WebRajya AI Chatbot
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                          AI
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B] truncate mt-0.5">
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
                      className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-[#F8FAFC] border border-transparent hover:border-[#E2E8F0] transition-colors group cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-lg bg-[#F1F5F9] text-[#10213F] border border-[#E2E8F0] flex items-center justify-center shrink-0 group-hover:bg-[#10213F] group-hover:text-white transition-colors">
                        <Download className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-xs text-[#0F172A]">
                            {isInstalled || isStandalone ? 'App Ready' : 'Download / Install App'}
                          </span>
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                            {isInstalled || isStandalone ? 'Ready' : 'PC & Mobile'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64748B] truncate mt-0.5">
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

                  {/* Secret Admin Vault Options — revealed only while holding Cmd / Ctrl */}
                  {isToolsModifierHeld && (
                    <div className="pt-1.5 mt-1.5 border-t border-[#FCA5A5] space-y-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          setPendingSecretVaultTab('exports');
                        }}
                        className="w-full flex items-center gap-3 p-2 rounded-lg text-left bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FCA5A5] transition-colors cursor-pointer"
                      >
                        <div className="w-9 h-9 rounded-lg bg-[#991B1B] text-white flex items-center justify-center shrink-0">
                          <Download className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-xs text-[#991B1B]">
                              All Data Exports
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#991B1B] text-white">
                              PIN
                            </span>
                          </div>
                          <p className="text-[11px] text-[#7F1D1D] truncate mt-0.5">
                            Master Excel, JSON Backup &amp; all CSVs
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          setPendingSecretVaultTab('ca_reports');
                        }}
                        className="w-full flex items-center gap-3 p-2 rounded-lg text-left bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FCA5A5] transition-colors cursor-pointer"
                      >
                        <div className="w-9 h-9 rounded-lg bg-[#991B1B] text-white flex items-center justify-center shrink-0">
                          <FileSpreadsheet className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-xs text-[#991B1B]">
                              CA Reports (Excel / PDF)
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#991B1B] text-white">
                              PIN
                            </span>
                          </div>
                          <p className="text-[11px] text-[#7F1D1D] truncate mt-0.5">
                            Monthly sales &amp; GST tax export pack
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          setPendingSecretVaultTab('deleted_sales');
                        }}
                        className="w-full flex items-center gap-3 p-2 rounded-lg text-left bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FCA5A5] transition-colors cursor-pointer"
                      >
                        <div className="w-9 h-9 rounded-lg bg-[#991B1B] text-white flex items-center justify-center shrink-0">
                          <Trash2 className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-xs text-[#991B1B]">
                              Deleted Sales Archive
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#991B1B] text-white">
                              PIN
                            </span>
                          </div>
                          <p className="text-[11px] text-[#7F1D1D] truncate mt-0.5">
                            View &amp; export deleted bills from Supabase
                          </p>
                        </div>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Notification Bell (Updates & Fixes) */}
          <button
            type="button"
            onClick={() => setIsNotificationBoxOpen(true)}
            className="relative inline-flex items-center justify-center p-2 rounded-[8px] md:rounded-[6px] border bg-[#192F56] md:bg-white hover:bg-[#223C6A] md:hover:bg-[#EDEFF0] text-white/95 md:text-[#171B1F] border-white/15 md:border-[#CDD2D6] transition-colors duration-[80ms] cursor-pointer"
            title="Software Updates & Fixes"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#C62828] text-white text-[10px] tabular-nums font-bold flex items-center justify-center">
                {unreadNotifCount}
              </span>
            )}
          </button>

          {/* Settings Button (Desktop) */}
          {canAccessSettings && (
            <button
              type="button"
              onClick={() => navigateToSection('settings')}
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border text-[13px] font-medium transition-colors duration-[80ms] cursor-pointer whitespace-nowrap ${
                activeSection === 'settings'
                  ? 'bg-[#1F4E8C] text-white border-[#1F4E8C] font-semibold'
                  : 'bg-white hover:bg-[#EDEFF0] text-[#171B1F] border-[#CDD2D6]'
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
            className={`hidden lg:inline-flex items-center justify-center p-2 rounded-[6px] border transition-colors duration-[80ms] cursor-pointer ${
              isFullscreen
                ? 'bg-[#1F4E8C] text-white border-[#1F4E8C]'
                : 'bg-white hover:bg-[#EDEFF0] text-[#171B1F] border-[#CDD2D6]'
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
            className="hidden md:flex bg-white hover:bg-[#EDEFF0] text-[#171B1F] font-medium text-[13px] px-2.5 lg:px-3 py-1.5 rounded-[6px] border border-[#CDD2D6] items-center gap-1.5 transition-colors duration-[80ms] cursor-pointer"
            title="Close Cash Session & Logout"
          >
            <LogOut className="w-3.5 h-3.5 text-[#4C555E] shrink-0" />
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
                {activeSection === 'todos' && <TodoSection onToast={addToast} />}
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

      {/* Phone tab bar */}
      <nav className="ios-tabbar md:hidden no-print" aria-label="Main">
        {navItems
          .filter((item) => ['billing', 'inventory', 'customers', 'sales'].includes(item.id))
          .map((item) => {
            const count = item.id === 'billing' ? cartItemsCount : item.id === 'inventory' ? lowStockCount : 0;
            return (
              <button
                key={item.id}
                type="button"
                className="ios-tab"
                aria-current={!isMobileMoreOpen && activeSection === item.id ? 'page' : undefined}
                onClick={() => { setIsMobileMoreOpen(false); navigateToSection(item.id); }}
              >
                {item.icon}
                <span>{item.id === 'billing' ? 'Billing' : item.label}</span>
                {count > 0 && <span className="ios-badge">{count > 99 ? '99+' : count}</span>}
              </button>
            );
          })}
        <button
          type="button"
          className="ios-tab"
          aria-current={isMobileMoreOpen || ['products', 'promotions', 'todos', 'settings'].includes(activeSection) ? 'page' : undefined}
          onClick={() => setIsMobileMoreOpen((prev) => !prev)}
        >
          <LayoutGrid />
          <span>More</span>
        </button>
      </nav>

      {isMobileMoreOpen && (
        <div className="ios-scrim md:hidden no-print" onClick={() => setIsMobileMoreOpen(false)}>
          <div className="ios-sheet" role="dialog" aria-label="More" onClick={(e) => e.stopPropagation()}>
            <h3>More</h3>
            <p>Signed in as {user?.name || user?.email || 'Admin'}</p>
            <div className="ios-group">
              <button type="button" className="ios-row" onClick={() => { setIsMobileMoreOpen(false); navigateToSection('products'); }}>
                <Package /><span>Products<ChevronRight /></span>
              </button>
              <button type="button" className="ios-row" onClick={() => { setIsMobileMoreOpen(false); navigateToSection('promotions'); }}>
                <Tag /><span>Offers<ChevronRight /></span>
              </button>
              <button type="button" className="ios-row" onClick={() => { setIsMobileMoreOpen(false); navigateToSection('todos'); }}>
                <ListTodo /><span>To-Do<ChevronRight /></span>
              </button>
            </div>
            <div className="ios-group">
              <button type="button" className="ios-row" onClick={() => { setIsMobileMoreOpen(false); setIsEssentialReportsOpen(true); }}>
                <BarChart3 /><span>Reports<ChevronRight /></span>
              </button>
              <button type="button" className="ios-row" onClick={() => { setIsMobileMoreOpen(false); setIsCashRegisterOpen(true); }}>
                <Calculator /><span>Cash register<ChevronRight /></span>
              </button>
              <button type="button" className="ios-row" onClick={() => { setIsMobileMoreOpen(false); setIsSyncModalOpen(true); }}>
                <Sparkles /><span>Live sync<ChevronRight /></span>
              </button>
              <button type="button" className="ios-row" onClick={() => { setIsMobileMoreOpen(false); toggleChatbot(true); }}>
                <Sparkles /><span>AI assistant<ChevronRight /></span>
              </button>
            </div>
            <div className="ios-group">
              <button type="button" className="ios-row" onClick={() => { setIsMobileMoreOpen(false); setIsNotificationBoxOpen(true); }}>
                <Bell /><span>Updates & alerts<ChevronRight /></span>
              </button>
              {!isInsideElectron && (
                <button
                  type="button"
                  className="ios-row"
                  onClick={() => {
                    setIsMobileMoreOpen(false);
                    setInstallModalTab(typeof navigator !== 'undefined' && /win/i.test(navigator.userAgent) ? 'windows' : 'pwa');
                    setIsInstallModalOpen(true);
                  }}
                >
                  <Download /><span>Install app<ChevronRight /></span>
                </button>
              )}
              <button type="button" className="ios-row" onClick={() => { setIsMobileMoreOpen(false); setIsSupportOpen(true); }}>
                <Headphones /><span>Support<ChevronRight /></span>
              </button>
              {canAccessSettings && (
              <button type="button" className="ios-row" onClick={() => { setIsMobileMoreOpen(false); navigateToSection('settings'); }}>
                <Settings /><span>Settings<ChevronRight /></span>
              </button>
              )}
            </div>
            <div className="ios-group">
              <button type="button" className="ios-row ios-destructive" onClick={() => { setIsMobileMoreOpen(false); openClosingModal(); }}>
                Log out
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

      {/* PIN Gate (0000) for Secret Tools Vault (All Exports & Deleted Sales Archive) */}
      <PinUnlockModal
        isOpen={pendingSecretVaultTab !== null}
        title="PIN Authorization Required"
        subtitle={
          pendingSecretVaultTab === 'deleted_sales'
            ? 'Enter PIN to open Deleted Sales Archive'
            : pendingSecretVaultTab === 'ca_reports'
            ? 'Enter PIN to open CA Reports'
            : 'Enter PIN to open All Data Exports'
        }
        description="Enter the 4-digit PIN to access this restricted admin section."
        inputLabel="PIN"
        maxLength={10}
        expectedPinHash="f8fb0778ad4f787c840a804ee45eebbda1f40e4ddb3005a2c210be56267a40a3"
        onVerifyAsync={(plain) =>
          verifySecuritySecret(
            'vault_pin',
            plain,
            'f8fb0778ad4f787c840a804ee45eebbda1f40e4ddb3005a2c210be56267a40a3'
          )
        }
        onClose={() => setPendingSecretVaultTab(null)}
        onSuccess={() => {
          const tab = pendingSecretVaultTab;
          setPendingSecretVaultTab(null);
          const actor = user?.name || user?.email || 'Admin';
          if (tab === 'ca_reports') {
            void logVaultAccessAudit('vault_ca_reports_opened', actor);
            setIsShareReportsOpen(true);
          } else if (tab === 'deleted_sales') {
            void logVaultAccessAudit('vault_deleted_sales_opened', actor);
            setSecretVaultTab(tab);
          } else if (tab) {
            void logVaultAccessAudit('vault_exports_opened', actor);
            setSecretVaultTab(tab);
          }
        }}
      />

      <SecretAdminVaultModal
        isOpen={secretVaultTab !== null}
        initialTab={secretVaultTab || 'exports'}
        onClose={() => setSecretVaultTab(null)}
        onToast={addToast}
      />

      {/* Toast Notification Container */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
