import type { PrintSettings } from '../types';
import { autoReconnectUsbPrinter, isUsbPrinterConnected } from './usbPrinter';

export const DEFAULT_LOCAL_BRIDGE_URL = 'http://127.0.0.1:9191';

export interface LocalBridgeStatus {
  online: boolean;
  printers: string[];
  platform?: string;
}

/**
 * Check if the local silent print bridge service is running on the counter PC.
 */
export async function checkLocalBridgeHealth(
  bridgeUrl = DEFAULT_LOCAL_BRIDGE_URL
): Promise<LocalBridgeStatus> {
  const cleanUrl = (bridgeUrl || DEFAULT_LOCAL_BRIDGE_URL).replace(/\/+$/, '');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${cleanUrl}/health`, {
      method: 'GET',
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) return { online: false, printers: [] };
    const data = await res.json();
    return {
      online: Boolean(data?.ok),
      printers: Array.isArray(data?.printers) ? data.printers : [],
      platform: data?.platform
    };
  } catch {
    return { online: false, printers: [] };
  }
}

/**
 * Send receipt HTML (or raw ESC/POS base64) to the local silent print bridge.
 */
export async function sendToLocalPrintBridge(params: {
  html: string;
  escposBase64?: string;
  printerName?: string;
  bridgeUrl?: string;
}): Promise<{ success: boolean; error?: string }> {
  const cleanUrl = (params.bridgeUrl || DEFAULT_LOCAL_BRIDGE_URL).replace(/\/+$/, '');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${cleanUrl}/print`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        html: params.html,
        escposBase64: params.escposBase64,
        printerName: params.printerName || undefined
      }),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { success: false, error: errText || `Bridge HTTP ${res.status}` };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Local print bridge unreachable' };
  }
}

/**
 * Ensure any previously paired WebUSB thermal printer is reconnected silently.
 */
export async function ensureSilentPrintersReady(): Promise<{
  usbConnected: boolean;
}> {
  if (isUsbPrinterConnected()) {
    return { usbConnected: true };
  }
  const ok = await autoReconnectUsbPrinter();
  return { usbConnected: ok };
}

/**
 * Try silent printing via Local Print Bridge if enabled/reachable;
 * returns true if handled silently by bridge, false to continue with USB/Electron/Browser print.
 */
export async function tryLocalBridgePrint(
  html: string,
  printSettings?: PrintSettings
): Promise<boolean> {
  const mode = printSettings?.silentPrintMode || 'auto';
  if (mode !== 'auto' && mode !== 'local_bridge') return false;

  const bridgeUrl = printSettings?.localBridgeUrl || DEFAULT_LOCAL_BRIDGE_URL;
  const health = await checkLocalBridgeHealth(bridgeUrl);
  if (!health.online) return false;

  const res = await sendToLocalPrintBridge({
    html,
    printerName: printSettings?.preferredPrinterName,
    bridgeUrl
  });
  return res.success;
}
