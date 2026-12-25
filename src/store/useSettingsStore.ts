import { create } from 'zustand';
import { ShopProfile, PrintSettings, BillingSettings, SupabaseConfig } from '../types';
import { db, DEFAULT_SHOP_PROFILE, DEFAULT_PRINT_SETTINGS, DEFAULT_BILLING_SETTINGS, DEFAULT_SUPABASE_CONFIG } from '../lib/db';
import { resetSupabaseClient, testSupabaseConnection, getSupabaseClient } from '../lib/supabase';
import { useBillingStore } from './useBillingStore';
import { usePurchaseStore } from './usePurchaseStore';
import { setSoundEnabled } from '../utils/audio';

function applyRuntimeSettingsFromBilling(b: BillingSettings) {
  useBillingStore.setState((prev) => ({
    restrictZeroStockBilling: b.restrictZeroStockBilling === true,
    defaultInvoiceType: b.defaultInvoiceType || 'simple',
    invoiceType: prev.items.length === 0 ? (b.defaultInvoiceType || 'simple') : prev.invoiceType,
  }));

  const purchaseState = usePurchaseStore.getState();
  if (b.geminiApiKey !== undefined && b.geminiApiKey.trim()) {
    purchaseState.setGeminiApiKey(b.geminiApiKey);
  }
  if (b.openaiApiKey !== undefined && b.openaiApiKey.trim()) {
    purchaseState.setOpenaiApiKey(b.openaiApiKey);
  }
  if (b.aiProvider === 'gemini' || b.aiProvider === 'openai') {
    purchaseState.setAiProvider(b.aiProvider);
  }
  if (b.chatGptUrl && typeof window !== 'undefined') {
    try {
      localStorage.setItem('webrajya_chatgpt_project_url', b.chatGptUrl);
    } catch {}
  }
  if (typeof b.soundEnabled === 'boolean') {
    setSoundEnabled(b.soundEnabled);
  }
}

interface SettingsState {
  shopProfile: ShopProfile;
  printSettings: PrintSettings;
  billingSettings: BillingSettings;
  supabaseConfig: SupabaseConfig;
  isLoading: boolean;
  isTestingConnection: boolean;
  connectionStatus: { success: boolean; message: string } | null;

  loadSettings: () => Promise<void>;
  saveShopProfile: (profile: ShopProfile) => Promise<void>;
  savePrintSettings: (settings: PrintSettings) => Promise<void>;
  saveBillingSettings: (settings: BillingSettings) => Promise<void>;
  saveSupabaseConfig: (config: SupabaseConfig) => Promise<void>;
  testConnection: (url: string, key: string) => Promise<{ success: boolean; message: string }>;
  resetToDefaults: () => Promise<void>;
  exportBackupJSON: () => Promise<string>;
  importBackupJSON: (jsonString: string) => Promise<{ success: boolean; message: string }>;
  clearAllDemoData: () => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  shopProfile: DEFAULT_SHOP_PROFILE,
  printSettings: DEFAULT_PRINT_SETTINGS,
  billingSettings: DEFAULT_BILLING_SETTINGS,
  supabaseConfig: DEFAULT_SUPABASE_CONFIG,
  isLoading: false,
  isTestingConnection: false,
  connectionStatus: null,

  loadSettings: async () => {
    try {
      // Load from Dexie IndexedDB (test fallback)
      const shopRec = await db.keyValueSettings.get('shopProfile');
      const printRec = await db.keyValueSettings.get('printSettings');
      const billingRec = await db.keyValueSettings.get('billingSettings');
      const supaRec = await db.keyValueSettings.get('supabaseConfig');

      let currentShop = shopRec ? shopRec.value : DEFAULT_SHOP_PROFILE;
      if (!shopRec) {
        currentShop = DEFAULT_SHOP_PROFILE;
        await db.keyValueSettings.put({ key: 'shopProfile', value: DEFAULT_SHOP_PROFILE });
      }

      const currentPrint = printRec ? { ...DEFAULT_PRINT_SETTINGS, ...printRec.value } : DEFAULT_PRINT_SETTINGS;
      const currentBilling = {
        ...DEFAULT_BILLING_SETTINGS,
        ...(billingRec ? billingRec.value : {})
      };

      set({
        shopProfile: currentShop,
        printSettings: currentPrint,
        billingSettings: currentBilling,
        supabaseConfig: supaRec ? supaRec.value : DEFAULT_SUPABASE_CONFIG,
        isLoading: false
      });
      applyRuntimeSettingsFromBilling(currentBilling);

      // 3. Non-blocking Cloud Sync: Fetch Shop Profile from Supabase
      const client = getSupabaseClient();
      if (client) {
        try {
          const { data: remoteData } = await client
            .from('store_settings')
            .select('*')
            .limit(1)
            .maybeSingle();

          if (remoteData && remoteData.store_name) {
            const remoteShop: ShopProfile = {
              shopName: remoteData.store_name,
              tagline: remoteData.tagline || '',
              address: remoteData.address || '',
              phone: remoteData.phone || '',
              email: remoteData.email || '',
              gstin: remoteData.gstin || '',
              state: remoteData.state_name !== undefined && remoteData.state_name !== null ? remoteData.state_name : (currentShop.state ?? ''),
              pincode: remoteData.pincode || '',
              bankName: remoteData.bank_name || '',
              accountNo: remoteData.account_no || '',
              ifscCode: remoteData.ifsc_code || '',
              upiId: remoteData.upi_id || '',
              invoicePrefix: remoteData.invoice_prefix || 'INV-',
              termsAndConditions: remoteData.terms_and_conditions || currentShop.termsAndConditions
            };
            await db.keyValueSettings.put({ key: 'shopProfile', value: remoteShop });
            set({ shopProfile: remoteShop });
          }

          if (remoteData?.print_settings && Object.keys(remoteData.print_settings).length > 0) {
            const remotePrint: PrintSettings = { ...DEFAULT_PRINT_SETTINGS, ...remoteData.print_settings };
            await db.keyValueSettings.put({ key: 'printSettings', value: remotePrint });
            set({ printSettings: remotePrint });
            if (typeof window !== 'undefined' && remotePrint.labelConfig) {
              try {
                if (remotePrint.labelConfig.layout) {
                  localStorage.setItem('webrajya_label_layout', String(remotePrint.labelConfig.layout));
                }
                if (remotePrint.labelConfig.calibration) {
                  localStorage.setItem('webrajya_label_calibration', JSON.stringify(remotePrint.labelConfig.calibration));
                }
                if (remotePrint.labelConfig.contentPrefs) {
                  localStorage.setItem('webrajya_label_content_prefs', JSON.stringify(remotePrint.labelConfig.contentPrefs));
                }
              } catch {}
            }
          }

          if (remoteData?.billing_settings && Object.keys(remoteData.billing_settings).length > 0) {
            const remoteBilling: BillingSettings = { ...DEFAULT_BILLING_SETTINGS, ...remoteData.billing_settings };
            const { geminiApiKey: _g, openaiApiKey: _o, ...localOnlyBilling } = remoteBilling;
            await db.keyValueSettings.put({ key: 'billingSettings', value: localOnlyBilling });
            set({ billingSettings: remoteBilling });
            applyRuntimeSettingsFromBilling(remoteBilling);
          }
        } catch (_) {}
      }
    } catch (err) {
      set({ isLoading: false });
    }
  },

  saveShopProfile: async (shopProfile) => {
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('webrajya_settings_updated', { detail: shopProfile }));
      } catch (_) {}
    }
    await db.keyValueSettings.put({ key: 'shopProfile', value: shopProfile });
    set({ shopProfile });

    // Cloud sync to Supabase store_settings table
    const client = getSupabaseClient();
    if (client) {
      try {
        const payload = {
          store_name: shopProfile.shopName,
          tagline: shopProfile.tagline || '',
          address: shopProfile.address || '',
          phone: shopProfile.phone || '',
          email: shopProfile.email || '',
          gstin: shopProfile.gstin || '',
          state_name: shopProfile.state || '',
          state_code: shopProfile.state ? (shopProfile.state.match(/\((\d+)\)/)?.[1] || '23') : '23',
          pincode: shopProfile.pincode || '',
          bank_name: shopProfile.bankName || '',
          account_no: shopProfile.accountNo || '',
          ifsc_code: shopProfile.ifscCode || '',
          upi_id: shopProfile.upiId || '',
          invoice_prefix: shopProfile.invoicePrefix || 'INV-',
          terms_and_conditions: shopProfile.termsAndConditions || '',
          updated_at: new Date().toISOString()
        };
        const { data: existing } = await client.from('store_settings').select('id').limit(1).maybeSingle();
        if (existing?.id) {
          await client.from('store_settings').update(payload).eq('id', existing.id);
        } else {
          await client.from('store_settings').insert(payload);
        }
      } catch (e) {
        console.warn('[useSettingsStore] Cloud store_settings sync note:', e);
      }
    }
  },

  savePrintSettings: async (printSettings) => {
    const existingLocal = get().printSettings;
    const mergedLocal: PrintSettings = {
      ...printSettings,
      labelConfig: printSettings.labelConfig ?? existingLocal.labelConfig,
    };
    await db.keyValueSettings.put({ key: 'printSettings', value: mergedLocal });
    set({ printSettings: mergedLocal });

    const client = getSupabaseClient();
    if (client) {
      try {
        const { data: existing } = await client.from('store_settings').select('id, print_settings').limit(1).maybeSingle();
        const mergedPrint = {
          ...(existing?.print_settings || {}),
          ...mergedLocal,
          labelConfig: mergedLocal.labelConfig ?? existing?.print_settings?.labelConfig,
        };
        const payload = { print_settings: mergedPrint, updated_at: new Date().toISOString() };
        if (existing?.id) {
          await client.from('store_settings').update(payload).eq('id', existing.id);
        } else {
          await client.from('store_settings').insert(payload);
        }
      } catch (e) {
        console.warn('[useSettingsStore] Cloud print_settings sync note:', e);
      }
    }
  },

  saveBillingSettings: async (billingSettings) => {
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('webrajya_billing_settings_updated', { detail: billingSettings }));
      } catch (_) {}
    }
    // Strip API keys before writing local browser IndexedDB; keys live in Supabase only
    const { geminiApiKey: _g, openaiApiKey: _o, ...localOnlyBilling } = billingSettings;
    await db.keyValueSettings.put({ key: 'billingSettings', value: localOnlyBilling });
    set({ billingSettings });
    useBillingStore.setState((prev) => ({
      restrictZeroStockBilling: billingSettings.restrictZeroStockBilling === true,
      defaultInvoiceType: billingSettings.defaultInvoiceType || 'simple',
      invoiceType: prev.items.length === 0 ? (billingSettings.defaultInvoiceType || 'simple') : prev.invoiceType
    }));

    const client = getSupabaseClient();
    const hasAiKeys = Boolean(billingSettings.geminiApiKey?.trim() || billingSettings.openaiApiKey?.trim());
    if (!client) {
      if (hasAiKeys) {
        throw new Error('Supabase is not connected. Cannot save AI API keys directly to Supabase.');
      }
      return;
    }

    const { data: existing, error: selErr } = await client.from('store_settings').select('id, billing_settings').limit(1).maybeSingle();
    if (selErr) throw selErr;
    const prevBilling = (existing?.billing_settings && typeof existing.billing_settings === 'object')
      ? existing.billing_settings
      : {};
    const mergedBillingSettings: Record<string, unknown> = {
      ...billingSettings,
      ...(Array.isArray(prevBilling.customCategories) ? { customCategories: prevBilling.customCategories } : {}),
      ...(Array.isArray(prevBilling.hiddenCategories) ? { hiddenCategories: prevBilling.hiddenCategories } : {}),
    };
    const payload = { billing_settings: mergedBillingSettings, updated_at: new Date().toISOString() };
    if (existing?.id) {
      const { error: updErr } = await client.from('store_settings').update(payload).eq('id', existing.id);
      if (updErr) throw updErr;
    } else {
      const { error: insErr } = await client.from('store_settings').insert(payload);
      if (insErr) throw insErr;
    }
  },

  saveSupabaseConfig: async (supabaseConfig) => {
    await db.keyValueSettings.put({ key: 'supabaseConfig', value: supabaseConfig });
    resetSupabaseClient();
    set({ supabaseConfig });
  },

  testConnection: async (url, key) => {
    set({ isTestingConnection: true, connectionStatus: null });
    const result = await testSupabaseConnection(url, key);
    set({ isTestingConnection: false, connectionStatus: result });
    return result;
  },

  resetToDefaults: async () => {
    await db.keyValueSettings.put({ key: 'shopProfile', value: DEFAULT_SHOP_PROFILE });
    await db.keyValueSettings.put({ key: 'printSettings', value: DEFAULT_PRINT_SETTINGS });
    await db.keyValueSettings.put({ key: 'billingSettings', value: DEFAULT_BILLING_SETTINGS });
    await db.keyValueSettings.put({ key: 'supabaseConfig', value: DEFAULT_SUPABASE_CONFIG });
    resetSupabaseClient();
    set({
      shopProfile: DEFAULT_SHOP_PROFILE,
      printSettings: DEFAULT_PRINT_SETTINGS,
      billingSettings: DEFAULT_BILLING_SETTINGS,
      supabaseConfig: DEFAULT_SUPABASE_CONFIG
    });
  },

  exportBackupJSON: async () => {
    const products = await db.products.toArray();
    const invoices = await db.invoices.toArray();
    const stockMovements = await db.stockMovements.toArray();
    const customers = await db.customers.toArray();
    const suppliers = await db.suppliers.toArray();
    const purchaseInvoices = await db.purchaseInvoices.toArray();
    const settings = await db.keyValueSettings.toArray();

    const data = {
      version: '2.0',
      exportedAt: new Date().toISOString(),
      products,
      invoices,
      stockMovements,
      customers,
      suppliers,
      purchaseInvoices,
      settings
    };

    return JSON.stringify(data, null, 2);
  },

  importBackupJSON: async (jsonString) => {
    try {
      const data = JSON.parse(jsonString);
      if (!data.products || !Array.isArray(data.products)) {
        return { success: false, message: 'Invalid backup file format: missing products catalog.' };
      }

      await db.transaction('rw', [db.products, db.invoices, db.stockMovements, db.customers, db.suppliers, db.purchaseInvoices, db.keyValueSettings], async () => {
        if (data.products?.length) await db.products.bulkPut(data.products);
        if (data.invoices?.length) await db.invoices.bulkPut(data.invoices);
        if (data.stockMovements?.length) await db.stockMovements.bulkPut(data.stockMovements);
        if (data.customers?.length) await db.customers.bulkPut(data.customers);
        if (data.suppliers?.length) await db.suppliers.bulkPut(data.suppliers);
        if (data.purchaseInvoices?.length) await db.purchaseInvoices.bulkPut(data.purchaseInvoices);
        if (data.settings?.length) await db.keyValueSettings.bulkPut(data.settings);
      });

      await get().loadSettings();
      return { 
        success: true, 
        message: `Imported backup successfully! (${data.products.length} products, ${data.invoices?.length || 0} bills, ${data.customers?.length || 0} customers restored).` 
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Failed to import backup.' };
    }
  },

  clearAllDemoData: async () => {
    await db.transaction('rw', [
      db.products, db.invoices, db.drafts, db.stockMovements,
      db.customers, db.suppliers, db.purchaseInvoices, db.auditLogs,
      db.keyValueSettings
    ], async () => {
      await db.products.clear();
      await db.invoices.clear();
      await db.drafts.clear();
      await db.stockMovements.clear();
      await db.customers.clear();
      await db.suppliers.clear();
      await db.purchaseInvoices.clear();
      await db.auditLogs.clear();
      await db.keyValueSettings.delete('activeBillingCart');
    });

    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('webrajya_backup_banner_dismissed', 'true');
      } catch (_) {}
    }
    useBillingStore.getState().clearBill();

    // Wipe remote test rows from Supabase (preserving API keys, credentials, categories & settings!)
    const client = getSupabaseClient();
    if (client) {
      try {
        await client.from('stock_movements').delete().neq('id', 'keep_none');
        await client.from('invoice_items').delete().neq('id', 'keep_none');
        await client.from('invoices').delete().neq('id', 'keep_none');
        await client.from('purchase_invoice_items').delete().neq('id', 'keep_none');
        await client.from('purchase_invoices').delete().neq('id', 'keep_none');
        await client.from('products').delete().neq('id', 'keep_none');
        await client.from('suppliers').delete().neq('id', 'keep_none');
        await client.from('customers').delete().neq('id', 'cust_default_cash');
      } catch (err) {
        console.warn('[clearAllDemoData] Supabase remote cleanup notice:', err);
      }
    }
  }
}));

// Window event listener for in-app reactive settings updates
if (typeof window !== 'undefined') {
  window.addEventListener('webrajya_settings_updated', ((e: CustomEvent) => {
    if (e.detail) {
      useSettingsStore.setState({ shopProfile: e.detail });
    }
  }) as EventListener);

  window.addEventListener('webrajya_billing_settings_updated', ((e: CustomEvent) => {
    if (e.detail) {
      useSettingsStore.setState({ billingSettings: e.detail });
    }
  }) as EventListener);
}
