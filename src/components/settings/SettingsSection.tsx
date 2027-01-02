import React, { useState, useEffect } from 'react';
import { 
  Store, Save, RefreshCw, Download, Upload, ShieldCheck, Trash2,
  Printer, Receipt, FileText, CheckCircle2, Usb, Scissors, Zap, DollarSign, Info, Monitor,
  Volume2, VolumeX, Bluetooth, ShoppingBag, MessageCircle, Image as ImageIcon,
  ArrowLeft, ChevronRight, Settings, Sparkles, Key, Eye, EyeOff, ExternalLink, Keyboard,
  ScanBarcode, Barcode, Tag, Lock
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { PinUnlockModal } from '../common/PinUnlockModal';
import { StaffRolesPanel } from './StaffRolesPanel';
import { IosLargeTitleBar, IosInsetGroup, IosListRow } from '../ios';
import { getSupabaseClient } from '../../lib/supabase';
import { hashPassword, constantTimeEqual } from '../../utils/sanitize';
import { BarcodeGeneratorModal } from '../products/BarcodeGeneratorModal';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useProductStore } from '../../store/useProductStore';
import { useSalesStore } from '../../store/useSalesStore';
import type { Invoice } from '../../types';
import { useCustomerStore } from '../../store/useCustomerStore';
import { usePurchaseStore } from '../../store/usePurchaseStore';
import { useAuthStore } from '../../store/useAuthStore';
import { exportMasterFullDataExcel, exportFullLocalBackupJson, importMasterFullDataExcel, importFullLocalBackupJson } from '../../lib/exportProcessor';
import { flushOfflineBuffer } from '../../lib/realtimeSync';
import { useBatchStore } from '../../store/useBatchStore';
import { useExpenseStore } from '../../store/useExpenseStore';
import { logComplianceEvent } from '../../lib/auditLogger';
import { ShopProfileSchema } from '../../utils/validation';
import { PaperSize, PrintEngine, BillingSettings, SilentPrintMode, AndroidPrintBridgeMode } from '../../types';
import { testRawBtPrint } from '../../lib/print';
import { checkLocalBridgeHealth, DEFAULT_LOCAL_BRIDGE_URL } from '../../lib/silentPrintManager';
import { PwaInstallModal } from '../common/PwaInstallModal';
import { DesktopDownloadGateModal } from '../common/DesktopDownloadGateModal';
import { type DesktopPlatformTarget } from '../../utils/constants';
import { useBillingTheme } from '../../hooks/useBillingTheme';
import { usePwaInstall } from '../../utils/usePwaInstall';
import { isSoundEnabled, setSoundEnabled, playBeep, playCashChime, playError } from '../../utils/audio';
import { 
  pairUsbPrinter, testUsbPrinter, testUsbCut, testUsbCashDrawer, 
  getUsbPrinterStatus, isWebUsbSupported 
} from '../../lib/usbPrinter';
import {
  isBluetoothSupported,
  isBluetoothPrinterConnected,
  getConnectedBluetoothName,
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  printTestBluetooth
} from '../../lib/bluetoothPrinter';

interface SettingsSectionProps {
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const SettingsSection: React.FC<SettingsSectionProps> = ({ onToast }) => {
  const { 
    shopProfile, printSettings, billingSettings, supabaseConfig, isLoading, isTestingConnection,
    loadSettings, saveShopProfile, savePrintSettings, saveBillingSettings, saveSupabaseConfig, testConnection, exportBackupJSON, importBackupJSON, clearAllDemoData
  } = useSettingsStore();

  const { products, loadProducts } = useProductStore();
  const { loadInvoices, syncInvoicesWithSupabase: syncInvoices, fetchDeletedInvoicesFromCloud } = useSalesStore();

  const { syncWithSupabase: syncProducts } = useProductStore();

  const [activeTab, setActiveTab] = useState<'general' | 'appearance' | 'staff' | 'shop' | 'billing' | 'print' | 'hardware' | 'backup' | 'sound' | 'ai' | 'shortcuts' | null>(null);
  const [billingTheme, setBillingTheme] = useBillingTheme();
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const [isSetPinModalOpen, setIsSetPinModalOpen] = useState(false);
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [pinFormError, setPinFormError] = useState('');
  const [pendingPinDisable, setPendingPinDisable] = useState(false);
  const [isAdminPwdModalOpen, setIsAdminPwdModalOpen] = useState(false);
  const [currentAdminPwd, setCurrentAdminPwd] = useState('');
  const [newAdminPwd, setNewAdminPwd] = useState('');
  const [confirmAdminPwd, setConfirmAdminPwd] = useState('');
  const [adminPwdError, setAdminPwdError] = useState('');
  const [isBarcodeModalOpen, setIsBarcodeModalOpen] = useState(false);
  const [isModifierHeld, setIsModifierHeld] = useState(false);
  const [isDeletedSalesOpen, setIsDeletedSalesOpen] = useState(false);
  const [pendingDeletedSalesPin, setPendingDeletedSalesPin] = useState(false);
  const [deletedInvoices, setDeletedInvoices] = useState<Invoice[]>([]);
  const [isLoadingDeletedSales, setIsLoadingDeletedSales] = useState(false);
  const [deletedSalesSearch, setDeletedSalesSearch] = useState('');
  const [deletedDateFrom, setDeletedDateFrom] = useState('');
  const [deletedDateTo, setDeletedDateTo] = useState('');

  useEffect(() => {
    if (activeTab !== 'general' && activeTab !== 'backup') {
      setIsModifierHeld(false);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      setIsModifierHeld(Boolean(e.metaKey || e.ctrlKey));
    };
    const handleBlur = () => setIsModifierHeld(false);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('keyup', handleKey);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('keyup', handleKey);
      window.removeEventListener('blur', handleBlur);
    };
  }, [activeTab]);

  const handleOpenDeletedSalesArchive = async () => {
    setIsDeletedSalesOpen(true);
    setIsLoadingDeletedSales(true);
    try {
      const list = await fetchDeletedInvoicesFromCloud();
      setDeletedInvoices(list);
    } catch (err: any) {
      onToast('error', 'Load Failed', err?.message || 'Could not load deleted sales from Supabase.');
    } finally {
      setIsLoadingDeletedSales(false);
    }
  };

  const filteredDeletedInvoices = deletedInvoices.filter((inv) => {
    const q = deletedSalesSearch.trim().toLowerCase();
    if (q) {
      const match =
        inv.invoiceNumber.toLowerCase().includes(q) ||
        (inv.customerName || '').toLowerCase().includes(q) ||
        (inv.customerMobile || '').includes(q);
      if (!match) return false;
    }
    if (deletedDateFrom && inv.date < deletedDateFrom) return false;
    if (deletedDateTo && inv.date > deletedDateTo) return false;
    return true;
  });

  const handleExportDeletedSalesCsv = () => {
    const headers = ['Bill No', 'Bill Date', 'Deleted At', 'Customer', 'Mobile', 'Items', 'Mode', 'Net Amount'];
    const rows = filteredDeletedInvoices.map((inv) => [
      inv.invoiceNumber,
      inv.date,
      inv.deletedAt ? new Date(inv.deletedAt).toLocaleString('en-IN') : '',
      `"${(inv.customerName || 'Cash Customer').replace(/"/g, '""')}"`,
      inv.customerMobile || '',
      inv.items?.length || 0,
      inv.paymentMode,
      inv.netPayable.toFixed(2),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Deleted_Sales_Report_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const [hardwareScanInput, setHardwareScanInput] = useState('');
  const [lastHardwareScan, setLastHardwareScan] = useState<{
    code: string;
    length: number;
    speedMs: number;
    matchedProduct?: any;
    timestamp: string;
  } | null>(null);
  const scanStartTimeRef = React.useRef<number | null>(null);
  const [lastBackupTime, setLastBackupTime] = useState<string | null>(() => 
    typeof window !== 'undefined' ? localStorage.getItem('webrajya_last_backup_date') : null
  );
  const currentUser = useAuthStore((s) => s.user);
  const isAdminUser = currentUser?.role === 'admin';
  const [pendingMasterAction, setPendingMasterAction] = useState<{
    kind: 'export_excel' | 'export_json' | 'import_file';
    file?: File;
  } | null>(null);
  const [isExportingMaster, setIsExportingMaster] = useState(false);

  const reloadAllStoresAfterImport = async () => {
    await Promise.all([
      loadProducts(true),
      loadInvoices(),
      useCustomerStore.getState().loadCustomers(true),
      useBatchStore.getState().loadBatches(true),
      useExpenseStore.getState().loadExpenses(),
    ]).catch(() => {});
    flushOfflineBuffer().catch(() => {});
  };

  const executeMasterAction = async (action: { kind: 'export_excel' | 'export_json' | 'import_file'; file?: File }) => {
    setIsExportingMaster(true);
    try {
      if (action.kind === 'export_excel') {
        const res = await exportMasterFullDataExcel();
        onToast('success', 'Master Excel Exported', `Exported all ${res.totalSheets} sheets (${res.counts.products} products, ${res.counts.customers} customers, ${res.counts.invoices} bills).`);
      } else if (action.kind === 'export_json') {
        await exportFullLocalBackupJson();
        onToast('success', 'Complete JSON Backup Downloaded', 'Full local database snapshot saved.');
      } else if (action.kind === 'import_file' && action.file) {
        const isJson = action.file.name.toLowerCase().endsWith('.json');
        const summary = isJson
          ? await importFullLocalBackupJson(await action.file.text())
          : await importMasterFullDataExcel(action.file);
        await reloadAllStoresAfterImport();
        onToast(
          'success',
          'Master Data Restored',
          `Imported ${summary.products} products, ${summary.customers} customers, ${summary.invoices} invoices, ${summary.shopExpenses} expenses.`
        );
      }

      await logComplianceEvent({
        action: 'INVOICE_CREATED',
        recordId: `master_${action.kind}`,
        newPayload: { action: action.kind, fileName: action.file?.name || null },
        userId: currentUser?.id,
        userName: currentUser?.name || 'Admin',
        userRole: currentUser?.role || 'admin',
        reasonCode: 'ADMIN_MASTER_BACKUP',
        reasonNote: `Admin executed ${action.kind}`,
      });
    } catch (err: any) {
      onToast('error', 'Master Operation Failed', err?.message || 'Could not process file.');
    } finally {
      setIsExportingMaster(false);
    }
  };

  // SHA-256('webrajya_pos_v1:<developer_password>') — never store raw password in UI/bundle
  const MASTER_EXPORT_PASSWORD_HASH = '485097b0415604325f95903d3aa8fbe3c5020d5cd5eb761a85421723515649d4';
  const SECRET_PIN_0000_HASH = 'f8fb0778ad4f787c840a804ee45eebbda1f40e4ddb3005a2c210be56267a40a3';
  const [pendingDesktopDownload, setPendingDesktopDownload] = useState<DesktopPlatformTarget | null>(null);

  const triggerMasterAction = (action: { kind: 'export_excel' | 'export_json' | 'import_file'; file?: File }) => {
    setPendingMasterAction(action);
  };

  // Gemini AI Key State
  const { geminiApiKey, openaiApiKey, aiProvider, setGeminiApiKey, setOpenaiApiKey, setAiProvider } = usePurchaseStore();
  const [apiKeyInput, setApiKeyInput] = useState(geminiApiKey);
  const [openaiKeyInput, setOpenaiKeyInput] = useState(openaiApiKey);
  const [showApiKey, setShowApiKey] = useState(false);
  const [isTestingAi, setIsTestingAi] = useState(false);
  
  // Local form states
  const [profileForm, setProfileForm] = useState(shopProfile);
  const [printForm, setPrintForm] = useState(printSettings);
  const [billingForm, setBillingForm] = useState(billingSettings);
  const [supaForm, setSupaForm] = useState(supabaseConfig);
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [isDirty, setIsDirty] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const saveTimeoutRef = React.useRef<NodeJS.Timeout | null>(null);
  const [bridgeStatus, setBridgeStatus] = useState<{
    checking: boolean;
    checked: boolean;
    online: boolean;
    printers: string[];
  }>({ checking: false, checked: false, online: false, printers: [] });

  const handleCheckLocalBridge = async () => {
    setBridgeStatus((prev) => ({ ...prev, checking: true }));
    const res = await checkLocalBridgeHealth(printForm.localBridgeUrl || DEFAULT_LOCAL_BRIDGE_URL);
    setBridgeStatus({
      checking: false,
      checked: true,
      online: res.online,
      printers: res.printers
    });
    if (res.online) {
      onToast('success', 'Print Bridge Online', `Found ${res.printers.length} printer(s) ready for silent printing.`);
    } else {
      onToast('info', 'Print Bridge Offline', 'Run "node scripts/print-bridge.mjs" on this PC or use Chrome --kiosk-printing.');
    }
  };

  useEffect(() => {
    setBillingForm(billingSettings);
  }, [billingSettings]);

  const handleToggleBillingSetting = async (key: keyof BillingSettings, value: any) => {
    const updated = { ...billingForm, [key]: value };
    setBillingForm(updated);
    await saveBillingSettings(updated);
    onToast('success', 'Setting Saved', 'Invoice & billing mode configuration updated.');
  };

  const handleTestGeminiKey = async () => {
    const key = apiKeyInput.trim();
    if (!key) {
      onToast('error', 'API Key Missing', 'Please paste your Google Gemini API key first.');
      return;
    }
    setIsTestingAi(true);
    try {
      // 1. First validate API key against Google's models endpoint
      const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${key}`;
      const listRes = await fetch(listUrl);
      if (listRes.ok) {
        onToast('success', 'Gemini AI Connected!', 'Successfully validated your Google Gemini API key with Google AI Studio.');
        setIsTestingAi(false);
        return;
      }

      // 2. If list fails, try generation with active candidate models
      const candidates = ['gemini-2.5-flash', 'gemini-1.5-flash', 'gemini-2.5-flash-lite'];
      let succeeded = false;
      let lastErr = '';

      for (const model of candidates) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: 'Ping' }] }],
              generationConfig: { maxOutputTokens: 5 }
            })
          });
          if (res.ok) {
            succeeded = true;
            onToast('success', 'Gemini AI Connected!', `Connected successfully using ${model}.`);
            break;
          } else {
            lastErr = await res.text();
          }
        } catch (e: any) {
          lastErr = e?.message || '';
        }
      }

      if (!succeeded) {
        onToast('error', 'Validation Failed', `Google API error: ${lastErr.slice(0, 120)}`);
      }
    } catch (err: any) {
      onToast('error', 'Connection Error', err?.message || 'Failed to reach Google Gemini API');
    } finally {
      setIsTestingAi(false);
    }
  };

  const handleSaveGeminiKey = async () => {
    const key = apiKeyInput.trim();
    const oaiKey = openaiKeyInput.trim();
    setGeminiApiKey(key);
    setOpenaiApiKey(oaiKey);
    const updated: BillingSettings = {
      ...billingForm,
      geminiApiKey: key,
      openaiApiKey: oaiKey,
      aiProvider,
    };
    setBillingForm(updated);
    try {
      await saveBillingSettings(updated);
      onToast('success', 'AI Configuration Saved', 'Saved directly to Supabase database and synced to all devices.');
    } catch (err: any) {
      onToast('error', 'Supabase Save Failed', err?.message || 'Could not save AI keys to Supabase.');
    }
  };

  const { hasNativePrompt, isInstalled, isStandalone, isIos, promptInstall } = usePwaInstall();
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [installModalTab, setInstallModalTab] = useState<'windows' | 'pwa'>('windows');

  // Electron Native Windows App state
  const isInsideElectron = typeof window !== 'undefined' && !!window.electronAPI?.isElectron;
  const [nativePrinters, setNativePrinters] = useState<Array<{ name: string; displayName: string; isDefault: boolean }>>([]);
  const [selectedNativePrinter, setSelectedNativePrinter] = useState<string>(
    () => (typeof window !== 'undefined' ? localStorage.getItem('webrajya_electron_printer') || '' : '')
  );
  const [isTestingNativePrint, setIsTestingNativePrint] = useState(false);

  // USB Thermal Hardware Pairing State
  const [usbStatus, setUsbStatus] = useState(getUsbPrinterStatus());
  const [isPairingUsb, setIsPairingUsb] = useState(false);
  const [isTestingUsb, setIsTestingUsb] = useState(false);

  // Wireless Bluetooth Hardware Pairing State (Mobile / Handheld)
  const [bluetoothConnected, setBluetoothConnected] = useState(isBluetoothPrinterConnected());
  const [bluetoothDeviceName, setBluetoothDeviceName] = useState(getConnectedBluetoothName());
  const [isPairingBluetooth, setIsPairingBluetooth] = useState(false);
  const [isTestingBluetooth, setIsTestingBluetooth] = useState(false);

  useEffect(() => {
    loadSettings();
    setUsbStatus(getUsbPrinterStatus());
    setBluetoothConnected(isBluetoothPrinterConnected());
    setBluetoothDeviceName(getConnectedBluetoothName());

    const handleBtStatus = (e: any) => {
      setBluetoothConnected(!!e.detail?.connected);
      setBluetoothDeviceName(e.detail?.deviceName || null);
    };
    window.addEventListener('webrajya_bluetooth_status', handleBtStatus);

    if (isInsideElectron && window.electronAPI) {
      window.electronAPI.getPrinters().then((printers) => {
        setNativePrinters(printers);
      }).catch(err => console.warn('Could not fetch native printers:', err));
    }

    return () => {
      window.removeEventListener('webrajya_bluetooth_status', handleBtStatus);
    };
  }, [isInsideElectron]);

  const handleSelectNativePrinter = (printerName: string) => {
    setSelectedNativePrinter(printerName);
    if (typeof window !== 'undefined') {
      localStorage.setItem('webrajya_electron_printer', printerName);
    }
    onToast('success', 'Windows Printer Set', printerName ? `Assigned to: ${printerName}` : 'Using Windows Default Printer');
  };

  const handleTestNativePrint = async () => {
    if (!window.electronAPI) return;
    setIsTestingNativePrint(true);
    try {
      const testHtml = `
        <!DOCTYPE html>
        <html>
        <head>
          <style>
            body { font-family: monospace; font-size: 11px; margin: 0; padding: 12px; }
            .c { text-align: center; }
            .b { font-weight: bold; }
            .line { border-bottom: 1px dashed #000; margin: 8px 0; }
          </style>
        </head>
        <body>
          <div class="c b">*** PRO MART POS BY WEBRAJYA ***</div>
          <div class="c">${shopProfile.shopName || 'Retail Store'}</div>
          <div class="line"></div>
          <div>TEST PRINT: Native Windows Silent Spooler</div>
          <div>TARGET PRINTER: ${selectedNativePrinter || 'System Default'}</div>
          <div>STATUS: 100% Zero-Click Silent Mode</div>
          <div>TIME: ${new Date().toLocaleTimeString()}</div>
          <div class="line"></div>
          <div class="c b">*** PRINTER READY FOR BILLING ***</div>
        </body>
        </html>
      `;
      const res = await window.electronAPI.printSilent({
        html: testHtml,
        is80mm: true,
        deviceName: selectedNativePrinter || undefined,
        printerName: selectedNativePrinter || undefined
      });
      if (res.success) {
        onToast('success', 'Silent Test Printed!', `Sent to ${selectedNativePrinter || 'Default Printer'}`);
      } else {
        onToast('error', 'Silent Print Failed', res.error || 'Unknown error');
      }
    } catch (e: any) {
      onToast('error', 'Print Error', e.message);
    } finally {
      setIsTestingNativePrint(false);
    }
  };

  const handlePairUsb = async () => {
    setIsPairingUsb(true);
    const res = await pairUsbPrinter();
    setIsPairingUsb(false);
    setUsbStatus(getUsbPrinterStatus());
    if (res.success) {
      onToast('success', 'USB Printer Paired!', `Connected to ${res.deviceName || 'Thermal Printer'}`);
    } else {
      onToast('error', 'Pairing Failed', res.error);
    }
  };

  const handleTestUsbPrint = async () => {
    setIsTestingUsb(true);
    const res = await testUsbPrinter(shopProfile.shopName);
    setIsTestingUsb(false);
    if (res.success) {
      onToast('success', 'Test Receipt Printed!', 'Hardware communication verified.');
    } else {
      onToast('error', 'Print Failed', res.error);
    }
  };

  const handleTestCut = async () => {
    const res = await testUsbCut();
    if (res.success) {
      onToast('success', 'Auto-Cut Triggered', 'Cutter command sent to printer.');
    } else {
      onToast('error', 'Cut Failed', res.error);
    }
  };

  const handleTestCashDrawer = async () => {
    const res = await testUsbCashDrawer();
    if (res.success) {
      onToast('success', 'Cash Drawer Pulse Sent', 'Pulse command sent to drawer pin.');
    } else {
      onToast('error', 'Drawer Pulse Failed', res.error);
    }
  };

  const handlePairBluetooth = async () => {
    if (!isBluetoothSupported()) {
      onToast('error', 'Bluetooth Unavailable', 'Web Bluetooth requires Chrome on Android or a supported browser over HTTPS.');
      return;
    }
    setIsPairingBluetooth(true);
    const res = await connectBluetoothPrinter();
    setIsPairingBluetooth(false);
    setBluetoothConnected(isBluetoothPrinterConnected());
    setBluetoothDeviceName(getConnectedBluetoothName());
    if (res.success) {
      onToast('success', 'Bluetooth Printer Paired!', `Connected to ${res.deviceName || 'Wireless Printer'}`);
    } else {
      onToast('error', 'Bluetooth Pairing Failed', res.error);
    }
  };

  const handleDisconnectBluetooth = async () => {
    await disconnectBluetoothPrinter();
    setBluetoothConnected(false);
    setBluetoothDeviceName(null);
    onToast('info', 'Bluetooth Disconnected', 'Printer connection released.');
  };

  const handleTestBluetoothPrint = async () => {
    setIsTestingBluetooth(true);
    const res = await printTestBluetooth(shopProfile.shopName || 'WEBRAJYA POS');
    setIsTestingBluetooth(false);
    if (res.success) {
      onToast('success', 'Bluetooth Test Printed!', 'Wirelessly transmitted ESC/POS receipt.');
    } else {
      onToast('error', 'Bluetooth Print Failed', res.error);
    }
  };

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isDirty) {
      setProfileForm(shopProfile);
    }
    setPrintForm(printSettings);
    setSupaForm(supabaseConfig);
  }, [shopProfile, printSettings, supabaseConfig, isDirty]);

  const handleProfileChange = (field: keyof typeof profileForm, value: string) => {
    const next = { ...profileForm, [field]: value };
    setProfileForm(next);
    setIsDirty(true);
    setSaveStatus('saving');
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);

    saveTimeoutRef.current = setTimeout(async () => {
      await saveShopProfile(next);
      setIsDirty(false);
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 2500);
    }, 350);
  };

  const handleProfileBlur = async () => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    setSaveStatus('saving');
    await saveShopProfile(profileForm);
    setIsDirty(false);
    setSaveStatus('saved');
    setTimeout(() => setSaveStatus('idle'), 2500);
  };

  const handleSaveShopProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    const result = ShopProfileSchema.safeParse(profileForm);
    if (!result.success) {
      const errors: Record<string, string> = {};
      result.error.issues.forEach((err) => {
        if (err.path[0]) errors[err.path[0].toString()] = err.message;
      });
      setProfileErrors(errors);
      const firstError = result.error.issues[0]?.message || 'Please check required fields';
      onToast('error', 'Validation Notice', firstError);
      return;
    }
    setProfileErrors({});
    setSaveStatus('saving');
    await saveShopProfile(profileForm);
    setIsDirty(false);
    setSaveStatus('saved');
    onToast('success', 'Shop Profile Saved', 'Updated invoice header and shop details');
    setTimeout(() => setSaveStatus('idle'), 2500);
  };

  const handleSavePrintSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await savePrintSettings(printForm);
    const sizeName = printForm.paperSize === '80mm' || printForm.paperSize === 'Thermal'
      ? '80mm Receipt Roll'
      : printForm.paperSize === 'A4'
      ? 'A4 Full Page'
      : 'A5 Standard';
    const engineName = printForm.printEngine === 'usb' ? 'Direct USB' : printForm.printEngine === 'bluetooth' ? 'Wireless Bluetooth' : printForm.printEngine === 'browser' ? 'Browser Kiosk' : 'Auto Dual-Mode';
    onToast('success', 'Print Settings Saved', `Paper: ${sizeName} | Mode: ${engineName}`);
  };

  const handleSelectPaperSize = async (size: PaperSize) => {
    const updated = { ...printForm, paperSize: size };
    setPrintForm(updated);
    await savePrintSettings(updated);
    const sizeName = size === '80mm' ? '80mm Receipt Roll' : size === 'A4' ? 'A4 Full Sheet' : 'A5 Half-Sheet';
    onToast('success', 'Paper Format Updated', `Default set to: ${sizeName}`);
  };

  const handleSelectPrintEngine = async (engine: PrintEngine) => {
    const updated = { ...printForm, printEngine: engine };
    setPrintForm(updated);
    await savePrintSettings(updated);
    const engineName = engine === 'usb' ? 'Direct USB Cable' : engine === 'bluetooth' ? 'Wireless Bluetooth' : engine === 'browser' ? 'Browser Kiosk' : 'Auto Dual-Mode';
    onToast('success', 'Print Engine Updated', `Mode set to: ${engineName}`);
  };

  const handleSaveSupabaseConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSupabaseConfig(supaForm);
    onToast('success', 'Supabase Config Saved', 'Supabase endpoint updated');
  };

  const handleTestConnection = async () => {
    const res = await testConnection(supaForm.url, supaForm.anonKey);
    if (res.success) {
      onToast('success', 'Connection Successful', res.message);
    } else {
      onToast('error', 'Connection Failed', res.message);
    }
  };

  const handleSyncToCloud = async () => {
    onToast('info', 'Sync Started', 'Pushing local products and invoices to Supabase...');
    const prodRes = await syncProducts(true);
    const invRes = await syncInvoices(true);
    
    if (prodRes.success && invRes.success) {
      onToast('success', 'Sync Complete!', `${prodRes.message} | ${invRes.message}`);
    } else {
      onToast('error', 'Sync Partial Error', `${prodRes.message || ''} ${invRes.message || ''}`);
    }
  };

  const handleDownloadBackup = async () => {
    const jsonStr = await exportBackupJSON();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `WebRajya_Backup_${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    const nowIso = new Date().toISOString();
    if (typeof window !== 'undefined') {
      localStorage.setItem('webrajya_last_backup_date', nowIso);
      setLastBackupTime(nowIso);
    }
    onToast('success', 'Backup Exported', 'Downloaded full JSON database backup file.');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const content = event.target?.result as string;
      const res = await importBackupJSON(content);
      if (res.success) {
        onToast('success', 'Database Restored!', res.message);
      } else {
        onToast('error', 'Import Failed', res.message);
      }
    };
    reader.readAsText(file);
  };

  const handleClearDemoData = async () => {
    if (confirm('Are you sure you want to delete all demo data and reset local cache? This will clear all local demo products, invoices, and customers, and resync cleanly with Supabase.')) {
      await clearAllDemoData();
      await loadProducts(true);
      await loadInvoices();
      await useCustomerStore.getState().loadCustomers(true);
      onToast('success', 'Demo Data Cleared & Cloud Resynced', 'Clean state synchronized with Supabase.');
    }
  };

  const handleHardwareScanKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!scanStartTimeRef.current) {
      scanStartTimeRef.current = Date.now();
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const code = hardwareScanInput.trim().replace(/[\s\r\n\t>]+/g, '');
      if (!code) return;
      const speed = scanStartTimeRef.current ? Math.max(1, Date.now() - scanStartTimeRef.current) : 10;
      scanStartTimeRef.current = null;

      // Find matching product in catalog
      const clean = code.toLowerCase();
      const match = products.find(p => {
        const b = (p.barcode || '').trim().toLowerCase();
        const s = (p.sku || '').trim().toLowerCase();
        const alt = (p.alternateBarcodes || []).map(x => x.trim().toLowerCase());
        return b === clean || s === clean || alt.includes(clean);
      });

      if (match) {
        playBeep();
        onToast('success', 'Hardware Scanner Test: Product Matched!', `Found "${match.name}" (${match.sku})`);
      } else {
        playBeep();
        onToast('info', 'Hardware Scanner Test: Code Captured', `Scanned ${code} (${code.length} digits) - No product matched yet.`);
      }

      setLastHardwareScan({
        code,
        length: code.length,
        speedMs: speed,
        matchedProduct: match,
        timestamp: new Date().toLocaleTimeString()
      });
      setHardwareScanInput('');
    }
  };

  // Toggle to true when POS Shortcuts & Hotkeys tab is needed in the future
  const SHOW_POS_SHORTCUTS_TAB = false;

  const settingCategories = [
    {
      id: 'general' as const,
      title: 'General Settings',
      subtitle: 'All ON/OFF toggles: Zero Stock Billing, Update SP from Cart, Fast Add & POS rules in list view',
      icon: <Settings className="w-4 h-4 text-[#475569]" />,
      iconBg: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
      meta: 'All Toggles'
    },
    {
      id: 'appearance' as const,
      title: 'Appearance',
      subtitle: 'Choose Classic or Compact desktop billing layout per device (saved in browser)',
      icon: <Monitor className="w-4 h-4 text-[#2161E8]" />,
      iconBg: 'bg-[#EFF6FF] text-[#2161E8] border-[#DBEAFE]',
      meta: billingTheme === 'compact' ? 'Compact' : 'Classic'
    },
    {
      id: 'staff' as const,
      title: 'Staff & Roles (Admin Panel)',
      subtitle: 'Add & edit Manager, Salesperson, Cashier roles and control per-user permissions',
      icon: <ShieldCheck className="w-4 h-4 text-[#475569]" />,
      iconBg: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
      meta: 'RBAC Admin'
    },
    {
      id: 'shop' as const,
      title: 'Shop Profile & Header',
      subtitle: 'Store name, address, GSTIN, phone, bank details & invoice tagline',
      icon: <Store className="w-4 h-4 text-[#475569]" />,
      iconBg: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
      meta: shopProfile.shopName || 'Configured'
    },
    {
      id: 'billing' as const,
      title: 'Invoice & Tax Modes',
      subtitle: 'Counter document modes (GST/Simple), statutory modes & WhatsApp receipt format',
      icon: <Receipt className="w-4 h-4 text-[#475569]" />,
      iconBg: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
      meta: billingForm.defaultInvoiceType === 'gst' ? 'GST Mode' : 'Simple Mode'
    },
    {
      id: 'print' as const,
      title: 'Print & Paper Settings',
      subtitle: 'Paper size (A5 / 80mm / 58mm), Windows silent printing, auto-cut & cash drawer',
      icon: <Printer className="w-4 h-4 text-[#475569]" />,
      iconBg: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
      meta: printSettings?.paperSize || 'A5'
    },
    {
      id: 'hardware' as const,
      title: 'Machines & Hardware Integration',
      subtitle: 'USB/Bluetooth Barcode Scanners, Thermal Receipt Printers & Barcode Label Printers',
      icon: <ScanBarcode className="w-4 h-4 text-[#475569]" />,
      iconBg: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
      meta: 'Scanner & Printer'
    },
    {
      id: 'backup' as const,
      title: 'Data Backup & Restore',
      subtitle: 'Export JSON v2.0 database backup, restore records & Supabase cloud sync',
      icon: <Download className="w-4 h-4 text-[#475569]" />,
      iconBg: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
      meta: 'Backup v2.0'
    },
    {
      id: 'sound' as const,
      title: 'Sound & Audio Effects',
      subtitle: 'Barcode scanner beep, cash register chime & sound feedback toggles',
      icon: soundOn ? <Volume2 className="w-4 h-4 text-[#475569]" /> : <VolumeX className="w-4 h-4 text-[#94A3B8]" />,
      iconBg: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
      meta: soundOn ? 'Sound ON' : 'Muted'
    },
    {
      id: 'ai' as const,
      title: 'AI & Gemini Configuration',
      subtitle: 'Google Gemini 2.0 Flash API key for WebRajya AI Chatbot & Bill Scanner',
      icon: <Sparkles className="w-5 h-5 text-[#8B5CF6]" />,
      iconBg: 'bg-purple-50 text-[#8B5CF6] border-purple-200',
      meta: geminiApiKey ? 'Configured' : 'Key Needed'
    },
    {
      id: 'shortcuts' as const,
      title: 'POS Shortcuts & Hotkeys',
      subtitle: 'Complete cashier keyboard shortcuts (F2 to F11), barcode gun flow & instant billing',
      icon: <Keyboard className="w-5 h-5 text-[#2563EB]" />,
      iconBg: 'bg-blue-50 text-[#2563EB] border-blue-200',
      meta: 'F2 – F11'
    }
  ].filter((cat) => SHOW_POS_SHORTCUTS_TAB || cat.id !== 'shortcuts');

  const isFullWidthTab = activeTab === 'print' || activeTab === 'billing' || activeTab === 'shop' || activeTab === 'hardware' || activeTab === 'appearance' || activeTab === 'staff';

  return (
    <div className={`${isFullWidthTab ? 'max-w-4xl md:max-w-none' : 'max-w-4xl md:max-w-6xl lg:max-w-7xl'} mx-auto space-y-4 font-sans text-[#172B4D] md:text-[#171B1F] pb-24 md:pb-6`}>
      {/* CASE 1: Main Settings Hub Menu (activeTab === null) */}
      {activeTab === null && (
        <div className="space-y-4 animate-in fade-in duration-150">
          {/* Desktop Header Card */}
          <div className="hidden md:block bg-white border border-[#CDD2D6] rounded-none p-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl md:rounded-[6px] bg-[#EFF6FF] md:bg-[#ECF0FF] border border-[#BFDBFE] md:border-[#CDD2D6] flex items-center justify-center text-[#2161E8] md:text-[#1F4E8C] shrink-0">
                  <Store className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg md:text-[22px] md:leading-[28px] md:tracking-[-0.25px] font-bold md:font-semibold text-[#10213F] md:text-[#171B1F] tracking-tight">
                    Settings &amp; Configuration
                  </h2>
                  <p className="text-xs md:text-sm text-[#64748B] md:text-[#4C555E] mt-0.5 leading-relaxed">
                    Select a category below to configure store details, billing rules, hardware, and data.
                  </p>
                </div>
              </div>

              {/* Desktop Quick Status Bar (hidden on mobile) */}
              <div className="hidden md:flex flex-wrap items-center gap-2 shrink-0">
                <span className="inline-flex items-center gap-2 px-3 py-1 bg-[#E7F6EC] border border-[#15803D] rounded-[6px] text-sm font-medium text-[#171B1F]">
                  <span className="w-2 h-2 bg-[#15803D] rounded-none" aria-hidden="true"></span>
                  <span>Billing: {billingForm.defaultInvoiceType === 'gst' ? 'GST Mode' : 'Simple'}</span>
                </span>
                <span className="px-3 py-1 bg-[#EDEFF0] border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#171B1F]">
                  Printer: {printSettings?.paperSize || 'A5'}
                </span>
                <span className="px-3 py-1 bg-[#EDEFF0] border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#171B1F]">
                  Audio: {soundOn ? 'On' : 'Muted'}
                </span>
                <span className="px-3 py-1 bg-[#ECF0FF] border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#1F4E8C] tabular-nums">
                  License: POS-2026-001
                </span>
              </div>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* MOBILE iOS 27 VIEW (< 768px)                                              */}
          {/* ========================================================================= */}
          <div className="md:hidden space-y-4">
            <IosLargeTitleBar title="Settings" />

            <IosInsetGroup header="Store & Billing">
              {settingCategories
                .filter((c) => ['shop', 'billing', 'general', 'appearance', 'staff'].includes(c.id))
                .map((cat) => (
                  <IosListRow
                    key={cat.id}
                    title={cat.title}
                    subtitle={cat.subtitle}
                    leading={<span className="text-[#0066CC]">{cat.icon}</span>}
                    trailing={
                      cat.meta ? (
                        <span className="text-[13px] text-[rgba(60,60,67,0.68)] tabular-nums">
                          {cat.meta}
                        </span>
                      ) : undefined
                    }
                    showChevron
                    onClick={() => setActiveTab(cat.id)}
                  />
                ))}
            </IosInsetGroup>

            <IosInsetGroup header="Hardware & Print">
              {settingCategories
                .filter((c) => ['print', 'hardware', 'sound'].includes(c.id))
                .map((cat) => (
                  <IosListRow
                    key={cat.id}
                    title={cat.title}
                    subtitle={cat.subtitle}
                    leading={<span className="text-[#0066CC]">{cat.icon}</span>}
                    trailing={
                      cat.meta ? (
                        <span className="text-[13px] text-[rgba(60,60,67,0.68)] tabular-nums">
                          {cat.meta}
                        </span>
                      ) : undefined
                    }
                    showChevron
                    onClick={() => setActiveTab(cat.id)}
                  />
                ))}
            </IosInsetGroup>

            <IosInsetGroup header="Data & AI" footer="License: POS-2026-001">
              {settingCategories
                .filter((c) => ['backup', 'ai', 'shortcuts'].includes(c.id))
                .map((cat) => (
                  <IosListRow
                    key={cat.id}
                    title={cat.title}
                    subtitle={cat.subtitle}
                    leading={<span className="text-[#0066CC]">{cat.icon}</span>}
                    trailing={
                      cat.meta ? (
                        <span className="text-[13px] text-[rgba(60,60,67,0.68)] tabular-nums">
                          {cat.meta}
                        </span>
                      ) : undefined
                    }
                    showChevron
                    onClick={() => setActiveTab(cat.id)}
                  />
                ))}
            </IosInsetGroup>
          </div>

          {/* ========================================================================= */}
          {/* DESKTOP COMPACT INLINE TILES (Small, clean, single-screen view)           */}
          {/* ========================================================================= */}
          <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-3 items-stretch">
            {settingCategories.map((cat) => (
              <div
                key={cat.id}
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.vibrate) {
                    try { navigator.vibrate(15); } catch (_) {}
                  }
                  setActiveTab(cat.id);
                }}
                className="p-4 bg-white hover:bg-[#EDEFF0] border border-[#CDD2D6] rounded-none cursor-pointer transition-colors flex items-center justify-between gap-3 h-full"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-[#1F4E8C] shrink-0 flex items-center justify-center">
                    {cat.icon}
                  </span>
                  <div className="flex flex-col min-w-0">
                    <h3 className="text-[15px] leading-[20px] font-medium text-[#171B1F] truncate">
                      {cat.title}
                    </h3>
                    <p className="text-sm text-[#4C555E] truncate mt-0.5">
                      {cat.subtitle}
                    </p>
                  </div>
                </div>

                {cat.meta && (
                  <span
                    className={`px-2 py-1 rounded-[6px] border text-sm font-medium shrink-0 tabular-nums ${
                      cat.id === 'sound' && soundOn
                        ? 'bg-[#E7F6EC] border-[#15803D] text-[#171B1F]'
                        : cat.id === 'ai'
                        ? 'bg-[#ECF0FF] border-[#CDD2D6] text-[#1F4E8C]'
                        : 'bg-[#EDEFF0] border-[#CDD2D6] text-[#4C555E]'
                    }`}
                  >
                    {cat.meta}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CASE 2: Active Sub-Setting Detail (activeTab !== null) */}
      {activeTab !== null && (
        <div className="space-y-4 animate-in fade-in duration-150">
          {/* Top Sticky Navigation Bar with Back Button */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#D8E1EC] md:border-[#CDD2D6] rounded-2xl md:rounded-none px-4 py-2.5 shadow-xs md:shadow-none sticky top-0 z-20">
            <div className="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.vibrate) {
                    try { navigator.vibrate(15); } catch (_) {}
                  }
                  setActiveTab(null);
                }}
                className="flex items-center gap-1.5 min-h-[40px] px-3 bg-[#EFF6FF] md:bg-[#ECF0FF] hover:bg-[#DBEAFE] text-[#2563EB] md:text-[#1F4E8C] rounded-xl md:rounded-[6px] text-xs md:text-sm font-black md:font-medium transition-all cursor-pointer shadow-2xs md:shadow-none active:scale-95 whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Settings</span>
              </button>

              {/* Desktop-only Quick Category Switcher (hidden on mobile) */}
              <div className="hidden md:flex items-center gap-1 flex-wrap">
                {settingCategories.map((cat) => {
                  const isActive = activeTab === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveTab(cat.id)}
                      className={`min-h-[40px] px-3 rounded-[6px] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#1F4E8C] text-white'
                          : 'text-[#4C555E] hover:text-[#171B1F] hover:bg-[#EDEFF0]'
                      }`}
                    >
                      {cat.id === 'print' ? 'Print & Paper' : cat.id === 'backup' ? 'Backup & Restore' : cat.title.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeTab === 'print' ? (
                <button
                  type="submit"
                  form="print-settings-form"
                  className="hidden md:inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-[6px] bg-[#1F4E8C] hover:bg-[#163B6B] text-white text-[15px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Print Settings</span>
                </button>
              ) : activeTab === 'shop' ? (
                <button
                  type="submit"
                  form="shop-profile-form"
                  className="hidden md:inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-[6px] bg-[#1F4E8C] hover:bg-[#163B6B] text-white text-[15px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Shop Profile</span>
                </button>
              ) : activeTab === 'billing' ? (
                <span className="hidden md:inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-[6px] bg-[#E7F6EC] border border-[#15803D] text-[#171B1F] text-sm font-medium whitespace-nowrap">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                  <span>Auto-saved</span>
                </span>
              ) : activeTab === 'hardware' ? (
                <span className="hidden md:inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-[6px] bg-[#E7F6EC] border border-[#15803D] text-[#171B1F] text-sm font-medium whitespace-nowrap">
                  USB &amp; HID Ready
                </span>
              ) : activeTab === 'appearance' ? (
                <span className="hidden md:inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-[6px] bg-[#1F4E8C] text-white text-sm font-semibold whitespace-nowrap">
                  {billingTheme === 'classic' ? 'Classic Active' : 'Compact Active'}
                </span>
              ) : activeTab === 'staff' ? (
                <span className="hidden md:inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-[6px] bg-[#ECF0FF] border border-[#CDD2D6] text-[#1F4E8C] text-sm font-medium whitespace-nowrap">
                  RBAC Admin
                </span>
              ) : (
                <span className="text-xs md:text-sm font-semibold text-[#10213F] md:text-[#171B1F] flex items-center gap-1.5">
                  {activeTab === 'general' && <><Settings className="w-4 h-4 text-[#1F4E8C]" /> General Settings</>}
                  {activeTab === 'backup' && <><Download className="w-4 h-4 text-[#1F4E8C]" /> Backup &amp; Restore</>}
                  {activeTab === 'sound' && <><Volume2 className="w-4 h-4 text-[#1F4E8C]" /> Sound &amp; Audio</>}
                  {activeTab === 'ai' && <><Sparkles className="w-4 h-4 text-[#1F4E8C]" /> AI &amp; Gemini Configuration</>}
                  {activeTab === 'shortcuts' && <><Keyboard className="w-4 h-4 text-[#1F4E8C]" /> POS Shortcuts &amp; Hotkeys</>}
                </span>
              )}
            </div>
          </div>

          {/* Form Container */}
          <div className={`${isFullWidthTab ? 'bg-white md:bg-transparent border border-[#E2E8F0] md:border-0 rounded-2xl md:rounded-none p-4 sm:p-6 md:p-0' : 'bg-white border border-[#E2E8F0] md:border-[#CDD2D6] rounded-2xl md:rounded-none p-4 sm:p-6'} text-xs md:text-sm shadow-2xs md:shadow-none`}>
        {/* 0. GENERAL SETTINGS (ALL TOGGLES IN LIST FORM) */}
        {activeTab === 'general' && (
          <div className="max-w-4xl space-y-4">
            <div className="border-b border-[#E2E8F0] pb-2.5">
              <h3 className="text-sm font-semibold text-[#10213F] tracking-tight">
                General Settings — All Controls & Toggles
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                All billing rules, stock restrictions, SP sync, and POS toggles in one list. Changes sync automatically to Supabase.
              </p>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0] overflow-hidden">
              {/* PIN Lock Protection Row */}
              <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-4 bg-[#F8FAFC]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#2161E8] shrink-0" />
                    <span className="text-sm font-semibold text-[#10213F]">
                      PIN Lock (Products, Stock & Settings)
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                      billingForm.pinLockEnabled && billingForm.adminPinHash
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}>
                      {billingForm.pinLockEnabled && billingForm.adminPinHash ? 'ON (Locked)' : 'OFF'}
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Require your admin PIN every time someone opens Products, Stock, or Settings.
                  </p>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentPinInput('');
                      setNewPinInput('');
                      setConfirmPinInput('');
                      setPinFormError('');
                      setIsSetPinModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-extrabold bg-white border border-[#CBD5E1] text-[#172B4D] hover:bg-slate-50 cursor-pointer"
                  >
                    {billingForm.adminPinHash ? 'Change PIN' : 'Set PIN'}
                  </button>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={Boolean(billingForm.pinLockEnabled && billingForm.adminPinHash)}
                      onChange={(e) => {
                        const nextChecked = e.target.checked;
                        if (nextChecked) {
                          if (!billingForm.adminPinHash) {
                            setCurrentPinInput('');
                            setNewPinInput('');
                            setConfirmPinInput('');
                            setPinFormError('');
                            setIsSetPinModalOpen(true);
                            return;
                          }
                          handleToggleBillingSetting('pinLockEnabled', true);
                        } else {
                          if (billingForm.adminPinHash) {
                            setPendingPinDisable(true);
                          } else {
                            handleToggleBillingSetting('pinLockEnabled', false);
                          }
                        }
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#2563EB]"></div>
                  </label>
                </div>
              </div>

              {/* Admin Login Password Row */}
              <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-4 bg-[#FAF5FF]/60">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#7C3AED] shrink-0" />
                    <span className="text-sm font-extrabold text-[#172B4D]">
                      Admin Login Password
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase bg-purple-50 text-purple-700 border border-purple-200">
                      {billingForm.adminPasswordHash ? 'Custom Set' : 'Default'}
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Change the password used by Admin to sign in to PRO MART POS by WebRajya. Syncs across all devices.
                  </p>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentAdminPwd('');
                      setNewAdminPwd('');
                      setConfirmAdminPwd('');
                      setAdminPwdError('');
                      setIsAdminPwdModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-extrabold bg-white border border-[#CBD5E1] text-[#172B4D] hover:bg-slate-50 cursor-pointer"
                  >
                    Change Admin Password
                  </button>
                </div>
              </div>

              {[
                {
                  key: 'requireCustomerDetails' as const,
                  title: 'Mandatory Customer Details Before Saving Bill',
                  desc: 'Require Customer Name and 10-digit Mobile Number before saving or printing any bill.',
                  checked: billingForm.requireCustomerDetails !== false,
                  onLabel: 'ON',
                  offLabel: 'OFF'
                },
                {
                  key: 'restrictZeroStockBilling' as const,
                  title: 'Restrict Zero Stock Billing',
                  desc: 'Block adding or billing products with 0 or insufficient stock in POS.',
                  checked: billingForm.restrictZeroStockBilling === true,
                  onLabel: 'ON',
                  offLabel: 'OFF'
                },
                {
                  key: 'updateSpFromSalesCart' as const,
                  title: 'Update Selling Price (SP) from Sales Cart',
                  desc: 'Automatically update master product SP in database when rate is edited in sales cart.',
                  checked: billingForm.updateSpFromSalesCart === true,
                  onLabel: 'ON',
                  offLabel: 'OFF'
                },
                {
                  key: 'quickSearchAdd' as const,
                  title: 'Fast Add Mode (Qty, Free, Rate & Remark Optional)',
                  desc: 'Instantly add scanned/selected items to bill with Qty 1 and refocus search.',
                  checked: billingForm.quickSearchAdd !== false,
                  onLabel: 'ON',
                  offLabel: 'OFF'
                },
                {
                  key: 'showQuickSettleButton' as const,
                  title: 'Show Quick Settle [F8] Button',
                  desc: 'Show the Quick Settle [F8] modal button in the billing summary panel.',
                  checked: billingForm.showQuickSettleButton === true,
                  onLabel: 'ON',
                  offLabel: 'OFF'
                },
                {
                  key: 'enableMultipleBillingCarts' as const,
                  title: 'Multiple Billing Carts (Tabs)',
                  desc: 'Show Billing Cart 1 / 2 / 3 tabs at the top of Invoicing to handle multiple customers at once.',
                  checked: billingForm.enableMultipleBillingCarts !== false,
                  onLabel: 'ON',
                  offLabel: 'OFF'
                },
                {
                  key: 'showAdvancedModes' as const,
                  title: 'Show Specialized Document Modes',
                  desc: 'Display Bill of Supply, Delivery Challan, and Estimate tabs on the counter toolbar.',
                  checked: Boolean(billingForm.showAdvancedModes),
                  onLabel: 'ON',
                  offLabel: 'OFF'
                },
                {
                  key: 'enableBos' as const,
                  title: 'Enable Bill of Supply (BOS)',
                  desc: 'Allow creating exempt / composition Bill of Supply invoices.',
                  checked: Boolean(billingForm.enableBos),
                  onLabel: 'ON',
                  offLabel: 'OFF'
                },
                {
                  key: 'enableChallan' as const,
                  title: 'Enable Delivery Challan',
                  desc: 'Allow creating non-taxable goods dispatch Delivery Challans.',
                  checked: Boolean(billingForm.enableChallan),
                  onLabel: 'ON',
                  offLabel: 'OFF'
                },
                {
                  key: 'enableEstimate' as const,
                  title: 'Enable Estimate / Quotation',
                  desc: 'Allow creating non-posting Estimates and Quotations.',
                  checked: Boolean(billingForm.enableEstimate),
                  onLabel: 'ON',
                  offLabel: 'OFF'
                },
                {
                  key: 'enableIgst' as const,
                  title: 'Enable Interstate IGST Checkbox',
                  desc: 'Show IGST toggle on the billing counter for out-of-state GST invoices.',
                  checked: billingForm.enableIgst !== false,
                  onLabel: 'ON',
                  offLabel: 'OFF'
                },
                {
                  key: 'scaleBarcodeEnabled' as const,
                  title: 'Weighing Scale EAN-13 Barcodes',
                  desc: 'Automatically decode weight/price-embedded EAN-13 barcodes (prefixes 20–29) on scan.',
                  checked: billingForm.scaleBarcodeEnabled !== false,
                  onLabel: 'ON',
                  offLabel: 'OFF'
                },
                {
                  key: 'paymentReminderBannerEnabled' as const,
                  title: 'Payment Pending Reminder Banner',
                  desc: 'Show a full-screen red payment pending alert after every saved bill.',
                  checked: billingForm.paymentReminderBannerEnabled === true,
                  onLabel: 'ON',
                  offLabel: 'OFF'
                }
              ].map((item) => (
                <div key={item.key} className="px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-[#172B4D]">{item.title}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                        item.checked
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}>
                        {item.checked ? item.onLabel : item.offLabel}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">{item.desc}</p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={(e) => handleToggleBillingSetting(item.key, e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#2563EB]"></div>
                  </label>
                </div>
              ))}

              {billingForm.paymentReminderBannerEnabled === true && (
                <div className="px-4 py-3.5 bg-[#FFFBEB] border-t border-[#FDE68A] space-y-1.5">
                  <label className="block text-xs font-bold text-[#92400E]">
                    Payment Reminder Banner Message
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={
                        billingForm.paymentReminderMessage ??
                        'Gentle Reminder: Your payment is pending. Please clear the remaining balance at your convenience.'
                      }
                      onChange={(e) =>
                        setBillingForm({ ...billingForm, paymentReminderMessage: e.target.value })
                      }
                      placeholder="Gentle Reminder: Your payment is pending..."
                      className="flex-1 h-9 px-3 bg-white border border-[#FCD34D] rounded-lg text-xs text-[#171B1F] focus:outline-none focus:border-[#D97706]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await saveBillingSettings(billingForm);
                        onToast('success', 'Reminder Saved', 'Payment reminder banner message updated.');
                      }}
                      className="h-9 px-3 bg-[#D97706] hover:bg-[#B45309] text-white rounded-lg text-xs font-bold cursor-pointer shrink-0"
                    >
                      Save Message
                    </button>
                  </div>
                </div>
              )}

              {/* Default Invoice Type Row */}
              <div className="px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors">
                <div>
                  <div className="text-sm font-extrabold text-[#172B4D]">Default Invoice Mode</div>
                  <p className="text-xs text-[#64748B] mt-0.5">Choose whether new bills start in GST Tax Invoice or Simple Cash Bill mode.</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleBillingSetting('defaultInvoiceType', 'gst')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                      billingForm.defaultInvoiceType === 'gst'
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-slate-100 text-[#475569] hover:bg-slate-200'
                    }`}
                  >
                    GST
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleBillingSetting('defaultInvoiceType', 'simple')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                      billingForm.defaultInvoiceType === 'simple'
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-slate-100 text-[#475569] hover:bg-slate-200'
                    }`}
                  >
                    Simple
                  </button>
                </div>
              </div>

              {isModifierHeld && (
                <div className="px-4 py-3.5 bg-[#FEF2F2] border-t border-[#FCA5A5] flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-extrabold text-[#991B1B] flex items-center gap-1.5">
                      <Lock className="w-4 h-4" />
                      <span>Deleted Sales Archive</span>
                    </div>
                    <p className="text-xs text-[#7F1D1D] mt-0.5">
                      View &amp; export all sales deleted from the Sales screen (preserved in Supabase).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingDeletedSalesPin(true)}
                    className="px-3.5 py-2 bg-[#991B1B] hover:bg-[#7F1D1D] text-white rounded-lg text-xs font-bold cursor-pointer shrink-0"
                  >
                    Open Report
                  </button>
                </div>
              )}

              {/* WhatsApp Format Row */}
              <div className="px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors">
                <div>
                  <div className="text-sm font-extrabold text-[#172B4D]">WhatsApp Receipt Format</div>
                  <p className="text-xs text-[#64748B] mt-0.5">Format sent when sharing bills on WhatsApp.</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {(['text', 'pdf', 'image'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => handleToggleBillingSetting('whatsappFormat', fmt)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold uppercase cursor-pointer transition-colors ${
                        billingForm.whatsappFormat === fmt
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-slate-100 text-[#475569] hover:bg-slate-200'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sound Effects Row */}
              <div className="px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-[#172B4D]">POS Sound & Beep Effects</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                      soundOn
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}>
                      {soundOn ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5">Audio feedback for barcode scans, item adds, and checkout chimes.</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={soundOn}
                    onChange={(e) => {
                      const nextState = e.target.checked;
                      setSoundEnabled(nextState);
                      setSoundOn(nextState);
                      void handleToggleBillingSetting('soundEnabled', nextState);
                      if (nextState) playBeep();
                      onToast('info', 'Sound Settings', nextState ? 'Audio feedback enabled' : 'Audio muted');
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#2563EB]"></div>
                </label>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'staff' && (
          <StaffRolesPanel onToast={onToast} />
        )}

        {activeTab === 'shop' && (
          <form id="shop-profile-form" onSubmit={handleSaveShopProfile} className="bg-white border border-[#CDD2D6] flex flex-col">
            <div className="px-4 py-3 border-b border-[#CDD2D6] flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[22px] leading-[28px] tracking-[-0.25px] font-semibold text-[#171B1F]">
                Shop Profile &amp; Invoice Header
              </h3>
              <div className="flex items-center gap-2 shrink-0">
                {saveStatus === 'saving' && (
                  <span className="px-3 py-1 bg-[#ECF0FF] border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#1F4E8C]">
                    Saving...
                  </span>
                )}
                {saveStatus === 'saved' && (
                  <span className="px-3 py-1 bg-[#E7F6EC] border border-[#15803D] rounded-[6px] text-sm font-medium text-[#171B1F]">
                    Auto-saved
                  </span>
                )}
                <span className="px-3 py-1 bg-[#ECF0FF] border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#1F4E8C] tabular-nums">
                  Prefix: {profileForm.invoicePrefix || 'SM-'}
                </span>
                {profileForm.upiId && (
                  <span className="px-3 py-1 bg-[#E7F6EC] border border-[#15803D] rounded-[6px] text-sm font-medium text-[#171B1F]">
                    UPI Configured
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x md:divide-[#CDD2D6]">
              {/* Left Column: Store Identity & Address */}
              <div className="p-4 flex flex-col gap-3">
                <span className="text-lg font-semibold text-[#171B1F] pb-2 border-b border-[#CDD2D6]">
                  Store Identity &amp; Address
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-medium text-[#171B1F]">Shop Name *</span>
                    <input
                      type="text"
                      required
                      value={profileForm.shopName}
                      onChange={(e) => handleProfileChange('shopName', e.target.value)}
                      onBlur={handleProfileBlur}
                      placeholder="e.g. Saukhya Mart"
                      className={`min-h-[44px] px-3 bg-white rounded-[6px] text-sm text-[#171B1F] border focus:outline-none ${
                        !profileForm.shopName.trim() ? 'border-[#C62828]' : 'border-[#CDD2D6] focus:border-[#1F4E8C]'
                      }`}
                    />
                    {profileErrors.shopName && <p className="text-[#C62828] text-xs mt-0.5">{profileErrors.shopName}</p>}
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-medium text-[#171B1F]">Tagline / Subheading</span>
                    <input
                      type="text"
                      value={profileForm.tagline}
                      onChange={(e) => handleProfileChange('tagline', e.target.value)}
                      onBlur={handleProfileBlur}
                      placeholder="e.g. Your Convenience, Our Promise"
                      className="min-h-[44px] px-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] focus:outline-none focus:border-[#1F4E8C]"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-sm font-medium text-[#171B1F]">Address *</span>
                  <textarea
                    rows={2}
                    required
                    value={profileForm.address}
                    onChange={(e) => handleProfileChange('address', e.target.value)}
                    onBlur={handleProfileBlur}
                    placeholder="Shop No., Market / Street, City, State - PIN"
                    className={`p-3 bg-white rounded-[6px] text-sm text-[#171B1F] border focus:outline-none ${
                      !profileForm.address.trim() ? 'border-[#C62828]' : 'border-[#CDD2D6] focus:border-[#1F4E8C]'
                    }`}
                  />
                  {profileErrors.address && <p className="text-[#C62828] text-xs mt-0.5">{profileErrors.address}</p>}
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-medium text-[#171B1F]">Phone Number *</span>
                    <input
                      type="text"
                      required
                      value={profileForm.phone}
                      onChange={(e) => handleProfileChange('phone', e.target.value)}
                      onBlur={handleProfileBlur}
                      placeholder="e.g. 8879779742"
                      className={`min-h-[44px] px-3 bg-white rounded-[6px] text-sm text-[#171B1F] tabular-nums border focus:outline-none ${
                        !profileForm.phone.trim() ? 'border-[#C62828]' : 'border-[#CDD2D6] focus:border-[#1F4E8C]'
                      }`}
                    />
                    {profileErrors.phone && <p className="text-[#C62828] text-xs mt-0.5">{profileErrors.phone}</p>}
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-medium text-[#171B1F]">State / Union Territory</span>
                    <input
                      type="text"
                      value={profileForm.state || ''}
                      onChange={(e) => handleProfileChange('state', e.target.value)}
                      onBlur={handleProfileBlur}
                      placeholder="e.g. MAHARASHTRA"
                      className="min-h-[44px] px-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] focus:outline-none focus:border-[#1F4E8C]"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-medium text-[#171B1F]">Pincode</span>
                    <input
                      type="text"
                      value={profileForm.pincode || ''}
                      onChange={(e) => handleProfileChange('pincode', e.target.value)}
                      onBlur={handleProfileBlur}
                      placeholder="440016"
                      className="min-h-[44px] px-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] tabular-nums focus:outline-none focus:border-[#1F4E8C]"
                    />
                  </label>
                </div>

                {/* Live Receipt & A4 Header Preview */}
                <div className="mt-2 p-4 border border-[#CDD2D6] bg-[#EDEFF0] flex flex-col gap-1">
                  <span className="text-sm font-medium text-[#4C555E]">Receipt &amp; A4 Header Preview</span>
                  <span className="text-lg font-semibold text-[#171B1F]">{profileForm.shopName || 'Your Shop Name'}</span>
                  {profileForm.tagline && <span className="text-sm text-[#4C555E]">{profileForm.tagline}</span>}
                  <span className="text-sm text-[#171B1F]">
                    {profileForm.address || 'Address'} {profileForm.state ? `· ${profileForm.state}` : ''}
                  </span>
                  <span className="text-sm font-medium text-[#171B1F] tabular-nums">
                    Ph: {profileForm.phone || '-'} · Invoice Prefix: {profileForm.invoicePrefix || 'INV-'}
                  </span>
                </div>
              </div>

              {/* Right Column: Tax, Numbering & Payment Details */}
              <div className="p-4 flex flex-col gap-3">
                <span className="text-lg font-semibold text-[#171B1F] pb-2 border-b border-[#CDD2D6]">
                  Tax, Numbering &amp; Payment Details
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-medium text-[#171B1F]">GSTIN (15 Digits)</span>
                    <input
                      type="text"
                      value={profileForm.gstin}
                      onChange={(e) => handleProfileChange('gstin', e.target.value.toUpperCase())}
                      onBlur={handleProfileBlur}
                      placeholder="27AAAAA0000A1Z5"
                      className="min-h-[44px] px-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] tabular-nums uppercase focus:outline-none focus:border-[#1F4E8C]"
                    />
                    {profileErrors.gstin && <p className="text-[#C62828] text-xs mt-0.5">{profileErrors.gstin}</p>}
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-medium text-[#171B1F]">Invoice Number Prefix *</span>
                    <input
                      type="text"
                      required
                      value={profileForm.invoicePrefix}
                      onChange={(e) => handleProfileChange('invoicePrefix', e.target.value)}
                      onBlur={handleProfileBlur}
                      placeholder="SM-"
                      className={`min-h-[44px] px-3 bg-white rounded-[6px] text-sm text-[#171B1F] tabular-nums border focus:outline-none ${
                        !profileForm.invoicePrefix.trim() ? 'border-[#C62828]' : 'border-[#CDD2D6] focus:border-[#1F4E8C]'
                      }`}
                    />
                    {profileErrors.invoicePrefix && <p className="text-[#C62828] text-xs mt-0.5">{profileErrors.invoicePrefix}</p>}
                  </label>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-sm font-medium text-[#171B1F]">UPI Payment ID (For Invoice QR Code)</span>
                  <input
                    type="text"
                    value={profileForm.upiId}
                    onChange={(e) => handleProfileChange('upiId', e.target.value)}
                    onBlur={handleProfileBlur}
                    placeholder="yourshop@upi"
                    className="min-h-[44px] px-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] focus:outline-none focus:border-[#1F4E8C]"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-medium text-[#171B1F]">Bank Name</span>
                    <input
                      type="text"
                      value={profileForm.bankName}
                      onChange={(e) => handleProfileChange('bankName', e.target.value)}
                      onBlur={handleProfileBlur}
                      placeholder="State Bank of India"
                      className="min-h-[44px] px-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] focus:outline-none focus:border-[#1F4E8C]"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-medium text-[#171B1F]">Bank Account Number</span>
                    <input
                      type="text"
                      value={profileForm.accountNo}
                      onChange={(e) => handleProfileChange('accountNo', e.target.value)}
                      onBlur={handleProfileBlur}
                      placeholder="Account number"
                      className="min-h-[44px] px-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] tabular-nums focus:outline-none focus:border-[#1F4E8C]"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-medium text-[#171B1F]">IFSC Code</span>
                    <input
                      type="text"
                      value={profileForm.ifscCode || ''}
                      onChange={(e) => handleProfileChange('ifscCode', e.target.value.toUpperCase())}
                      onBlur={handleProfileBlur}
                      placeholder="SBIN0000000"
                      className="min-h-[44px] px-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] tabular-nums uppercase focus:outline-none focus:border-[#1F4E8C]"
                    />
                  </label>
                </div>

                <div className="p-3 bg-[#ECF0FF] border border-[#CDD2D6] rounded-[6px] flex items-center gap-3">
                  <ScanBarcode className="w-5 h-5 text-[#1F4E8C] shrink-0" />
                  <span className="text-sm text-[#171B1F]">
                    UPI ID is embedded into dynamic QR codes on 80mm thermal receipts, A5, and A4 invoices.
                  </span>
                </div>

                <div className="md:hidden pt-3 border-t border-[#CDD2D6]">
                  <button
                    type="submit"
                    className="w-full min-h-[44px] px-4 bg-[#1F4E8C] text-white rounded-[6px] text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-4 h-4" /> Save Shop Profile
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        {activeTab === 'billing' && (
          <div className="bg-white border border-[#CDD2D6] flex flex-col">
            <div className="px-4 py-3 border-b border-[#CDD2D6] flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[22px] leading-[28px] tracking-[-0.25px] font-semibold text-[#171B1F]">
                Invoice &amp; Tax Modes
              </h3>
              <span className="px-3 py-1 bg-[#ECF0FF] border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#1F4E8C]">
                Default: {billingForm.defaultInvoiceType === 'gst' ? 'GST Tax Invoice' : 'Simple Retail Cash Memo'}
              </span>
            </div>

            {/* 2-Column Split */}
            <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x md:divide-[#CDD2D6] border-b border-[#CDD2D6]">
              {/* Left: Default Counter Document Mode & Toolbar Display */}
              <div className="p-4 flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <span className="text-lg font-semibold text-[#171B1F]">Default Counter Document Mode</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
                    <button
                      type="button"
                      onClick={() => handleToggleBillingSetting('defaultInvoiceType', 'gst')}
                      className={`text-left p-4 rounded-[6px] flex flex-col justify-between gap-2 h-full cursor-pointer transition-colors ${
                        billingForm.defaultInvoiceType === 'gst'
                          ? 'bg-[#ECF0FF] border-2 border-[#1F4E8C]'
                          : 'bg-white border border-[#CDD2D6] hover:bg-[#EDEFF0]'
                      }`}
                    >
                      <div className="flex flex-col gap-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-col gap-0.5">
                            <span className="text-[15px] font-semibold text-[#171B1F]">GST Tax Invoice</span>
                            <span className={`text-sm font-medium ${billingForm.defaultInvoiceType === 'gst' ? 'text-[#1F4E8C]' : 'text-[#4C555E]'}`}>
                              {billingForm.defaultInvoiceType === 'gst' ? 'Active Default' : 'Rule 46 Compliant'}
                            </span>
                          </div>
                          {billingForm.defaultInvoiceType === 'gst' && (
                            <CheckCircle2 className="w-5 h-5 text-[#1F4E8C] shrink-0" />
                          )}
                        </div>
                      </div>
                      <span className="text-sm text-[#4C555E]">
                        Includes CGST/SGST breakup, HSN summary table, and buyer GSTIN fields.
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleBillingSetting('defaultInvoiceType', 'simple')}
                      className={`text-left p-4 rounded-[6px] flex flex-col justify-between gap-2 h-full cursor-pointer transition-colors ${
                        billingForm.defaultInvoiceType === 'simple'
                          ? 'bg-[#ECF0FF] border-2 border-[#1F4E8C]'
                          : 'bg-white border border-[#CDD2D6] hover:bg-[#EDEFF0]'
                      }`}
                    >
                      <div className="flex flex-col gap-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-col gap-0.5">
                            <span className="text-[15px] font-semibold text-[#171B1F]">Simple Retail Cash Memo</span>
                            <span className={`text-sm font-medium ${billingForm.defaultInvoiceType === 'simple' ? 'text-[#1F4E8C]' : 'text-[#4C555E]'}`}>
                              {billingForm.defaultInvoiceType === 'simple' ? 'Active Default' : 'Fast Retail'}
                            </span>
                          </div>
                          {billingForm.defaultInvoiceType === 'simple' && (
                            <CheckCircle2 className="w-5 h-5 text-[#1F4E8C] shrink-0" />
                          )}
                        </div>
                      </div>
                      <span className="text-sm text-[#4C555E]">
                        Fast counter retail memo with MRP, rate, discount, and net payable total.
                      </span>
                    </button>
                  </div>
                </div>

                <div className="border-t border-[#CDD2D6] pt-4 flex flex-col gap-3">
                  <span className="text-lg font-semibold text-[#171B1F]">Counter Toolbar Display &amp; Specialized Modes</span>

                  <div className="p-4 border border-[#CDD2D6] flex items-center justify-between gap-4">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[15px] font-medium text-[#171B1F]">Show Advanced Document Types at Counter</span>
                        <span className={`px-2 py-0.5 rounded-[6px] border text-sm font-medium ${billingForm.showAdvancedModes ? 'bg-[#E7F6EC] border-[#15803D] text-[#171B1F]' : 'bg-[#EDEFF0] border-[#CDD2D6] text-[#4C555E]'}`}>
                          {billingForm.showAdvancedModes ? 'On' : 'Off'}
                        </span>
                      </div>
                      <span className="text-sm text-[#4C555E]">
                        Expose Quotation / Estimate, Delivery Challan, and Sales Return tabs directly on the billing screen.
                      </span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={billingForm.showAdvancedModes}
                        onChange={(e) => handleToggleBillingSetting('showAdvancedModes', e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-12 h-7 rounded-[6px] bg-[#EDEFF0] border border-[#CDD2D6] peer-checked:bg-[#1F4E8C] peer-checked:border-[#1F4E8C] relative transition-colors after:content-[''] after:absolute after:top-1 after:left-1 after:w-5 after:h-5 after:rounded-[4px] after:bg-[#4C555E] peer-checked:after:bg-white peer-checked:after:translate-x-5 after:transition-transform"></div>
                    </label>
                  </div>

                  {billingForm.showAdvancedModes && (
                    <div className="pl-4 border-l-2 border-[#1F4E8C] space-y-2.5">
                      <div className="p-3 bg-[#EDEFF0]/40 border border-[#CDD2D6] flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-medium text-[#171B1F]">Bill of Supply (B.O.S - CGST Rule 49)</div>
                          <div className="text-xs text-[#4C555E]">For GST Composition Scheme dealers and tax-exempt supplies.</div>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                          <input type="checkbox" checked={billingForm.enableBos} onChange={(e) => handleToggleBillingSetting('enableBos', e.target.checked)} className="sr-only peer" />
                          <div className="w-10 h-6 rounded-[6px] bg-[#EDEFF0] border border-[#CDD2D6] peer-checked:bg-[#1F4E8C] peer-checked:border-[#1F4E8C] relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:rounded-[4px] after:bg-[#4C555E] peer-checked:after:bg-white peer-checked:after:translate-x-4 after:transition-transform"></div>
                        </label>
                      </div>
                      <div className="p-3 bg-[#EDEFF0]/40 border border-[#CDD2D6] flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-medium text-[#171B1F]">Delivery Challan (CGST Rule 55)</div>
                          <div className="text-xs text-[#4C555E]">For Goods on Approval, Godown Transfers, or Job Work.</div>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                          <input type="checkbox" checked={billingForm.enableChallan} onChange={(e) => handleToggleBillingSetting('enableChallan', e.target.checked)} className="sr-only peer" />
                          <div className="w-10 h-6 rounded-[6px] bg-[#EDEFF0] border border-[#CDD2D6] peer-checked:bg-[#1F4E8C] peer-checked:border-[#1F4E8C] relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:rounded-[4px] after:bg-[#4C555E] peer-checked:after:bg-white peer-checked:after:translate-x-4 after:transition-transform"></div>
                        </label>
                      </div>
                      <div className="p-3 bg-[#EDEFF0]/40 border border-[#CDD2D6] flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-medium text-[#171B1F]">Quotation / Price Estimate</div>
                          <div className="text-xs text-[#4C555E]">Formal cost quotation without deducting inventory.</div>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                          <input type="checkbox" checked={billingForm.enableEstimate} onChange={(e) => handleToggleBillingSetting('enableEstimate', e.target.checked)} className="sr-only peer" />
                          <div className="w-10 h-6 rounded-[6px] bg-[#EDEFF0] border border-[#CDD2D6] peer-checked:bg-[#1F4E8C] peer-checked:border-[#1F4E8C] relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:rounded-[4px] after:bg-[#4C555E] peer-checked:after:bg-white peer-checked:after:translate-x-4 after:transition-transform"></div>
                        </label>
                      </div>
                    </div>
                  )}

                  <div className="p-4 border border-[#CDD2D6] flex items-center justify-between gap-4">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[15px] font-medium text-[#171B1F]">Allow Interstate IGST Billing Checkbox</span>
                        <span className={`px-2 py-0.5 rounded-[6px] border text-sm font-medium ${billingForm.enableIgst ? 'bg-[#E7F6EC] border-[#15803D] text-[#171B1F]' : 'bg-[#EDEFF0] border-[#CDD2D6] text-[#4C555E]'}`}>
                          {billingForm.enableIgst ? 'On' : 'Off'}
                        </span>
                      </div>
                      <span className="text-sm text-[#4C555E]">
                        Shows the IGST checkbox on the counter for out-of-state customer sales.
                      </span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={billingForm.enableIgst}
                        onChange={(e) => handleToggleBillingSetting('enableIgst', e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-12 h-7 rounded-[6px] bg-[#EDEFF0] border border-[#CDD2D6] peer-checked:bg-[#1F4E8C] peer-checked:border-[#1F4E8C] relative transition-colors after:content-[''] after:absolute after:top-1 after:left-1 after:w-5 after:h-5 after:rounded-[4px] after:bg-[#4C555E] peer-checked:after:bg-white peer-checked:after:translate-x-5 after:transition-transform"></div>
                    </label>
                  </div>
                </div>
              </div>

              {/* Right: Fast Billing & Product Entry Workflow */}
              <div className="flex flex-col divide-y divide-[#CDD2D6]">
                <div className="px-4 py-2.5 bg-[#EDEFF0] border-b border-[#CDD2D6]">
                  <span className="text-[15px] font-semibold text-[#171B1F]">Fast Billing &amp; Product Entry Workflow</span>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-medium text-[#171B1F]">Qty, Free, Rate, and Remark Are Purely Optional</span>
                      <span className={`px-2 py-0.5 rounded-[6px] border text-sm font-medium ${billingForm.quickSearchAdd !== false ? 'bg-[#E7F6EC] border-[#15803D] text-[#171B1F]' : 'bg-[#EDEFF0] border-[#CDD2D6] text-[#4C555E]'}`}>
                        {billingForm.quickSearchAdd !== false ? 'On' : 'Off'}
                      </span>
                    </div>
                    <span className="text-sm text-[#4C555E]">
                      Pressing Enter or scanning a barcode adds 1 unit immediately without stopping at quantity or rate inputs.
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={billingForm.quickSearchAdd !== false}
                      onChange={(e) => handleToggleBillingSetting('quickSearchAdd', e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-12 h-7 rounded-[6px] bg-[#EDEFF0] border border-[#CDD2D6] peer-checked:bg-[#1F4E8C] peer-checked:border-[#1F4E8C] relative transition-colors after:content-[''] after:absolute after:top-1 after:left-1 after:w-5 after:h-5 after:rounded-[4px] after:bg-[#4C555E] peer-checked:after:bg-white peer-checked:after:translate-x-5 after:transition-transform"></div>
                  </label>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-medium text-[#171B1F]">Restrict Zero Stock Billing</span>
                      <span className={`px-2 py-0.5 rounded-[6px] border text-sm font-medium ${billingForm.restrictZeroStockBilling === true ? 'bg-[#E7F6EC] border-[#15803D] text-[#171B1F]' : 'bg-[#EDEFF0] border-[#CDD2D6] text-[#4C555E]'}`}>
                        {billingForm.restrictZeroStockBilling === true ? 'On' : 'Off'}
                      </span>
                    </div>
                    <span className="text-sm text-[#4C555E]">
                      Prevent saving an invoice when any cart line item exceeds available stock.
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={billingForm.restrictZeroStockBilling === true}
                      onChange={(e) => handleToggleBillingSetting('restrictZeroStockBilling', e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-12 h-7 rounded-[6px] bg-[#EDEFF0] border border-[#CDD2D6] peer-checked:bg-[#1F4E8C] peer-checked:border-[#1F4E8C] relative transition-colors after:content-[''] after:absolute after:top-1 after:left-1 after:w-5 after:h-5 after:rounded-[4px] after:bg-[#4C555E] peer-checked:after:bg-white peer-checked:after:translate-x-5 after:transition-transform"></div>
                  </label>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-medium text-[#171B1F]">Update Selling Price (SP) from Sales Cart</span>
                      <span className={`px-2 py-0.5 rounded-[6px] border text-sm font-medium ${billingForm.updateSpFromSalesCart === true ? 'bg-[#E7F6EC] border-[#15803D] text-[#171B1F]' : 'bg-[#EDEFF0] border-[#CDD2D6] text-[#4C555E]'}`}>
                        {billingForm.updateSpFromSalesCart === true ? 'On' : 'Off'}
                      </span>
                    </div>
                    <span className="text-sm text-[#4C555E]">
                      Sync manual rate overrides in the billing cart back to the master product catalog.
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={billingForm.updateSpFromSalesCart === true}
                      onChange={(e) => handleToggleBillingSetting('updateSpFromSalesCart', e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-12 h-7 rounded-[6px] bg-[#EDEFF0] border border-[#CDD2D6] peer-checked:bg-[#1F4E8C] peer-checked:border-[#1F4E8C] relative transition-colors after:content-[''] after:absolute after:top-1 after:left-1 after:w-5 after:h-5 after:rounded-[4px] after:bg-[#4C555E] peer-checked:after:bg-white peer-checked:after:translate-x-5 after:transition-transform"></div>
                  </label>
                </div>
              </div>
            </div>

            {/* WhatsApp & Digital Bill Dispatch Settings */}
            <div className="p-4 space-y-3">
              <div className="border-b border-[#D8E1EC] pb-2 mb-3">
                <h3 className="text-sm font-extrabold text-[#172B4D] uppercase tracking-wider flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-[#16A34A]" />
                  WhatsApp & Digital Bill Dispatch
                </h3>
              </div>
              <p className="text-xs text-[#64748B] mb-3">
                Select what format is dispatched when clicking the WhatsApp button at the counter or in mobile checkout.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* 1. Text Message */}
                <div
                  onClick={() => handleToggleBillingSetting('whatsappFormat', 'text')}
                  className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all flex flex-col justify-between ${
                    (billingForm.whatsappFormat || 'text') === 'text'
                      ? 'border-[#16A34A] bg-[#F0FDF4] shadow-xs ring-2 ring-[#16A34A]/20'
                      : 'border-[#D8E1EC] bg-white hover:border-[#94A3B8] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex items-center gap-2">
                        <MessageCircle className={`w-4 h-4 ${(billingForm.whatsappFormat || 'text') === 'text' ? 'text-[#16A34A]' : 'text-[#64748B]'}`} />
                        <span className="font-extrabold text-xs text-[#0F172A]">Text Message</span>
                      </div>
                      {(billingForm.whatsappFormat || 'text') === 'text' && (
                        <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#475569] leading-relaxed">
                      Instant itemized bill text summary prefilled in customer chat. Zero data download required for customer.
                    </p>
                  </div>
                </div>

                {/* 2. PDF Document */}
                <div
                  onClick={() => handleToggleBillingSetting('whatsappFormat', 'pdf')}
                  className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all flex flex-col justify-between ${
                    billingForm.whatsappFormat === 'pdf'
                      ? 'border-[#2563EB] bg-[#EFF6FF] shadow-xs ring-2 ring-[#2563EB]/20'
                      : 'border-[#D8E1EC] bg-white hover:border-[#94A3B8] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex items-center gap-2">
                        <FileText className={`w-4 h-4 ${billingForm.whatsappFormat === 'pdf' ? 'text-[#2563EB]' : 'text-[#64748B]'}`} />
                        <span className="font-extrabold text-xs text-[#0F172A]">PDF Invoice</span>
                      </div>
                      {billingForm.whatsappFormat === 'pdf' && (
                        <CheckCircle2 className="w-4 h-4 text-[#2563EB]" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#475569] leading-relaxed">
                      Generates a formal GST Tax Invoice or Thermal Receipt PDF attached directly via Web Share API or download.
                    </p>
                  </div>
                </div>

                {/* 3. Receipt Image */}
                <div
                  onClick={() => handleToggleBillingSetting('whatsappFormat', 'image')}
                  className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all flex flex-col justify-between ${
                    billingForm.whatsappFormat === 'image'
                      ? 'border-[#7C3AED] bg-[#F5F3FF] shadow-xs ring-2 ring-[#7C3AED]/20'
                      : 'border-[#D8E1EC] bg-white hover:border-[#94A3B8] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex items-center gap-2">
                        <ImageIcon className={`w-4 h-4 ${billingForm.whatsappFormat === 'image' ? 'text-[#7C3AED]' : 'text-[#64748B]'}`} />
                        <span className="font-extrabold text-xs text-[#0F172A]">Receipt Image</span>
                      </div>
                      {billingForm.whatsappFormat === 'image' && (
                        <CheckCircle2 className="w-4 h-4 text-[#7C3AED]" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#475569] leading-relaxed">
                      Crisp 2x retina PNG snapshot. Fast to share on mobile or paste (Ctrl+V) directly into WhatsApp Web.
                    </p>
                  </div>
                </div>
              </div>

              {/* PDF / Image Style Selector (A5 vs 80mm) */}
              {(billingForm.whatsappFormat === 'pdf' || billingForm.whatsappFormat === 'image') && (
                <div className="mt-3 p-3.5 bg-white border border-[#D8E1EC] rounded-xl flex items-center justify-between shadow-2xs">
                  <div>
                    <div className="text-xs font-bold text-[#172B4D]">
                      {billingForm.whatsappFormat === 'pdf' ? 'PDF Document Layout Style' : 'Image Receipt Layout Style'}
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      Choose whether {billingForm.whatsappFormat === 'pdf' ? 'PDFs' : 'Images'} use the formal full A5 layout or 80mm thermal roll format.
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 bg-[#F1F5F9] p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => handleToggleBillingSetting('whatsappPdfStyle', 'a5')}
                      className={`px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                        (billingForm.whatsappPdfStyle || 'a5') === 'a5'
                          ? 'bg-white text-[#2563EB] shadow-xs'
                          : 'text-[#64748B] hover:text-[#172B4D]'
                      }`}
                    >
                      A5 Official
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleBillingSetting('whatsappPdfStyle', 'thermal_80mm')}
                      className={`px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                        billingForm.whatsappPdfStyle === 'thermal_80mm'
                          ? 'bg-white text-[#2563EB] shadow-xs'
                          : 'text-[#64748B] hover:text-[#172B4D]'
                      }`}
                    >
                      80mm Thermal
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Customer Royalty / Loyalty Points Settings */}
            <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#10213F]">
                    Customer Royalty / Loyalty Points
                  </h4>
                  <p className="text-[11px] text-[#64748B] mt-0.5">
                    Reward repeat customers with points on every bill and allow point redemption at checkout.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleBillingSetting('loyaltyEnabled', billingForm.loyaltyEnabled === false)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                    billingForm.loyaltyEnabled !== false
                      ? 'bg-[#DCFCE7] text-[#15803D] border-[#86EFAC]'
                      : 'bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]'
                  }`}
                >
                  {billingForm.loyaltyEnabled !== false ? 'Enabled (ON)' : 'Disabled (OFF)'}
                </button>
              </div>

              {billingForm.loyaltyEnabled !== false && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#475569] mb-1">
                      Earn 1 Point Per (₹)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={billingForm.loyaltyEarnPerAmount ?? 100}
                      onChange={(e) => handleToggleBillingSetting('loyaltyEarnPerAmount', Math.max(1, Number(e.target.value) || 100))}
                      className="w-full h-8 px-2 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold text-[#10213F]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#475569] mb-1">
                      1 Point Value (₹)
                    </label>
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={billingForm.loyaltyPointValue ?? 1}
                      onChange={(e) => handleToggleBillingSetting('loyaltyPointValue', Math.max(0.1, Number(e.target.value) || 1))}
                      className="w-full h-8 px-2 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold text-[#10213F]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#475569] mb-1">
                      Min Points to Redeem
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={billingForm.loyaltyMinRedeemPoints ?? 10}
                      onChange={(e) => handleToggleBillingSetting('loyaltyMinRedeemPoints', Math.max(0, Number(e.target.value) || 0))}
                      className="w-full h-8 px-2 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold text-[#10213F]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#475569] mb-1">
                      Max Bill % Redeemable
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={billingForm.loyaltyMaxRedeemPct ?? 50}
                      onChange={(e) => handleToggleBillingSetting('loyaltyMaxRedeemPct', Math.min(100, Math.max(1, Number(e.target.value) || 50)))}
                      className="w-full h-8 px-2 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold text-[#10213F]"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'print' && (
          <form id="print-settings-form" onSubmit={handleSavePrintSettings} className="grid grid-cols-1 md:grid-cols-[1fr_400px] gap-4 items-start">
            {/* Left Column: Paper Format, Silent Printing Engine & Hardware Printers */}
            <div className="flex flex-col gap-3">
              {/* 1. Default Invoice Paper Size & Format */}
              <div className="bg-white border border-[#CDD2D6] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-[#171B1F]">
                    Default invoice paper size &amp; format
                  </h3>
                  <span className="text-sm font-medium text-[#4C555E]">Used for [F9] &amp; receipts</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
                  {/* 80mm Receipt Roll */}
                  <button
                    type="button"
                    onClick={() => handleSelectPaperSize('80mm')}
                    className={`text-left p-3 rounded-[6px] cursor-pointer transition-colors flex flex-col justify-between gap-2 h-full ${
                      printForm.paperSize === '80mm' || printForm.paperSize === 'Thermal'
                        ? 'bg-[#ECF0FF] border-2 border-[#1F4E8C]'
                        : 'bg-white border border-[#CDD2D6] hover:bg-[#EDEFF0]'
                    }`}
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[15px] font-semibold text-[#171B1F]">80mm Receipt Roll</span>
                          <span className={`text-sm font-medium ${printForm.paperSize === '80mm' || printForm.paperSize === 'Thermal' ? 'text-[#1F4E8C]' : 'text-[#4C555E]'}`}>
                            Thermal / Plain Receipt
                          </span>
                        </div>
                        {(printForm.paperSize === '80mm' || printForm.paperSize === 'Thermal') && (
                          <CheckCircle2 className="w-5 h-5 text-[#1F4E8C] shrink-0" />
                        )}
                      </div>
                      <span className="text-sm text-[#4C555E]">
                        Compact 3-inch roll format for high-speed retail billing and counter slips.
                      </span>
                    </div>
                    <span className="text-sm font-medium text-[#171B1F] tabular-nums pt-2 border-t border-[#CDD2D6]">
                      Width: 80mm (Continuous)
                    </span>
                  </button>

                  {/* A5 Half-Sheet */}
                  <button
                    type="button"
                    onClick={() => handleSelectPaperSize('A5')}
                    className={`text-left p-3 rounded-[6px] cursor-pointer transition-colors flex flex-col justify-between gap-2 h-full ${
                      printForm.paperSize === 'A5'
                        ? 'bg-[#ECF0FF] border-2 border-[#1F4E8C]'
                        : 'bg-white border border-[#CDD2D6] hover:bg-[#EDEFF0]'
                    }`}
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[15px] font-semibold text-[#171B1F]">A5 Half-Sheet</span>
                          <span className={`text-sm font-medium ${printForm.paperSize === 'A5' ? 'text-[#1F4E8C]' : 'text-[#4C555E]'}`}>
                            Standard Retail
                          </span>
                        </div>
                        {printForm.paperSize === 'A5' && (
                          <CheckCircle2 className="w-5 h-5 text-[#1F4E8C] shrink-0" />
                        )}
                      </div>
                      <span className="text-sm text-[#4C555E]">
                        Wholesale A5 format with item breakdown, HSN codes, schemes, and bank details.
                      </span>
                    </div>
                    <span className="text-sm font-medium text-[#4C555E] tabular-nums pt-2 border-t border-[#CDD2D6]">
                      148 × 210 mm
                    </span>
                  </button>

                  {/* A4 Full Sheet */}
                  <button
                    type="button"
                    onClick={() => handleSelectPaperSize('A4')}
                    className={`text-left p-3 rounded-[6px] cursor-pointer transition-colors flex flex-col justify-between gap-2 h-full ${
                      printForm.paperSize === 'A4'
                        ? 'bg-[#ECF0FF] border-2 border-[#1F4E8C]'
                        : 'bg-white border border-[#CDD2D6] hover:bg-[#EDEFF0]'
                    }`}
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[15px] font-semibold text-[#171B1F]">A4 Full Sheet</span>
                          <span className={`text-sm font-medium ${printForm.paperSize === 'A4' ? 'text-[#1F4E8C]' : 'text-[#4C555E]'}`}>
                            Accounting / Filing
                          </span>
                        </div>
                        {printForm.paperSize === 'A4' && (
                          <CheckCircle2 className="w-5 h-5 text-[#1F4E8C] shrink-0" />
                        )}
                      </div>
                      <span className="text-sm text-[#4C555E]">
                        Full office sheet for 30+ items, GST summary slabs, and tax audit records.
                      </span>
                    </div>
                    <span className="text-sm font-medium text-[#4C555E] tabular-nums pt-2 border-t border-[#CDD2D6]">
                      210 × 297 mm
                    </span>
                  </button>
                </div>
              </div>

              {/* 2. Silent Printing Engine & Hardware Mode */}
              <div className="bg-white border border-[#CDD2D6] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-[#171B1F]">
                    Silent printing engine &amp; hardware mode
                  </h3>
                  <span className="text-sm font-medium text-[#4C555E]">Bypass browser print dialog</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
                  {/* Auto Dual-Mode */}
                  <button
                    type="button"
                    onClick={() => handleSelectPrintEngine('auto')}
                    className={`text-left p-3 rounded-[6px] cursor-pointer transition-colors flex flex-col gap-1.5 h-full ${
                      (printForm.printEngine || 'auto') === 'auto'
                        ? 'bg-[#ECF0FF] border-2 border-[#1F4E8C]'
                        : 'bg-white border border-[#CDD2D6] hover:bg-[#EDEFF0]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[15px] font-semibold text-[#171B1F]">Auto Dual-Mode</span>
                      {(printForm.printEngine || 'auto') === 'auto' && (
                        <CheckCircle2 className="w-4 h-4 text-[#1F4E8C] shrink-0" />
                      )}
                    </div>
                    <span className="px-2 py-0.5 text-xs font-medium bg-[#15803D] text-white rounded-[6px] self-start">
                      Recommended
                    </span>
                    <span className="text-sm text-[#4C555E]">
                      Prints silently via USB or Bluetooth; falls back to browser/kiosk print.
                    </span>
                  </button>

                  {/* Direct USB Cable */}
                  <button
                    type="button"
                    onClick={() => handleSelectPrintEngine('usb')}
                    className={`text-left p-3 rounded-[6px] cursor-pointer transition-colors flex flex-col gap-1.5 h-full ${
                      printForm.printEngine === 'usb'
                        ? 'bg-[#ECF0FF] border-2 border-[#1F4E8C]'
                        : 'bg-white border border-[#CDD2D6] hover:bg-[#EDEFF0]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[15px] font-semibold text-[#171B1F]">Direct USB Cable</span>
                      {printForm.printEngine === 'usb' && (
                        <CheckCircle2 className="w-4 h-4 text-[#1F4E8C] shrink-0" />
                      )}
                    </div>
                    <span className="text-sm font-medium text-[#1F4E8C]">Zero Print Dialog</span>
                    <span className="text-sm text-[#4C555E]">
                      Sends raw ESC/POS bytes over USB with auto-cutter and drawer kick.
                    </span>
                  </button>

                  {/* Wireless Bluetooth */}
                  <button
                    type="button"
                    onClick={() => handleSelectPrintEngine('bluetooth')}
                    className={`text-left p-3 rounded-[6px] cursor-pointer transition-colors flex flex-col gap-1.5 h-full ${
                      printForm.printEngine === 'bluetooth'
                        ? 'bg-[#ECF0FF] border-2 border-[#1F4E8C]'
                        : 'bg-white border border-[#CDD2D6] hover:bg-[#EDEFF0]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[15px] font-semibold text-[#171B1F]">Wireless Bluetooth</span>
                      {printForm.printEngine === 'bluetooth' && (
                        <CheckCircle2 className="w-4 h-4 text-[#1F4E8C] shrink-0" />
                      )}
                    </div>
                    <span className="text-sm font-medium text-[#4C555E]">Mobile &amp; Tablet</span>
                    <span className="text-sm text-[#4C555E]">
                      Connects via Web Bluetooth to portable 58mm / 80mm ESC/POS printers.
                    </span>
                  </button>

                  {/* Browser / Kiosk */}
                  <button
                    type="button"
                    onClick={() => handleSelectPrintEngine('browser')}
                    className={`text-left p-3 rounded-[6px] cursor-pointer transition-colors flex flex-col gap-1.5 h-full ${
                      printForm.printEngine === 'browser'
                        ? 'bg-[#ECF0FF] border-2 border-[#1F4E8C]'
                        : 'bg-white border border-[#CDD2D6] hover:bg-[#EDEFF0]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[15px] font-semibold text-[#171B1F]">Browser / Kiosk</span>
                      {printForm.printEngine === 'browser' && (
                        <CheckCircle2 className="w-4 h-4 text-[#1F4E8C] shrink-0" />
                      )}
                    </div>
                    <span className="text-sm font-medium text-[#4C555E]">Standard Spooler</span>
                    <span className="text-sm text-[#4C555E]">
                      Uses OS print driver; silent when launched with --kiosk-printing.
                    </span>
                  </button>
                </div>

                {/* Windows Native Silent Spooler Card (when running inside Desktop App) */}
                {isInsideElectron && (
                  <div className="p-4 bg-[#ECF0FF] border border-[#1F4E8C] rounded-[6px] space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#CDD2D6]">
                      <div className="flex items-center gap-2.5">
                        <Monitor className="w-5 h-5 text-[#1F4E8C] shrink-0" />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-[#171B1F]">Windows Native Silent Printer</span>
                            <span className="px-2 py-0.5 rounded-[6px] text-xs font-medium bg-[#15803D] text-white">
                              0-Click Spooler Active
                            </span>
                          </div>
                          <p className="text-xs text-[#4C555E] mt-0.5">
                            Direct hardware spooler integration. Bypasses all browser dialogs completely.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleTestNativePrint}
                        disabled={isTestingNativePrint}
                        className="px-3.5 min-h-[40px] bg-[#1F4E8C] hover:bg-[#163B6B] disabled:opacity-50 text-white rounded-[6px] text-sm font-medium flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Printer className="w-4 h-4" />
                        <span>{isTestingNativePrint ? 'Testing...' : 'Test Windows Silent Print'}</span>
                      </button>
                    </div>
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                      <label className="text-sm font-medium text-[#171B1F] shrink-0">Target Windows Printer:</label>
                      <select
                        value={selectedNativePrinter}
                        onChange={(e) => handleSelectNativePrinter(e.target.value)}
                        className="w-full sm:w-80 min-h-[40px] px-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F]"
                      >
                        <option value="">System Default Printer (Automatic)</option>
                        {nativePrinters.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.displayName || p.name} {p.isDefault ? '(Default)' : ''}
                          </option>
                        ))}
                      </select>
                      <span className="text-xs text-[#4C555E]">
                        {nativePrinters.length > 0 ? `${nativePrinters.length} printer(s) detected` : 'Detecting printers...'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Connected Printers & Hardware Tests */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
                {/* USB Thermal Printer */}
                <div className="bg-white border border-[#CDD2D6] p-4 flex flex-col justify-between gap-3 h-full">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Usb className="w-5 h-5 text-[#1F4E8C] shrink-0" />
                      <div className="flex flex-col min-w-0">
                        <span className="text-[15px] font-semibold text-[#171B1F]">USB Thermal Receipt Printer</span>
                        <span className={`text-sm font-medium ${usbStatus.isConnected ? 'text-[#15803D]' : 'text-[#4C555E]'}`}>
                          {usbStatus.isConnected ? `Connected · ${usbStatus.deviceName || 'USB'}` : 'Not Paired / Unplugged'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handlePairUsb}
                      disabled={isPairingUsb}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-[6px] bg-[#1F4E8C] text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 shrink-0 cursor-pointer"
                    >
                      <Usb className="w-4 h-4" />
                      <span>{isPairingUsb ? 'Pairing...' : usbStatus.isConnected ? 'Re-pair USB' : 'Pair USB Printer'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t border-[#CDD2D6] pt-3">
                    <label className="flex items-start gap-2 p-2 bg-[#EDEFF0]/50 border border-[#CDD2D6] rounded-[6px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={printForm.autoCutPaper ?? true}
                        onChange={(e) => setPrintForm({ ...printForm, autoCutPaper: e.target.checked })}
                        className="mt-0.5 rounded border-[#CDD2D6] accent-[#1F4E8C]"
                      />
                      <span className="flex flex-col">
                        <span className="text-sm font-medium text-[#171B1F]">Auto-Cut Paper (GS V)</span>
                        <span className="text-xs text-[#4C555E]">Cut after bill ends</span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2 p-2 bg-[#EDEFF0]/50 border border-[#CDD2D6] rounded-[6px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={printForm.openCashDrawer ?? false}
                        onChange={(e) => setPrintForm({ ...printForm, openCashDrawer: e.target.checked })}
                        className="mt-0.5 rounded border-[#CDD2D6] accent-[#1F4E8C]"
                      />
                      <span className="flex flex-col">
                        <span className="text-sm font-medium text-[#171B1F]">Cash Drawer (ESC p)</span>
                        <span className="text-xs text-[#4C555E]">Pulse drawer pin 2</span>
                      </span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[#CDD2D6] pt-3">
                    <button
                      type="button"
                      onClick={handleTestUsbPrint}
                      disabled={isTestingUsb}
                      className="min-h-[40px] px-3 rounded-[6px] border border-[#CDD2D6] bg-white text-[#171B1F] text-sm font-medium hover:bg-[#EDEFF0] cursor-pointer"
                    >
                      {isTestingUsb ? 'Printing...' : 'Test Print'}
                    </button>
                    <button
                      type="button"
                      onClick={handleTestCut}
                      className="min-h-[40px] px-3 rounded-[6px] border border-[#CDD2D6] bg-white text-[#171B1F] text-sm font-medium hover:bg-[#EDEFF0] cursor-pointer"
                    >
                      Test Auto-Cut
                    </button>
                    <button
                      type="button"
                      onClick={handleTestCashDrawer}
                      className="min-h-[40px] px-3 rounded-[6px] border border-[#CDD2D6] bg-white text-[#171B1F] text-sm font-medium hover:bg-[#EDEFF0] cursor-pointer"
                    >
                      Kick Drawer
                    </button>
                  </div>
                </div>

                {/* Wireless Bluetooth Printer */}
                <div className="bg-white border border-[#CDD2D6] p-4 flex flex-col justify-between gap-3 h-full">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Bluetooth className="w-5 h-5 text-[#1F4E8C] shrink-0" />
                      <div className="flex flex-col min-w-0">
                        <span className="text-[15px] font-semibold text-[#171B1F]">Bluetooth Thermal Printer</span>
                        <span className={`text-sm font-medium ${bluetoothConnected ? 'text-[#15803D]' : 'text-[#4C555E]'}`}>
                          {bluetoothConnected ? `Connected · ${bluetoothDeviceName || 'Bluetooth'}` : 'Not Connected · 58mm / 80mm'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handlePairBluetooth}
                        disabled={isPairingBluetooth}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-[6px] bg-[#1F4E8C] text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        <Bluetooth className="w-4 h-4" />
                        <span>{isPairingBluetooth ? 'Scanning...' : bluetoothConnected ? 'Re-pair' : 'Pair Bluetooth'}</span>
                      </button>
                      {bluetoothConnected && (
                        <button
                          type="button"
                          onClick={handleDisconnectBluetooth}
                          className="min-h-[40px] px-2.5 rounded-[6px] border border-[#CDD2D6] bg-white text-[#4C555E] text-sm font-medium hover:bg-[#EDEFF0] cursor-pointer"
                        >
                          Disconnect
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-3 bg-[#FFEEDA] border border-[#E8A317] rounded-[6px] flex items-start gap-2">
                    <Info className="w-4 h-4 text-[#171B1F] shrink-0 mt-0.5" />
                    <span className="text-sm text-[#171B1F]">
                      For Chrome silent printing on Windows, add <span className="font-medium tabular-nums">--kiosk-printing</span> to your desktop shortcut target.
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[#CDD2D6] pt-3">
                    <span className="text-sm font-medium text-[#4C555E]">Bluetooth Tests</span>
                    <button
                      type="button"
                      onClick={handleTestBluetoothPrint}
                      disabled={isTestingBluetooth || !bluetoothConnected}
                      className="min-h-[40px] px-3 rounded-[6px] border border-[#CDD2D6] bg-white text-[#171B1F] text-sm font-medium hover:bg-[#EDEFF0] disabled:opacity-40 cursor-pointer"
                    >
                      {isTestingBluetooth ? 'Sending...' : 'Test Bluetooth Print'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Template Elements & Silent Print Manager */}
            <div className="flex flex-col gap-3">
              {/* Print Content & Template Elements */}
              <div className="bg-white border border-[#CDD2D6] p-4 flex flex-col gap-3">
                <h3 className="text-lg font-semibold text-[#171B1F]">Print content &amp; template elements</h3>

                <div className="flex flex-col gap-2">
                  <label className="flex items-start gap-3 p-3 bg-[#EDEFF0]/50 border border-[#CDD2D6] rounded-[6px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={printForm.showGstBreakdown}
                      onChange={(e) => setPrintForm({ ...printForm, showGstBreakdown: e.target.checked })}
                      className="mt-0.5 rounded border-[#CDD2D6] accent-[#1F4E8C]"
                    />
                    <span className="flex flex-col">
                      <span className="text-sm font-medium text-[#171B1F]">Show Tax Breakdown Table</span>
                      <span className="text-xs text-[#4C555E]">Includes CGST + SGST or IGST tax slab columns</span>
                    </span>
                  </label>

                  <label className="flex items-start gap-3 p-3 bg-[#EDEFF0]/50 border border-[#CDD2D6] rounded-[6px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={printForm.showBankDetails}
                      onChange={(e) => setPrintForm({ ...printForm, showBankDetails: e.target.checked })}
                      className="mt-0.5 rounded border-[#CDD2D6] accent-[#1F4E8C]"
                    />
                    <span className="flex flex-col">
                      <span className="text-sm font-medium text-[#171B1F]">Include Bank &amp; UPI QR Payment Info</span>
                      <span className="text-xs text-[#4C555E]">Prints bank account, IFSC, UPI ID &amp; scan-and-pay QR</span>
                    </span>
                  </label>

                  <label className="flex items-start gap-3 p-3 bg-[#EDEFF0]/50 border border-[#CDD2D6] rounded-[6px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={printForm.showTerms}
                      onChange={(e) => setPrintForm({ ...printForm, showTerms: e.target.checked })}
                      className="mt-0.5 rounded border-[#CDD2D6] accent-[#1F4E8C]"
                    />
                    <span className="flex flex-col">
                      <span className="text-sm font-medium text-[#171B1F]">Print Terms &amp; Conditions Footer</span>
                      <span className="text-xs text-[#4C555E]">Includes return policy &amp; jurisdiction terms</span>
                    </span>
                  </label>
                </div>
              </div>

              {/* Silent Print Manager & Bridge */}
              <div className="bg-white border border-[#CDD2D6] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-[#171B1F]">Silent print manager</h3>
                  <button
                    type="button"
                    onClick={handleCheckLocalBridge}
                    disabled={bridgeStatus.checking}
                    className="min-h-[40px] px-3 rounded-[6px] border border-[#CDD2D6] bg-white text-[#1F4E8C] text-sm font-medium hover:bg-[#ECF0FF] whitespace-nowrap cursor-pointer"
                  >
                    {bridgeStatus.checking ? 'Checking...' : 'Check Print Bridge'}
                  </button>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-sm font-medium text-[#4C555E]">Silent print mode</span>
                  <select
                    value={printForm.silentPrintMode || 'auto'}
                    onChange={(e) => setPrintForm({ ...printForm, silentPrintMode: e.target.value as SilentPrintMode })}
                    className="w-full min-h-[44px] px-3 bg-white text-[#171B1F] text-sm rounded-[6px] border border-[#CDD2D6] focus:border-[#1F4E8C] focus:outline-none"
                  >
                    <option value="auto">Auto (Local Bridge → WebUSB → Browser)</option>
                    <option value="local_bridge">Local Print Bridge (127.0.0.1:9191)</option>
                    <option value="webusb">WebUSB Auto-Reconnect (Thermal)</option>
                    <option value="electron">Desktop App (Electron Silent)</option>
                    <option value="browser">Browser Print / Chrome Kiosk</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-sm font-medium text-[#4C555E]">Local bridge URL</span>
                  <input
                    type="url"
                    value={printForm.localBridgeUrl || DEFAULT_LOCAL_BRIDGE_URL}
                    onChange={(e) => setPrintForm({ ...printForm, localBridgeUrl: e.target.value })}
                    className="w-full min-h-[44px] px-3 bg-white text-[#171B1F] text-sm tabular-nums rounded-[6px] border border-[#CDD2D6] focus:border-[#1F4E8C] focus:outline-none"
                  />
                </label>

                {bridgeStatus.checked && (
                  <div className="text-sm flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-[6px] font-medium border ${bridgeStatus.online ? 'bg-[#E7F6EC] border-[#15803D] text-[#15803D]' : 'bg-[#FFEEDA] border-[#E8A317] text-[#171B1F]'}`}>
                      Bridge: {bridgeStatus.online ? 'ONLINE' : 'OFFLINE'}
                    </span>
                    {bridgeStatus.online && bridgeStatus.printers.length > 0 && (
                      <select
                        value={printForm.preferredPrinterName || ''}
                        onChange={(e) => setPrintForm({ ...printForm, preferredPrinterName: e.target.value })}
                        className="px-2.5 min-h-[36px] bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F]"
                      >
                        <option value="">OS Default Printer</option>
                        {bridgeStatus.printers.map((pr) => (
                          <option key={pr} value={pr}>{pr}</option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                <div className="p-3 bg-[#EDEFF0]/60 border border-[#CDD2D6] rounded-[6px] flex flex-col gap-1">
                  <span className="text-sm font-medium text-[#171B1F]">Local Bridge Command</span>
                  <span className="text-sm text-[#4C555E] tabular-nums">node scripts/print-bridge.mjs</span>
                </div>

                {!isInsideElectron && (
                  <div className="p-3 bg-[#ECF0FF] border border-[#1F4E8C] rounded-[6px] flex items-center justify-between gap-3">
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[15px] font-semibold text-[#171B1F] whitespace-nowrap">Windows Print Agent</span>
                        <span className="px-2 py-0.5 bg-[#15803D] text-white rounded-[6px] text-xs font-medium whitespace-nowrap">0-Click</span>
                      </div>
                      <span className="text-sm text-[#4C555E]">Direct Windows spooler (.exe)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingDesktopDownload('windows')}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-[6px] bg-[#15803D] text-white text-sm font-medium hover:opacity-90 shrink-0 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download .exe</span>
                    </button>
                  </div>
                )}

                {/* Android Mobile Thermal Printer Bridge (RawBT / Share Intent) */}
                <div className="p-3 bg-[#F8FAFC] border border-[#CDD2D6] rounded-[6px] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-[#171B1F]">Android Mobile Thermal Bridge</div>
                      <div className="text-xs text-[#4C555E]">1-tap 58mm/80mm printing on Android phones via RawBT or Share Intent</div>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={printForm.androidPrintBridge || 'auto'}
                      onChange={(e) => setPrintForm({ ...printForm, androidPrintBridge: e.target.value as AndroidPrintBridgeMode })}
                      className="flex-1 h-10 px-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] focus:border-[#1F4E8C] focus:outline-none"
                    >
                      <option value="auto">Auto (RawBT on Android phones)</option>
                      <option value="rawbt">Always RawBT (rawbt: ESC/POS)</option>
                      <option value="share">Share Receipt (Text / System Share)</option>
                      <option value="browser">Standard Browser Print</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const ok = testRawBtPrint(shopProfile);
                        if (ok) {
                          onToast('info', 'Sent to RawBT', 'If RawBT is installed on this Android phone, the test receipt will print.');
                        }
                      }}
                      className="h-10 px-3 bg-white hover:bg-[#ECF0FF] border border-[#1F4E8C] text-[#1F4E8C] rounded-[6px] text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Test RawBT Print
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="md:hidden w-full min-h-[44px] px-4 bg-[#1F4E8C] hover:bg-[#163B6B] text-white rounded-[6px] text-[15px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" /> Save Print Settings
                </button>
              </div>
            </div>
          </form>
        )}

        {activeTab === 'hardware' && (
          <div className="bg-white border border-[#CDD2D6] flex flex-col">
            <div className="px-4 py-3 border-b border-[#CDD2D6] flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[22px] leading-[28px] tracking-[-0.25px] font-semibold text-[#171B1F]">
                Machines &amp; Hardware Peripherals
              </h3>
              <span className="text-sm font-medium text-[#4C555E]">
                Scanners · Thermal Printers · Barcode Label Studio
              </span>
            </div>

            {/* 2-Column Split */}
            <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x md:divide-[#CDD2D6]">
              {/* Left Column: Barcode Scanners & Label Printers */}
              <div className="flex flex-col divide-y divide-[#CDD2D6]">
                <div className="p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ScanBarcode className="w-5 h-5 text-[#1F4E8C]" />
                      <span className="text-lg font-semibold text-[#171B1F]">Handheld &amp; Desktop Barcode Scanners</span>
                    </div>
                    <span className="px-2 py-0.5 bg-[#E7F6EC] border border-[#15803D] rounded-[6px] text-sm font-medium text-[#171B1F] shrink-0">
                      HID Active
                    </span>
                  </div>
                  <p className="text-sm text-[#4C555E]">
                    Test USB HID or Bluetooth barcode scanner speed, prefix/suffix Enter key behavior, and character accuracy.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={hardwareScanInput}
                      onChange={(e) => {
                        if (!scanStartTimeRef.current) scanStartTimeRef.current = Date.now();
                        setHardwareScanInput(e.target.value);
                      }}
                      onKeyDown={handleHardwareScanKeyDown}
                      placeholder="Click here and scan any barcode to run live speed test..."
                      className="flex-1 min-h-[44px] px-3 rounded-[6px] border border-[#CDD2D6] bg-white text-sm text-[#171B1F] focus:outline-none focus:border-[#1F4E8C]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setHardwareScanInput('');
                        setLastHardwareScan(null);
                      }}
                      className="min-h-[44px] px-3 rounded-[6px] border border-[#CDD2D6] bg-white text-[#171B1F] text-sm font-medium hover:bg-[#EDEFF0] whitespace-nowrap cursor-pointer"
                    >
                      Clear Test
                    </button>
                  </div>

                  {lastHardwareScan && (
                    <div className="p-3 bg-[#ECF0FF] border border-[#CDD2D6] rounded-[6px] space-y-2">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-[#15803D] flex items-center gap-1">
                          <CheckCircle2 className="w-4 h-4" /> Scan Successfully Captured
                        </span>
                        <span className="text-xs text-[#4C555E] tabular-nums">{lastHardwareScan.timestamp}</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        <div className="bg-white border border-[#CDD2D6] p-2 rounded-[6px]">
                          <span className="text-[#4C555E] block">Decoded Barcode:</span>
                          <strong className="text-[#171B1F] tabular-nums break-all">{lastHardwareScan.code}</strong>
                        </div>
                        <div className="bg-white border border-[#CDD2D6] p-2 rounded-[6px]">
                          <span className="text-[#4C555E] block">Length &amp; Latency:</span>
                          <strong className="text-[#1F4E8C] tabular-nums">{lastHardwareScan.length} digits ({lastHardwareScan.speedMs}ms)</strong>
                        </div>
                        <div className="bg-white border border-[#CDD2D6] p-2 rounded-[6px]">
                          <span className="text-[#4C555E] block">Catalog Match:</span>
                          {lastHardwareScan.matchedProduct ? (
                            <strong className="text-[#15803D]">{lastHardwareScan.matchedProduct.name}</strong>
                          ) : (
                            <span className="text-[#C62828] font-medium">Unregistered SKU</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Barcode className="w-5 h-5 text-[#1F4E8C]" />
                      <span className="text-lg font-semibold text-[#171B1F]">Barcode Sticker &amp; Serial Number Label Printers</span>
                    </div>
                    <span className="px-2 py-0.5 bg-[#ECF0FF] border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#1F4E8C] whitespace-nowrap shrink-0 tabular-nums">
                      50×25mm / 38×25mm
                    </span>
                  </div>
                  <p className="text-sm text-[#4C555E]">
                    Launch the Barcode Label Generator &amp; Sticker Roll Studio to design product price tags, MRP stickers, and batch barcodes.
                  </p>
                  <div>
                    <button
                      type="button"
                      onClick={() => setIsBarcodeModalOpen(true)}
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-[6px] bg-[#1F4E8C] text-white text-[15px] font-semibold hover:opacity-90 cursor-pointer"
                    >
                      <Tag className="w-4 h-4" />
                      <span>Open Label Studio</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Column: Thermal POS Receipt Printers */}
              <div className="flex flex-col divide-y divide-[#CDD2D6]">
                <div className="px-4 py-2.5 bg-[#EDEFF0] border-b border-[#CDD2D6]">
                  <span className="text-[15px] font-semibold text-[#171B1F]">Thermal POS Receipt Printers (80mm / 58mm)</span>
                </div>

                <div className="p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-[15px] font-medium text-[#171B1F]">USB ESC/POS Printer</span>
                      <span className="text-sm text-[#4C555E]">
                        Direct WebUSB connection for Epson, TVSE, Posiflex, and Everycom 80mm thermal printers.
                      </span>
                    </div>
                    <span className="px-2 py-0.5 bg-[#EDEFF0] border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#4C555E] shrink-0">
                      {usbStatus.isConnected ? 'Paired' : 'Not Paired'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await pairUsbPrinter();
                          onToast('success', 'Printer Paired', 'USB Printer connected successfully.');
                        } catch (err: any) {
                          onToast('error', 'Pair Failed', err?.message || 'USB pairing canceled.');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-[6px] bg-[#1F4E8C] text-white text-sm font-medium hover:opacity-90 cursor-pointer"
                    >
                      <Usb className="w-4 h-4" />
                      <span>Pair Device</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await testUsbPrinter();
                          onToast('success', 'USB Printer Test Sent', 'Check your thermal printer for the printed slip.');
                        } catch (err: any) {
                          onToast('info', 'WebUSB Notice', err?.message || 'Please connect USB printer via Pair button first.');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-[6px] border border-[#CDD2D6] bg-white text-[#171B1F] text-sm font-medium hover:bg-[#EDEFF0] cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Test USB Print</span>
                    </button>
                  </div>
                </div>

                <div className="p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-[15px] font-medium text-[#171B1F]">Wireless Bluetooth Printer</span>
                      <span className="text-sm text-[#4C555E]">
                        Pair 58mm or 80mm Bluetooth portable thermal printers for mobile counter or delivery billing.
                      </span>
                    </div>
                    <span className="px-2 py-0.5 bg-[#EDEFF0] border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#4C555E] shrink-0">
                      {bluetoothConnected ? 'Connected' : 'Standby'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await printTestBluetooth(shopProfile.shopName || 'WEBRAJYA POS');
                          onToast('success', 'Bluetooth Test Sent', 'Printed test slip via Bluetooth.');
                        } catch (err: any) {
                          onToast('info', 'Bluetooth Notice', err?.message || 'Connect Bluetooth printer first.');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-[6px] border border-[#CDD2D6] bg-white text-[#171B1F] text-sm font-medium hover:bg-[#EDEFF0] cursor-pointer"
                    >
                      <Bluetooth className="w-4 h-4" />
                      <span>Test Bluetooth</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'backup' && (
          <div className="max-w-2xl space-y-6">
            <h3 className="text-sm font-extrabold text-[#172B4D] uppercase tracking-wider border-b border-[#D8E1EC] pb-2">
              Database Backup & JSON Data Management
            </h3>

            {/* Last Backup Status Indicator */}
            <div className="flex items-center justify-between p-3.5 bg-white border border-[#D8E1EC] rounded-xl shadow-xs">
              <div className="flex items-center gap-3">
                <ShieldCheck className={`w-5 h-5 shrink-0 ${lastBackupTime ? 'text-[#15803D]' : 'text-amber-500'}`} />
                <div>
                  <div className="text-xs font-bold text-[#172B4D]">
                    {lastBackupTime 
                      ? `Last Backup: ${new Date(lastBackupTime).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`
                      : 'No backup downloaded yet'}
                  </div>
                  <div className="text-[11px] text-[#64748B]">
                    {lastBackupTime ? 'Your local IndexedDB data was safely saved to disk.' : 'Recommended: Take a manual JSON backup every 7 days.'}
                  </div>
                </div>
              </div>
              <span className={`px-2.5 py-1 rounded-md text-[10px] font-black shrink-0 ${lastBackupTime ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                {lastBackupTime ? 'Active Protection' : 'Backup Needed'}
              </span>
            </div>

            {/* Auto-Download Excel Backup on Logout Toggle */}
            <div className="flex items-center justify-between gap-4 p-4 bg-white border border-[#D8E1EC] rounded-xl shadow-xs">
              <div>
                <div className="font-bold text-xs text-[#172B4D]">Auto-download Full Excel Backup (.xlsx) on Logout</div>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  When enabled, closing your shift and logging out automatically downloads a full Excel backup to your device.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                <span className={`px-2 py-0.5 rounded-[6px] border text-xs font-semibold ${billingForm.autoBackupOnLogout === true ? 'bg-[#E7F6EC] border-[#15803D] text-[#171B1F]' : 'bg-[#EDEFF0] border-[#CDD2D6] text-[#4C555E]'}`}>
                  {billingForm.autoBackupOnLogout === true ? 'On' : 'Off'}
                </span>
                <input
                  type="checkbox"
                  checked={billingForm.autoBackupOnLogout === true}
                  onChange={(e) => handleToggleBillingSetting('autoBackupOnLogout', e.target.checked)}
                  className="w-4 h-4 rounded border-[#CDD2D6] text-[#1F4E8C] cursor-pointer"
                />
              </label>
            </div>

            <div className="p-4 bg-[#F5F9FF] border border-[#D8E1EC] rounded-xl space-y-3">
              <div className="font-bold text-[#172B4D]">Export Complete JSON Database Backup</div>
              <p className="text-[11px] text-[#64748B]">Download all local products, invoices, stock movements, and settings into a single JSON file for safe offline keeping.</p>
              <button
                onClick={handleDownloadBackup}
                className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Download className="w-4 h-4" /> Download Backup (.json)
              </button>
            </div>

            <div className="p-4 bg-[#F5F9FF] border border-[#D8E1EC] rounded-xl space-y-3">
              <div className="font-bold text-[#172B4D]">Restore Database from Backup JSON</div>
              <p className="text-[11px] text-[#64748B]">Upload a previously exported WebRajya JSON backup file to restore product catalog and sales history.</p>
              <label className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-[#F5F9FF] text-[#172B4D] border border-[#D8E1EC] rounded-lg text-xs font-bold cursor-pointer shadow-xs">
                <Upload className="w-4 h-4 text-[#15803D]" /> Select Backup JSON File
                <input type="file" accept=".json" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>

            {/* Secret Master Full Data Export & Import (13 Sheets) — revealed only while holding Cmd / Ctrl */}
            {isModifierHeld && (
              <div className="p-4 bg-[#FEF2F2] border-2 border-[#FCA5A5] rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-black text-[#991B1B] flex items-center gap-1.5 text-xs uppercase tracking-wide">
                    <Lock className="w-4 h-4" /> Master Full Data Export & Import (13 Sheets)
                  </div>
                  <span className="text-[10px] font-bold bg-[#991B1B] text-white px-2 py-0.5 rounded">PIN REQUIRED</span>
                </div>
                <p className="text-[11px] text-[#7F1D1D]">
                  Export or restore Products, Batches, Serials, Customers (Khatas & Wallets), Suppliers, Sales Invoices, Line Items, Purchases, Stock Movements, Shop Expenses, Cash Sessions, Staff Attendance, and Audit Logs.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isExportingMaster}
                    onClick={() => triggerMasterAction({ kind: 'export_excel' })}
                    className="px-4 py-2 bg-[#991B1B] hover:bg-[#7F1D1D] disabled:opacity-50 text-white rounded-lg text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    {isExportingMaster ? 'Processing...' : 'Master Full Data Excel Export (.xlsx)'}
                  </button>
                  <button
                    type="button"
                    disabled={isExportingMaster}
                    onClick={() => triggerMasterAction({ kind: 'export_json' })}
                    className="px-4 py-2 bg-white hover:bg-rose-50 text-[#991B1B] border border-[#FCA5A5] rounded-lg text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Complete JSON Backup (.json)
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#10213F] hover:bg-[#192F56] text-white rounded-lg text-xs font-extrabold cursor-pointer shadow-xs">
                    <Upload className="w-4 h-4" />
                    Import Master Excel / JSON
                    <input
                      type="file"
                      accept=".xlsx,.xls,.json"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) triggerMasterAction({ kind: 'import_file', file: f });
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Desktop App Installers (Windows & Mac — Developer Password Protected) */}
            <div className="p-4 bg-[#F5F9FF] border border-[#D8E1EC] rounded-xl space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-[#172B4D] flex items-center gap-1.5 text-xs">
                  <Monitor className="w-4 h-4 text-[#1F4E8C]" />
                  <span>Desktop App Installers (Windows &amp; Mac)</span>
                </div>
                <span className="text-[10px] font-bold bg-[#ECF0FF] text-[#1F4E8C] border border-[#CDD2D6] px-2 py-0.5 rounded inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" /> DEVELOPER PASSWORD
                </span>
              </div>
              <p className="text-[11px] text-[#64748B]">
                Download the standalone PRO MART POS desktop app for Windows (.exe) or Mac (.dmg) with native 0-click silent printing.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDesktopDownload('windows')}
                  className="px-3.5 py-2 bg-[#1F4E8C] hover:bg-[#163B6B] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Windows (.exe)
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDesktopDownload('mac-arm64')}
                  className="px-3.5 py-2 bg-white hover:bg-[#ECF0FF] text-[#172B4D] border border-[#CDD2D6] rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#1F4E8C]" /> Mac Apple Silicon (.dmg)
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDesktopDownload('mac-x64')}
                  className="px-3.5 py-2 bg-white hover:bg-[#ECF0FF] text-[#172B4D] border border-[#CDD2D6] rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#1F4E8C]" /> Mac Intel (.dmg)
                </button>
              </div>
            </div>

            <div className="p-4 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl space-y-3">
              <div className="font-bold text-[#1E40AF]">Reset Local Cache & Re-Sync with Cloud</div>
              <p className="text-[11px] text-[#1E40AF]/80">If another phone or computer shows different stock or products, tap here to wipe local temporary cache and re-download clean master data from Supabase.</p>
              <button
                type="button"
                onClick={handleClearDemoData}
                className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" /> Reset Local Cache & Force Cloud Sync
              </button>
            </div>

            <div className="p-4 bg-[#FEE2E2] border border-[#FCA5A5] rounded-xl space-y-3">
              <div className="font-bold text-[#B91C1C]">Purge All Local Demo Data</div>
              <p className="text-[11px] text-[#B91C1C]/80">Permanently wipe all local products, invoices, stock records, and customers from this device and reload a clean state.</p>
              <button
                type="button"
                onClick={handleClearDemoData}
                className="px-4 py-2 bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Trash2 className="w-4 h-4" /> Delete All Local Data
              </button>
            </div>
          </div>
        )}

        {activeTab === 'sound' && (
          <div className="max-w-2xl space-y-6">
            <h3 className="text-sm font-extrabold text-[#172B4D] uppercase tracking-wider border-b border-[#D8E1EC] pb-2">
              Sensory Audio Cues & Sound Effects
            </h3>

            <div className="p-4 bg-[#F5F9FF] border border-[#D8E1EC] rounded-xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-100 text-[#2563EB] flex items-center justify-center shrink-0">
                    {soundOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                  </div>
                  <div>
                    <div className="font-bold text-[#172B4D]">Audio Feedback & Sound Effects</div>
                    <div className="text-[11px] text-[#64748B]">Synthesized Web Audio API feedback for barcode scans, item additions, and cash chimes.</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const nextState = !soundOn;
                    setSoundEnabled(nextState);
                    setSoundOn(nextState);
                    void handleToggleBillingSetting('soundEnabled', nextState);
                    if (nextState) playBeep();
                    onToast('info', 'Sound Settings', nextState ? 'Audio feedback enabled' : 'Audio muted');
                  }}
                  className={`px-4 py-2 rounded-lg text-xs font-black transition-colors cursor-pointer shrink-0 ${
                    soundOn ? 'bg-[#15803D] text-white shadow-xs' : 'bg-gray-200 text-gray-700'
                  }`}
                >
                  {soundOn ? 'SOUND: ON' : 'SOUND: MUTED'}
                </button>
              </div>

              <div className="pt-3 border-t border-[#D8E1EC]">
                <div className="text-xs font-bold text-[#172B4D] mb-2">Test Audio Cues</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => playBeep()}
                    className="px-3 py-1.5 bg-white hover:bg-[#EFF6FF] text-[#2563EB] border border-[#BFDBFE] rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> Barcode Beep (880Hz)
                  </button>
                  <button
                    type="button"
                    onClick={() => playCashChime()}
                    className="px-3 py-1.5 bg-white hover:bg-[#F0FDF4] text-[#15803D] border border-[#86EFAC] rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> Sale Complete Chime
                  </button>
                  <button
                    type="button"
                    onClick={() => playError()}
                    className="px-3 py-1.5 bg-white hover:bg-[#FEF2F2] text-[#DC2626] border border-[#FCA5A5] rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> Alert / Error Tone
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'ai' && (
          <div className="max-w-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-[#D8E1EC] pb-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#172B4D] uppercase tracking-wider flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-purple-600" /> Google Gemini 2.0 Flash AI Configuration
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Powers the PRO MART POS Chatbot and Purchase Bill Scanner (AI Inwarding) at 100% free cost.
                </p>
              </div>
              <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                geminiApiKey || openaiApiKey ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}>
                {geminiApiKey || openaiApiKey ? 'AI Active' : 'Key Required'}
              </span>
            </div>

            {/* Free Tier Info Banner */}
            <div className="p-4 bg-gradient-to-r from-purple-50/70 to-indigo-50/70 border border-purple-200/80 rounded-xl space-y-2.5">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                  <Key className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-xs text-purple-950 flex items-center gap-1.5">
                    100% Free via Google AI Studio
                  </div>
                  <p className="text-[11px] text-purple-900/80 mt-0.5 leading-relaxed">
                    Google provides 1,500 free requests per day (15 requests/minute). Direct portal link:
                  </p>
                  <a
                    href="https://aistudio.google.com/app/api-keys"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-mono text-purple-700 underline font-bold mt-1 hover:text-purple-900"
                  >
                    https://aistudio.google.com/app/api-keys <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <a
                  href="https://aistudio.google.com/app/api-keys"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 shadow-xs transition-colors"
                >
                  <span>Open API Keys</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Input & Form */}
            <div className="p-4 bg-white border border-[#D8E1EC] rounded-xl space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#172B4D] mb-1.5">
                  Google Gemini API Key
                </label>
                <div className="relative">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    placeholder="AIzaSy..."
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    className="w-full pl-3 pr-20 py-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono text-[#0F172A] focus:outline-none focus:border-purple-600 focus:bg-white transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-slate-400 hover:text-slate-600 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showApiKey ? 'Hide' : 'Show'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#64748B] mt-1.5">
                  Your key is saved directly in your Supabase cloud database and synced across all devices.
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#172B4D]">
                    Bill Scanner AI Provider
                  </label>
                  <div className="inline-flex bg-[#F1F5F9] border border-[#CBD5E1] rounded-lg p-0.5 gap-0.5">
                    <button
                      type="button"
                      onClick={() => setAiProvider('gemini')}
                      className={`px-3 py-1 rounded-md text-xs font-extrabold cursor-pointer ${
                        aiProvider === 'gemini' ? 'bg-[#2563EB] text-white' : 'text-[#475569]'
                      }`}
                    >
                      Google Gemini (Photo & PDF)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiProvider('openai')}
                      className={`px-3 py-1 rounded-md text-xs font-extrabold cursor-pointer ${
                        aiProvider === 'openai' ? 'bg-[#10A37F] text-white' : 'text-[#475569]'
                      }`}
                    >
                      ChatGPT / OpenAI (Photo)
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-bold text-[#172B4D]">
                      OpenAI / ChatGPT API Key (Optional)
                    </label>
                    <a
                      href="https://platform.openai.com/api-keys"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#10A37F] hover:underline"
                    >
                      <span>Get OpenAI API Key</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    placeholder="sk-..."
                    value={openaiKeyInput}
                    onChange={(e) => setOpenaiKeyInput(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#10A37F] focus:bg-white transition-all"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTestGeminiKey}
                    disabled={isTestingAi || !apiKeyInput.trim()}
                    className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isTestingAi ? 'animate-spin' : ''}`} />
                    <span>{isTestingAi ? 'Validating...' : 'Test Connection'}</span>
                  </button>

                  {geminiApiKey && (
                    <button
                      type="button"
                      onClick={async () => {
                        setApiKeyInput('');
                        setGeminiApiKey('');
                        const updated: BillingSettings = { ...billingForm, geminiApiKey: '' };
                        setBillingForm(updated);
                        await saveBillingSettings(updated);
                        onToast('info', 'AI Key Cleared', 'Google Gemini API key removed.');
                      }}
                      className="px-3 py-2 text-rose-600 hover:bg-rose-50 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Clear Key
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void handleSaveGeminiKey();
                  }}
                  className="px-5 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95 transition-all"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Configuration</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'appearance' && (
          <div className="bg-white border border-[#CDD2D6] flex flex-col">
            <div className="px-4 py-3 border-b border-[#CDD2D6] flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[22px] leading-[28px] tracking-[-0.25px] font-semibold text-[#171B1F]">
                Desktop Billing Appearance
              </h3>
              <span className="px-3 py-1 bg-[#E7F6EC] border border-[#15803D] rounded-[6px] text-sm font-medium text-[#171B1F]">
                Active: {billingTheme === 'classic' ? 'Classic Mode' : 'Compact Mode'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_480px] md:divide-x md:divide-[#CDD2D6]">
              {/* Left: Mode Selection + Comparison Ledger Table */}
              <div className="p-4 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
                  <button
                    type="button"
                    onClick={() => {
                      setBillingTheme('classic');
                      onToast('success', 'Classic Theme Active', 'Desktop billing switched to Classic layout.');
                    }}
                    className={`text-left p-4 rounded-[6px] transition-colors cursor-pointer flex flex-col justify-between gap-3 h-full ${
                      billingTheme === 'classic'
                        ? 'border-2 border-[#1F4E8C] bg-[#ECF0FF]'
                        : 'border border-[#CDD2D6] bg-white hover:bg-[#EDEFF0]'
                    }`}
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-lg font-semibold text-[#171B1F]">Classic</span>
                        <span className={`px-2 py-0.5 rounded-[6px] text-sm font-medium ${
                          billingTheme === 'classic'
                            ? 'bg-[#1F4E8C] text-white'
                            : 'bg-[#EDEFF0] border border-[#CDD2D6] text-[#4C555E]'
                        }`}>
                          {billingTheme === 'classic' ? 'Active · Default' : 'Default'}
                        </span>
                      </div>
                      <p className="text-sm text-[#4C555E]">
                        Full 3-pane counter workspace with dedicated left customer/cart strip, center item ledger, and right payment settle panel.
                      </p>
                    </div>
                    <div className="pt-2 border-t border-[#CDD2D6] flex items-center justify-between">
                      <span className={`text-sm font-medium tabular-nums ${billingTheme === 'classic' ? 'text-[#1F4E8C]' : 'text-[#4C555E]'}`}>
                        Best for 1440×900+
                      </span>
                      {billingTheme === 'classic' && <CheckCircle2 className="w-5 h-5 text-[#1F4E8C]" />}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setBillingTheme('compact');
                      onToast('success', 'Compact Theme Active', 'Desktop billing switched to Compact 1366×768 layout.');
                    }}
                    className={`text-left p-4 rounded-[6px] transition-colors cursor-pointer flex flex-col justify-between gap-3 h-full ${
                      billingTheme === 'compact'
                        ? 'border-2 border-[#1F4E8C] bg-[#ECF0FF]'
                        : 'border border-[#CDD2D6] bg-white hover:bg-[#EDEFF0]'
                    }`}
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-lg font-semibold text-[#171B1F]">Compact</span>
                        <span className={`px-2 py-0.5 rounded-[6px] text-sm font-medium tabular-nums ${
                          billingTheme === 'compact'
                            ? 'bg-[#1F4E8C] text-white'
                            : 'bg-[#EDEFF0] border border-[#CDD2D6] text-[#4C555E]'
                        }`}>
                          {billingTheme === 'compact' ? 'Active' : '1366×768'}
                        </span>
                      </div>
                      <p className="text-sm text-[#4C555E]">
                        Tighter row padding, merged customer &amp; payment bar, and maximum vertical space for bill items on smaller laptop displays.
                      </p>
                    </div>
                    <div className="pt-2 border-t border-[#CDD2D6] flex items-center justify-between">
                      <span className={`text-sm font-medium tabular-nums ${billingTheme === 'compact' ? 'text-[#1F4E8C]' : 'text-[#4C555E]'}`}>
                        Best for 1366×768
                      </span>
                      {billingTheme === 'compact' && <CheckCircle2 className="w-5 h-5 text-[#1F4E8C]" />}
                    </div>
                  </button>
                </div>

                {/* Comparison Ledger Table */}
                <div className="border border-[#CDD2D6]">
                  <div className="px-4 py-2 bg-[#EDEFF0] border-b border-[#CDD2D6]">
                    <span className="text-[15px] font-semibold text-[#171B1F]">Layout Density Comparison</span>
                  </div>
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#CDD2D6] bg-white">
                        <th className="px-4 py-2 font-medium text-[#4C555E]">Workspace Attribute</th>
                        <th className="px-4 py-2 font-medium text-[#1F4E8C]">Classic (Default)</th>
                        <th className="px-4 py-2 font-medium text-[#4C555E]">Compact (1366×768)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#CDD2D6]">
                      <tr>
                        <td className="px-4 py-3 text-[#171B1F]">Counter Pane Structure</td>
                        <td className="px-4 py-3 text-[#171B1F]">3-Column (Ledger + Payment Panel)</td>
                        <td className="px-4 py-3 text-[#4C555E]">2-Column (Inline Settle Strip)</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-3 text-[#171B1F]">Visible Bill Rows (No Scroll)</td>
                        <td className="px-4 py-3 text-[#171B1F] tabular-nums">14 rows</td>
                        <td className="px-4 py-3 text-[#4C555E] tabular-nums">18 rows</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-3 text-[#171B1F]">Top Bar &amp; Tabs Height</td>
                        <td className="px-4 py-3 text-[#171B1F] tabular-nums">56px</td>
                        <td className="px-4 py-3 text-[#4C555E] tabular-nums">44px</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-3 text-[#171B1F]">Shortcut Bar Visibility</td>
                        <td className="px-4 py-3 text-[#171B1F]">Always visible at bottom</td>
                        <td className="px-4 py-3 text-[#4C555E]">Auto-collapsed to tooltips</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Right: Live Schematic Preview */}
              <div className="p-4 flex flex-col gap-3 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-lg font-semibold text-[#171B1F]">Counter Layout Preview</span>
                  <span className="px-2 py-0.5 bg-[#ECF0FF] border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#1F4E8C]">
                    {billingTheme === 'classic' ? 'Classic' : 'Compact'}
                  </span>
                </div>
                <div className="border border-[#CDD2D6] bg-[#EDEFF0] p-3 flex flex-col gap-2 h-[340px]">
                  <div className="h-7 bg-white border border-[#CDD2D6] px-2 flex items-center justify-between text-xs font-medium">
                    <span className="text-[#171B1F]">PRO MART POS by WebRajya</span>
                    <span className="text-[#1F4E8C]">Cart 1 · Cart 2</span>
                  </div>
                  <div className="flex-1 grid grid-cols-[1fr_140px] gap-2">
                    <div className="bg-white border border-[#CDD2D6] p-2 flex flex-col gap-2">
                      <div className="h-6 bg-[#ECF0FF] border border-[#1F4E8C] px-2 flex items-center">
                        <span className="text-xs font-medium text-[#1F4E8C]">Search / Scan Barcode [F2]</span>
                      </div>
                      <div className="flex-1 border border-[#CDD2D6] divide-y divide-[#CDD2D6] text-xs">
                        <div className="px-2 py-1 flex justify-between"><span>1. Amul Butter 100g</span><span className="tabular-nums">₹58.00</span></div>
                        <div className="px-2 py-1 flex justify-between"><span>2. Tata Salt 1kg</span><span className="tabular-nums">₹28.00</span></div>
                        <div className="px-2 py-1 flex justify-between"><span>3. Fortune Oil 1L</span><span className="tabular-nums">₹145.00</span></div>
                      </div>
                    </div>
                    <div className="bg-white border border-[#CDD2D6] p-2 flex flex-col justify-between">
                      <div className="flex flex-col gap-1">
                        <span className="text-xs font-medium text-[#4C555E]">Net Total</span>
                        <span className="text-base font-semibold text-[#171B1F] tabular-nums">₹231.00</span>
                      </div>
                      <div className="flex flex-col gap-1 text-xs font-medium">
                        <div className="h-7 bg-[#1F4E8C] text-white rounded-[6px] flex items-center justify-center">Save &amp; Print [F9]</div>
                        <div className="h-7 border border-[#CDD2D6] bg-white rounded-[6px] flex items-center justify-center">Only Save [F7]</div>
                      </div>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-[#4C555E]">
                  Changes apply immediately to this browser terminal without affecting other counters.
                </p>
              </div>
            </div>
          </div>
        )}

        {SHOW_POS_SHORTCUTS_TAB && activeTab === 'shortcuts' && (
          <div className="max-w-4xl space-y-6">
            <div className="flex items-center justify-between border-b border-[#D8E1EC] pb-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#172B4D] uppercase tracking-wider flex items-center gap-2">
                  <Keyboard className="w-4 h-4 text-blue-600" /> POS Hotkeys & Cashier Quick Reference
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Full reference guide for high-speed cashier billing, keyboard hotkeys, and barcode navigation.
                </p>
              </div>
              <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border bg-blue-50 text-blue-700 border-blue-200">
                F2 – F11 Active
              </span>
            </div>

            {/* Quick Summary Banner */}
            <div className="p-4 bg-gradient-to-r from-blue-50/80 to-indigo-50/80 border border-blue-200/80 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Keyboard className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-blue-950">Zero-Mouse Billing Engine</h4>
                  <p className="text-[11px] text-blue-900/80 mt-0.5">
                    Cashiers can complete a full billing transaction in under 5 seconds using only the keyboard and barcode scanner.
                  </p>
                </div>
              </div>
              {typeof window !== 'undefined' && !window.electronAPI?.isElectron && (
                <button
                  type="button"
                  onClick={() => setPendingDesktopDownload('windows')}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 shadow-xs transition-colors cursor-pointer"
                  title="Download PRO MART for Windows (.exe)"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Windows App</span>
                </button>
              )}
            </div>

            {/* Hotkeys Grid */}
            <div className="space-y-3">
              <h4 className="text-xs font-extrabold text-[#172B4D] uppercase tracking-wider">
                Keyboard Hotkeys (F2 to F11)
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {[
                  {
                    key: 'F2',
                    label: 'New Bill',
                    color: 'bg-blue-600 text-white',
                    desc: 'Opens remark prompt / resets billing cart to start a new sale transaction cleanly.'
                  },
                  {
                    key: 'F3',
                    label: '+ Client / Customer',
                    color: 'bg-slate-700 text-white',
                    desc: 'Quickly select an existing customer or register a new client with GSTIN, phone & address.'
                  },
                  {
                    key: 'F4',
                    label: 'Search Product Catalog',
                    color: 'bg-slate-700 text-white',
                    desc: 'Opens full product picker with category filter, search, price & live stock balance.'
                  },
                  {
                    key: 'F6',
                    label: 'Toggle GST Mode',
                    color: 'bg-emerald-600 text-white',
                    desc: 'Instant toggle between GST Tax Invoice (with CGST/SGST/IGST) and Simple Estimate Bill.'
                  },
                  {
                    key: 'F7',
                    label: 'Only Save (No Print)',
                    color: 'bg-emerald-600 text-white',
                    desc: 'Saves invoice to database, reduces product inventory, without opening printer dialog.'
                  },
                  {
                    key: 'F8',
                    label: 'Quick Settle (Cash/UPI)',
                    color: 'bg-emerald-600 text-white',
                    desc: 'Opens instant payment settlement modal with Cash, UPI, Split payment and tender change.'
                  },
                  {
                    key: 'F9',
                    label: 'Save & Print Bill',
                    color: 'bg-amber-500 text-white',
                    desc: 'Saves bill, adjusts stock, and dispatches instant print job to configured thermal/A5 printer.'
                  },
                  {
                    key: 'F10',
                    label: 'Hold / Park Draft',
                    color: 'bg-rose-600 text-white',
                    desc: 'Parks the current bill in memory so you can serve another customer, then resume anytime.'
                  },
                  {
                    key: 'F11',
                    label: 'Clear Bill',
                    color: 'bg-rose-600 text-white',
                    desc: 'Completely empties current items cart after confirmation.'
                  }
                ].map((item) => (
                  <div
                    key={item.key}
                    className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-xl flex items-start gap-3 transition-colors"
                  >
                    <div className={`px-2.5 py-1 rounded-lg text-xs font-black font-mono shadow-xs shrink-0 ${item.color}`}>
                      {item.key}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-xs text-[#0F172A]">{item.label}</div>
                      <div className="text-[11px] text-[#64748B] mt-0.5 leading-relaxed">{item.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Workflow Tips Card */}
            <div className="p-4 bg-white border border-[#D8E1EC] rounded-2xl space-y-3">
              <h4 className="text-xs font-extrabold text-[#172B4D] uppercase tracking-wider flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-amber-500" />
                Barcode Gun & Fast Cashier Pro-Tips
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-[#334155]">
                <div className="p-3 bg-amber-50/50 border border-amber-200/70 rounded-xl space-y-1">
                  <div className="font-bold text-[#0F172A] flex items-center gap-1.5">
                    <span>🔫 Barcode Scanner</span>
                  </div>
                  <p className="text-[11px] text-[#64748B] leading-relaxed">
                    Point & scan any product barcode. The item is automatically added to cart. Scanning again increments quantity by 1.
                  </p>
                </div>

                <div className="p-3 bg-blue-50/50 border border-blue-200/70 rounded-xl space-y-1">
                  <div className="font-bold text-[#0F172A] flex items-center gap-1.5">
                    <span>↵ Enter Key Navigation</span>
                  </div>
                  <p className="text-[11px] text-[#64748B] leading-relaxed">
                    Press Enter after barcode or product selection to jump straight into Qty, Rate, and Discount fields without reaching for the mouse.
                  </p>
                </div>

                <div className="p-3 bg-emerald-50/50 border border-emerald-200/70 rounded-xl space-y-1">
                  <div className="font-bold text-[#0F172A] flex items-center gap-1.5">
                    <span>⚡ Instant Settlement</span>
                  </div>
                  <p className="text-[11px] text-[#64748B] leading-relaxed">
                    Press <span className="font-bold text-emerald-700">F8</span> then press Enter to immediately confirm cash payment, or press <span className="font-bold text-amber-700">F9</span> to instantly print.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Secondary Bottom Return Button */}
      <div className="flex justify-start pt-1">
        <button
          type="button"
          onClick={() => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            setActiveTab(null);
          }}
          className="flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-[#F8FAFC] border border-[#D8E1EC] text-[#475569] hover:text-[#172B4D] rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs active:scale-95"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Settings Menu</span>
        </button>
      </div>
    </div>
  )}

  {/* PWA / Windows App Installation Modal */}
      <PwaInstallModal
        isOpen={isInstallModalOpen}
        onClose={() => setIsInstallModalOpen(false)}
        onInstall={promptInstall}
        hasNativePrompt={hasNativePrompt}
        isInstalled={isInstalled}
        isIos={isIos}
        initialTab={installModalTab}
      />

      {/* Barcode & Serial Label Sticker Modal */}
      <BarcodeGeneratorModal
        isOpen={isBarcodeModalOpen}
        onClose={() => setIsBarcodeModalOpen(false)}
        products={products}
        shopProfile={shopProfile}
        onToast={onToast}
      />

      {/* Set / Change Admin PIN Modal */}
      <Modal
        isOpen={isSetPinModalOpen}
        onClose={() => setIsSetPinModalOpen(false)}
        title={billingForm.adminPinHash ? 'Change Admin PIN' : 'Set Admin PIN'}
        subtitle="Protects Products, Stock, and Settings every time they are opened"
        maxWidth="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setPinFormError('');
            if (billingForm.adminPinHash) {
              if (!currentPinInput.trim()) {
                setPinFormError('Please enter your current PIN.');
                return;
              }
              const currentHash = await hashPassword(currentPinInput.trim());
              if (!constantTimeEqual(currentHash.toLowerCase(), billingForm.adminPinHash.toLowerCase())) {
                setPinFormError('Current PIN is incorrect.');
                return;
              }
            }
            const cleanNew = newPinInput.trim();
            if (!/^\d{4,6}$/.test(cleanNew)) {
              setPinFormError('PIN must be 4 to 6 digits (numbers only).');
              return;
            }
            if (cleanNew !== confirmPinInput.trim()) {
              setPinFormError('New PIN and Confirm PIN do not match.');
              return;
            }
            const newHash = await hashPassword(cleanNew);
            const updated: BillingSettings = {
              ...billingForm,
              adminPinHash: newHash,
              pinLockEnabled: true
            };
            setBillingForm(updated);
            await saveBillingSettings(updated);
            setIsSetPinModalOpen(false);
            onToast('success', 'PIN Saved & Enabled', 'Products, Stock, and Settings are now PIN protected.');
          }}
          className="space-y-3.5 font-sans text-[#172B4D]"
        >
          {billingForm.adminPinHash && (
            <div>
              <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
                Current PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                maxLength={6}
                value={currentPinInput}
                onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-center font-mono font-black tracking-[0.35em] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
              New PIN (4–6 Digits)
            </label>
            <input
              type="password"
              inputMode="numeric"
              autoFocus={!billingForm.adminPinHash}
              maxLength={6}
              value={newPinInput}
              onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-center font-mono font-black tracking-[0.35em] focus:border-[#2563EB] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
              Confirm New PIN
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={confirmPinInput}
              onChange={(e) => setConfirmPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-center font-mono font-black tracking-[0.35em] focus:border-[#2563EB] focus:outline-none"
            />
          </div>
          {pinFormError && (
            <p className="text-xs font-bold text-[#DC2626]">{pinFormError}</p>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setIsSetPinModalOpen(false)}
              className="px-4 py-2 rounded-lg text-xs font-bold text-[#475569] bg-slate-100 hover:bg-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-extrabold text-white bg-[#2563EB] hover:bg-[#1D4ED8] cursor-pointer"
            >
              Save & Enable PIN
            </button>
          </div>
        </form>
      </Modal>

      {/* Verify Current PIN before Disabling PIN Lock */}
      <PinUnlockModal
        isOpen={pendingPinDisable}
        title="Disable PIN Lock"
        subtitle="Enter your current PIN to turn off PIN protection"
        expectedPinHash={billingForm.adminPinHash || ''}
        onClose={() => setPendingPinDisable(false)}
        onSuccess={() => {
          setPendingPinDisable(false);
          handleToggleBillingSetting('pinLockEnabled', false);
        }}
      />

      {/* PIN Gate (0000) for Secret Master Data Export & Import */}
      <PinUnlockModal
        isOpen={pendingMasterAction !== null}
        title="PIN Authorization Required"
        subtitle="Master database export & import requires the secret PIN"
        description="Enter the 4-digit PIN to export or import full master data."
        inputLabel="PIN"
        maxLength={10}
        expectedPinHash={SECRET_PIN_0000_HASH}
        onClose={() => setPendingMasterAction(null)}
        onSuccess={() => {
          const act = pendingMasterAction;
          setPendingMasterAction(null);
          if (act) {
            void executeMasterAction(act);
          }
        }}
      />

      {/* PIN Gate (0000) for Secret Deleted Sales Archive */}
      <PinUnlockModal
        isOpen={pendingDeletedSalesPin}
        title="PIN Authorization Required"
        subtitle="Enter PIN to open Deleted Sales Archive"
        description="Enter the 4-digit PIN to view and export deleted sales from Supabase."
        inputLabel="PIN"
        maxLength={10}
        expectedPinHash={SECRET_PIN_0000_HASH}
        onClose={() => setPendingDeletedSalesPin(false)}
        onSuccess={() => {
          setPendingDeletedSalesPin(false);
          void handleOpenDeletedSalesArchive();
        }}
      />

      <DesktopDownloadGateModal
        target={pendingDesktopDownload}
        onClose={() => setPendingDesktopDownload(null)}
      />

      {/* Secret Deleted Sales Archive Modal */}
      <Modal
        isOpen={isDeletedSalesOpen}
        onClose={() => setIsDeletedSalesOpen(false)}
        title="Deleted Sales Archive (Supabase)"
        subtitle="Bills removed from Sales & counter reports remain preserved here in Supabase"
        maxWidth="4xl"
      >
        <div className="space-y-4">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FCA5A5]">
              <div className="text-[11px] font-semibold text-[#991B1B]">Deleted Bills</div>
              <div className="text-lg font-bold text-[#7F1D1D] tabular-nums">{filteredDeletedInvoices.length}</div>
            </div>
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#CDD2D6]">
              <div className="text-[11px] font-semibold text-[#4C555E]">Total Amount</div>
              <div className="text-lg font-bold text-[#171B1F] tabular-nums">
                ₹{filteredDeletedInvoices.reduce((s, i) => s + (i.netPayable || 0), 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#E7F6EC] border border-[#15803D]/30">
              <div className="text-[11px] font-semibold text-[#15803D]">Cash</div>
              <div className="text-lg font-bold text-[#171B1F] tabular-nums">
                ₹{filteredDeletedInvoices.filter((i) => i.paymentMode === 'cash').reduce((s, i) => s + (i.netPayable || 0), 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#ECF0FF] border border-[#1F4E8C]/30">
              <div className="text-[11px] font-semibold text-[#1F4E8C]">UPI / Other</div>
              <div className="text-lg font-bold text-[#171B1F] tabular-nums">
                ₹{filteredDeletedInvoices.filter((i) => i.paymentMode !== 'cash').reduce((s, i) => s + (i.netPayable || 0), 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={deletedSalesSearch}
              onChange={(e) => setDeletedSalesSearch(e.target.value)}
              placeholder="Search bill #, customer, mobile..."
              className="flex-1 min-w-[180px] h-9 px-3 bg-white border border-[#CDD2D6] rounded-lg text-xs text-[#171B1F] focus:outline-none focus:border-[#1F4E8C]"
            />
            <input
              type="date"
              value={deletedDateFrom}
              onChange={(e) => setDeletedDateFrom(e.target.value)}
              className="h-9 px-2.5 bg-white border border-[#CDD2D6] rounded-lg text-xs text-[#171B1F]"
            />
            <span className="text-xs text-[#4C555E]">to</span>
            <input
              type="date"
              value={deletedDateTo}
              onChange={(e) => setDeletedDateTo(e.target.value)}
              className="h-9 px-2.5 bg-white border border-[#CDD2D6] rounded-lg text-xs text-[#171B1F]"
            />
            <button
              type="button"
              onClick={() => { void handleOpenDeletedSalesArchive(); }}
              disabled={isLoadingDeletedSales}
              className="h-9 px-3 bg-white hover:bg-[#EDEFF0] border border-[#CDD2D6] rounded-lg text-xs font-semibold text-[#171B1F] cursor-pointer"
            >
              {isLoadingDeletedSales ? 'Loading...' : 'Refresh'}
            </button>
            <button
              type="button"
              onClick={handleExportDeletedSalesCsv}
              disabled={filteredDeletedInvoices.length === 0}
              className="h-9 px-3 bg-[#1F4E8C] hover:bg-[#163B6B] disabled:opacity-50 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>

          {/* Table */}
          <div className="border border-[#CDD2D6] rounded-lg overflow-auto max-h-[52vh]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#EDEFF0] text-[#4C555E] sticky top-0">
                <tr>
                  <th className="p-2.5 font-semibold border-b border-[#CDD2D6]">Bill #</th>
                  <th className="p-2.5 font-semibold border-b border-[#CDD2D6]">Bill Date</th>
                  <th className="p-2.5 font-semibold border-b border-[#CDD2D6]">Deleted At</th>
                  <th className="p-2.5 font-semibold border-b border-[#CDD2D6]">Customer</th>
                  <th className="p-2.5 font-semibold border-b border-[#CDD2D6] text-center">Items</th>
                  <th className="p-2.5 font-semibold border-b border-[#CDD2D6]">Mode</th>
                  <th className="p-2.5 font-semibold border-b border-[#CDD2D6] text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] bg-white">
                {isLoadingDeletedSales ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-[#4C555E]">Loading deleted sales from Supabase...</td>
                  </tr>
                ) : filteredDeletedInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-[#4C555E]">No deleted sales found.</td>
                  </tr>
                ) : (
                  filteredDeletedInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-[#F8FAFC]">
                      <td className="p-2.5 font-semibold text-[#991B1B]">{inv.invoiceNumber}</td>
                      <td className="p-2.5 tabular-nums">{inv.date}</td>
                      <td className="p-2.5 tabular-nums text-[#4C555E]">
                        {inv.deletedAt ? new Date(inv.deletedAt).toLocaleString('en-IN') : '—'}
                      </td>
                      <td className="p-2.5">
                        <div className="font-medium text-[#171B1F]">{inv.customerName || 'Cash Customer'}</div>
                        {inv.customerMobile && <div className="text-[11px] text-[#4C555E]">{inv.customerMobile}</div>}
                      </td>
                      <td className="p-2.5 text-center tabular-nums">{inv.items?.length || 0}</td>
                      <td className="p-2.5 uppercase font-medium">{inv.paymentMode}</td>
                      <td className="p-2.5 text-right font-bold tabular-nums">₹{inv.netPayable.toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </Modal>

      {/* Change Admin Login Password Modal */}
      <Modal
        isOpen={isAdminPwdModalOpen}
        onClose={() => setIsAdminPwdModalOpen(false)}
        title="Change Admin Password"
        subtitle="Updates the Admin sign-in password across all connected devices"
        maxWidth="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setAdminPwdError('');
            const cur = currentAdminPwd.trim();
            const nxt = newAdminPwd.trim();
            const conf = confirmAdminPwd.trim();
            if (!cur) {
              setAdminPwdError('Please enter your current Admin password.');
              return;
            }
            const curHash = await hashPassword(cur);
            const expectedCurHash = (
              billingForm.adminPasswordHash ||
              '0c97ca9ae7626bacd5c02bf1b64715c1f8f5018828fc3ff7c2186cc4a3848283'
            ).toLowerCase();
            if (!constantTimeEqual(curHash.toLowerCase(), expectedCurHash)) {
              setAdminPwdError('Current Admin password is incorrect.');
              return;
            }
            if (nxt.length < 4) {
              setAdminPwdError('New password must be at least 4 characters.');
              return;
            }
            if (nxt !== conf) {
              setAdminPwdError('New password and Confirm password do not match.');
              return;
            }
            const newHash = await hashPassword(nxt);
            const updated: BillingSettings = {
              ...billingForm,
              adminPasswordHash: newHash,
            };
            setBillingForm(updated);
            await saveBillingSettings(updated);

            // Also keep any 'admin' row in staff_users in sync if present
            const client = getSupabaseClient();
            if (client) {
              void Promise.resolve(
                client
                  .from('staff_users')
                  .update({ password_hash: newHash, updated_at: new Date().toISOString() })
                  .ilike('name', 'admin')
              ).catch(() => {});
            }

            setIsAdminPwdModalOpen(false);
            onToast('success', 'Admin Password Updated', 'New Admin login password saved and synced.');
          }}
          className="space-y-3.5 font-sans text-[#172B4D]"
        >
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
              Current Admin Password
            </label>
            <input
              type="password"
              autoFocus
              value={currentAdminPwd}
              onChange={(e) => setCurrentAdminPwd(e.target.value)}
              placeholder="Enter current password"
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg font-mono text-sm focus:border-[#7C3AED] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
              New Admin Password
            </label>
            <input
              type="password"
              value={newAdminPwd}
              onChange={(e) => setNewAdminPwd(e.target.value)}
              placeholder="Minimum 4 characters"
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg font-mono text-sm focus:border-[#7C3AED] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
              Confirm New Password
            </label>
            <input
              type="password"
              value={confirmAdminPwd}
              onChange={(e) => setConfirmAdminPwd(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg font-mono text-sm focus:border-[#7C3AED] focus:outline-none"
            />
          </div>
          {adminPwdError && (
            <p className="text-xs font-bold text-[#DC2626]">{adminPwdError}</p>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setIsAdminPwdModalOpen(false)}
              className="px-4 py-2 rounded-lg text-xs font-bold text-[#475569] bg-slate-100 hover:bg-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-extrabold text-white bg-[#7C3AED] hover:bg-[#6D28D9] cursor-pointer"
            >
              Save New Password
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

