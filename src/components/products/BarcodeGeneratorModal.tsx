import React, { useState, useMemo, useRef } from 'react';
import { 
  Printer, X, Tag, Search, Plus, Trash2, CheckCircle2, 
  Settings2, Copy, Sliders, LayoutGrid, Check, ChevronDown, ChevronUp
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { Product, ShopProfile } from '../../types';
import { encodeCode128 } from '../../utils/barcode128';
import { formatCurrency } from '../../utils/formatters';
import { downloadWindowsBridgeInstaller } from '../../utils/printBridgeInstaller';
import { useSettingsStore } from '../../store/useSettingsStore';

export type StickerLayout = 'A4-24' | 'A4-40' | 'Thermal-50x25' | 'Thermal-100x25-2Up';

const LABEL_LAYOUT_STORAGE_KEY = 'webrajya_label_layout';
const LABEL_CALIBRATION_STORAGE_KEY = 'webrajya_label_calibration';
const LABEL_CONTENT_PREFS_KEY = 'webrajya_label_content_prefs';

interface LabelContentPrefs {
  showShopName: boolean;
  showProductName: boolean;
  showMrp: boolean;
  showSalePrice: boolean;
  showCodeText: boolean;
  showUnit: boolean;
  showPkdDate: boolean;
  showExpiry: boolean;
  customExpiry: string;
  showSavings: boolean;
  customFooter: string;
  mrpPrefix: string;
  salePrefix: string;
  titleSize: 'sm' | 'md' | 'lg';
  priceSize: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  barcodeHeightPx: number;
  textAlign: 'left' | 'center' | 'right';
  priceLayout: 'inline' | 'stacked';
  showBorder: boolean;
}

const DEFAULT_LABEL_CONTENT_PREFS: LabelContentPrefs = {
  showShopName: true,
  showProductName: true,
  showMrp: true,
  showSalePrice: true,
  showCodeText: true,
  showUnit: false,
  showPkdDate: false,
  showExpiry: false,
  customExpiry: '',
  showSavings: false,
  customFooter: '',
  mrpPrefix: 'MRP:',
  salePrefix: 'OUR:',
  titleSize: 'md',
  priceSize: 'lg',
  barcodeHeightPx: 24,
  textAlign: 'center',
  priceLayout: 'inline',
  showBorder: false,
};

interface ThermalCalibration {
  labelWidthMm: number;
  labelHeightMm: number;
  columnGapMm: number;
  offsetXmm: number;
  offsetYmm: number;
  boldThermal: boolean;
  rotate90: boolean;
  bridgeUrl: string;
}

const DEFAULT_THERMAL_CALIBRATION: ThermalCalibration = {
  labelWidthMm: 50,
  labelHeightMm: 25,
  columnGapMm: 2,
  offsetXmm: 0,
  offsetYmm: 0,
  boldThermal: true,
  rotate90: false,
  bridgeUrl: 'http://localhost:4646',
};

interface StickerItem {
  product: Product;
  count: number;
  countText?: string;
}

interface BarcodeGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  initialProduct?: Product | null;
  initialMode?: 'single' | 'all';
  shopProfile: ShopProfile;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const BarcodeGeneratorModal: React.FC<BarcodeGeneratorModalProps> = ({
  isOpen,
  onClose,
  products,
  initialProduct,
  initialMode,
  shopProfile,
  onToast
}) => {
  const [selectedLayout, setSelectedLayout] = useState<StickerLayout>(() => {
    try {
      const saved = localStorage.getItem(LABEL_LAYOUT_STORAGE_KEY) as StickerLayout | null;
      if (saved && ['A4-24', 'A4-40', 'Thermal-50x25', 'Thermal-100x25-2Up'].includes(saved)) {
        return saved;
      }
    } catch {}
    return 'Thermal-100x25-2Up';
  });
  const [showCalibration, setShowCalibration] = useState(false);
  const [showStyleSettings, setShowStyleSettings] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [calibration, setCalibration] = useState<ThermalCalibration>(() => {
    try {
      const raw = localStorage.getItem(LABEL_CALIBRATION_STORAGE_KEY);
      if (raw) {
        return { ...DEFAULT_THERMAL_CALIBRATION, ...JSON.parse(raw) };
      }
    } catch {}
    return DEFAULT_THERMAL_CALIBRATION;
  });

  const labelSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueLabelConfigCloudSync = (
    layoutVal: StickerLayout,
    calVal: ThermalCalibration,
    prefsVal: LabelContentPrefs
  ) => {
    if (labelSyncTimerRef.current) clearTimeout(labelSyncTimerRef.current);
    labelSyncTimerRef.current = setTimeout(() => {
      const st = useSettingsStore.getState();
      void st.savePrintSettings({
        ...st.printSettings,
        labelConfig: {
          layout: layoutVal,
          calibration: calVal as unknown as Record<string, unknown>,
          contentPrefs: prefsVal as unknown as Record<string, unknown>,
        },
      }).catch(() => {});
    }, 500);
  };

  const updateCalibration = (patch: Partial<ThermalCalibration>) => {
    setCalibration((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(LABEL_CALIBRATION_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      queueLabelConfigCloudSync(selectedLayout, next, contentPrefs);
      return next;
    });
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [stickerItems, setStickerItems] = useState<StickerItem[]>(() => {
    if (initialProduct) {
      return [{ product: initialProduct, count: 1, countText: '1' }];
    }
    return [];
  });

  const handleSelectLayout = (layout: StickerLayout) => {
    setSelectedLayout(layout);
    try {
      localStorage.setItem(LABEL_LAYOUT_STORAGE_KEY, layout);
    } catch {}
    queueLabelConfigCloudSync(layout, calibration, contentPrefs);
  };

  // Label content & style customization (persisted)
  const [contentPrefs, setContentPrefs] = useState<LabelContentPrefs>(() => {
    try {
      const raw = localStorage.getItem(LABEL_CONTENT_PREFS_KEY);
      if (raw) return { ...DEFAULT_LABEL_CONTENT_PREFS, ...JSON.parse(raw) };
    } catch {}
    return DEFAULT_LABEL_CONTENT_PREFS;
  });

  const updateContentPrefs = (patch: Partial<LabelContentPrefs>) => {
    setContentPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(LABEL_CONTENT_PREFS_KEY, JSON.stringify(next));
      } catch {}
      queueLabelConfigCloudSync(selectedLayout, calibration, next);
      return next;
    });
  };

  const showShopName = contentPrefs.showShopName;
  const showProductName = contentPrefs.showProductName;
  const showMrp = contentPrefs.showMrp;
  const showSalePrice = contentPrefs.showSalePrice;
  const showCodeText = contentPrefs.showCodeText;

  // Sync if initialProduct or modal open state changes (never auto-select all products)
  React.useEffect(() => {
    if (isOpen) {
      if (initialProduct) {
        setStickerItems([{ product: initialProduct, count: 1, countText: '1' }]);
      } else {
        setStickerItems([]);
      }
      setSearchQuery('');
    }
  }, [isOpen, initialProduct]);

  // Product search picker results
  const searchResults = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    if (!term) return [];
    return products
      .filter(p => 
        p.name.toLowerCase().includes(term) ||
        p.sku.toLowerCase().includes(term) ||
        (p.barcode && p.barcode.includes(term))
      )
      .slice(0, 8);
  }, [products, searchQuery]);

  const handleAddProduct = (prod: Product) => {
    setStickerItems(prev => {
      const exists = prev.find(item => item.product.id === prod.id);
      if (exists) {
        const nextCount = exists.count + 1;
        return prev.map(item => 
          item.product.id === prod.id ? { ...item, count: nextCount, countText: String(nextCount) } : item
        );
      }
      return [...prev, { product: prod, count: 1, countText: '1' }];
    });
    setSearchQuery('');
  };

  const handleCountInputChange = (id: string, raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, '');
    setStickerItems(prev =>
      prev.map(item => {
        if (item.product.id !== id) return item;
        if (digitsOnly === '') {
          return { ...item, countText: '', count: 0 };
        }
        const parsed = Math.min(500, parseInt(digitsOnly, 10) || 0);
        return { ...item, countText: String(parsed), count: parsed };
      })
    );
  };

  const handleCountInputBlur = (id: string) => {
    setStickerItems(prev =>
      prev.map(item => {
        if (item.product.id !== id) return item;
        const clamped = Math.max(1, Math.min(500, item.count || 1));
        return { ...item, count: clamped, countText: String(clamped) };
      })
    );
  };

  const handleRemoveItem = (id: string) => {
    setStickerItems(prev => prev.filter(item => item.product.id !== id));
  };

  const totalStickerCount = useMemo(() => {
    return stickerItems.reduce((acc, it) => acc + it.count, 0);
  }, [stickerItems]);

  // Flattened stickers list for preview & printing
  const flatStickers = useMemo(() => {
    const list: Product[] = [];
    stickerItems.forEach(item => {
      for (let i = 0; i < item.count; i++) {
        list.push(item.product);
      }
    });
    return list;
  }, [stickerItems]);

  // Page estimate helper
  const pageEstimate = useMemo(() => {
    if (selectedLayout === 'Thermal-50x25') {
      return `${totalStickerCount} Labels (1-Up Roll)`;
    }
    if (selectedLayout === 'Thermal-100x25-2Up') {
      return `${totalStickerCount} Labels (${Math.ceil(totalStickerCount / 2)} Rows)`;
    }
    const perPage = selectedLayout === 'A4-40' ? 40 : 24;
    const pages = Math.ceil(totalStickerCount / perPage);
    if (pages <= 1) {
      return `${totalStickerCount} Labels (1 Page Sheet)`;
    }
    return `${totalStickerCount} Labels (${pages} Pages)`;
  }, [selectedLayout, totalStickerCount]);

  const buildBplzPayload = (itemsToBuild: StickerItem[] = stickerItems, layoutToUse: StickerLayout = selectedLayout): string => {
    const list: Product[] = [];
    itemsToBuild.forEach((item) => {
      for (let i = 0; i < item.count; i++) list.push(item.product);
    });
    if (list.length === 0) return '';

    const dpmm = 8; // 203 DPI ≈ 8 dots/mm
    const wDots = Math.round(calibration.labelWidthMm * dpmm);
    const gDots = Math.round(calibration.columnGapMm * dpmm);
    const hDots = Math.round(calibration.labelHeightMm * dpmm);
    const xOff = Math.round(calibration.offsetXmm * dpmm);
    const yOff = Math.round(calibration.offsetYmm * dpmm);
    const totalDots = layoutToUse === 'Thermal-100x25-2Up' ? wDots * 2 + gDots : wDots;
    const cmds: string[] = [];
    const step = layoutToUse === 'Thermal-100x25-2Up' ? 2 : 1;

    const titleFontDots = contentPrefs.titleSize === 'sm' ? 15 : contentPrefs.titleSize === 'lg' ? 20 : 17;
    const priceFontDots =
      contentPrefs.priceSize === 'xs'
        ? 15
        : contentPrefs.priceSize === 'sm'
        ? 18
        : contentPrefs.priceSize === 'lg'
        ? 26
        : contentPrefs.priceSize === 'xl'
        ? 32
        : 22;
    const barcodeDots = Math.min(48, Math.max(28, Math.round(contentPrefs.barcodeHeightPx * 1.9)));

    const calcAlignedX = (colLeft: number, text: string, fontDots: number): number => {
      const estWidth = Math.min(wDots - 40, Math.round(text.length * fontDots * 0.56));
      if (contentPrefs.textAlign === 'left') return colLeft + 24;
      if (contentPrefs.textAlign === 'right') return colLeft + Math.max(20, wDots - 24 - estWidth);
      return colLeft + Math.max(20, Math.round((wDots - estWidth) / 2));
    };

    for (let i = 0; i < list.length; i += step) {
      const pair = step === 2 ? [list[i], list[i + 1]].filter(Boolean) : [list[i]];
      let zpl = `^XA\n^PW${totalDots}\n^LL${hDots}\n^MD15\n`;
      pair.forEach((p, colIdx) => {
        const colLeft = colIdx * (wDots + gDots) + xOff;
        let curY = yOff + 10;
        const code = (p.barcode && p.barcode.trim()) || p.sku;
        const cleanTitle = (p.name || '').slice(0, 22).replace(/[\^~]/g, '');
        const unitSuffix = contentPrefs.showUnit && p.unit ? ` (${p.unit})` : '';
        const title = `${cleanTitle}${unitSuffix}`.slice(0, 24);
        const shopText = (shopProfile.shopName || 'WEBRAJYA').slice(0, 24);

        if (contentPrefs.showBorder) {
          zpl += `^FO${colLeft + 6},${yOff + 6}^GB${wDots - 12},${hDots - 12},2^FS\n`;
        }
        if (showShopName) {
          zpl += `^FO${calcAlignedX(colLeft, shopText, 15)},${curY}^A0N,15,15^FD${shopText}^FS\n`;
          curY += 18;
        }
        if (showProductName) {
          zpl += `^FO${calcAlignedX(colLeft, title, titleFontDots)},${curY}^A0N,${titleFontDots},${titleFontDots}^FD${title}^FS\n`;
          curY += titleFontDots + 4;
        }
        const exactModules = encodeCode128(code).totalWidth;
        const estBarcodeW = Math.min(wDots - 40, Math.max(140, exactModules * 2));
        const barcodeX = contentPrefs.textAlign === 'left'
          ? colLeft + 24
          : contentPrefs.textAlign === 'right'
          ? colLeft + Math.max(20, wDots - 24 - estBarcodeW)
          : colLeft + Math.max(20, Math.round((wDots - estBarcodeW) / 2));
        zpl += `^FO${barcodeX},${curY}^BY2,2,${barcodeDots}^BCN,${barcodeDots},${showCodeText ? 'Y' : 'N'},N,N,A^FD${code}^FS\n`;
        curY += barcodeDots + (showCodeText ? 30 : 10);

        const priceParts = [
          showMrp ? `${contentPrefs.mrpPrefix}${p.mrp.toFixed(0)}` : '',
          showSalePrice ? `${contentPrefs.salePrefix}${p.saleRate.toFixed(0)}` : '',
          contentPrefs.showSavings && p.mrp > p.saleRate ? `SAVE:${(p.mrp - p.saleRate).toFixed(0)}` : '',
        ].filter(Boolean);
        if (priceParts.length > 0) {
          const priceLine = priceParts.join('  ');
          zpl += `^FO${calcAlignedX(colLeft, priceLine, priceFontDots)},${curY}^A0N,${priceFontDots},${priceFontDots}^FD${priceLine}^FS\n`;
          curY += priceFontDots + 6;
        }
        const expVal = contentPrefs.customExpiry.trim();
        const metaParts = [
          contentPrefs.showPkdDate ? `PKD:${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: '2-digit' })}` : '',
          contentPrefs.showExpiry && expVal ? `EXP:${expVal}` : '',
          contentPrefs.customFooter.trim() ? contentPrefs.customFooter.trim().slice(0, 20) : '',
        ].filter(Boolean);
        if (metaParts.length > 0) {
          const metaLine = metaParts.join('  ');
          zpl += `^FO${calcAlignedX(colLeft, metaLine, 14)},${curY}^A0N,14,14^FD${metaLine}^FS\n`;
        }
      });
      zpl += `^XZ\n`;
      cmds.push(zpl);
    }
    return cmds.join('');
  };

  const submitFormToBridge = (zpl: string, baseUrl: string): boolean => {
    const win = window.open('', 'tvs_print_win', 'width=360,height=180');
    if (!win) return false;
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = `${baseUrl}/print-form`;
    form.target = 'tvs_print_win';
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'zpl';
    input.value = zpl;
    form.appendChild(input);
    document.body.appendChild(form);
    form.submit();
    document.body.removeChild(form);
    return true;
  };

  const sendViaWebUsb = async (zpl: string, interactive = true): Promise<boolean> => {
    const navUsb = (navigator as unknown as {
      usb?: {
        getDevices: () => Promise<any[]>;
        requestDevice: (opts: { filters: Array<Record<string, number>> }) => Promise<any>;
      };
    }).usb;
    if (!navUsb) {
      if (interactive) {
        const errText = 'WebUSB is not supported in this browser (use Chrome on Android/Desktop, or set a Shop LAN Bridge URL).';
        setBridgeStatus({ type: 'error', text: errText });
        onToast('error', 'WebUSB Unsupported', errText);
      }
      return false;
    }
    try {
      const paired = await navUsb.getDevices().catch(() => []);
      let device = paired.find((d) => /TVS|SNBC|LP|POS|Printer/i.test(`${d.productName || ''} ${d.manufacturerName || ''}`)) || paired[0];
      if (!device) {
        if (!interactive) return false;
        device = await navUsb.requestDevice({ filters: [] });
      }
      if (!device.opened) {
        await device.open();
      }
      if (!device.configuration) {
        await device.selectConfiguration(1);
      }

      const interfaces: any[] = device.configuration?.interfaces || [];
      let claimedIface: any = null;
      let outEndpoint: any = null;

      // Prefer Printer Class (0x07), fallback to any interface with a bulk OUT endpoint
      const ordered = [...interfaces].sort((a, b) => {
        const aIsPrinter = a.alternates?.some((alt: any) => alt.interfaceClass === 7) ? 0 : 1;
        const bIsPrinter = b.alternates?.some((alt: any) => alt.interfaceClass === 7) ? 0 : 1;
        return aIsPrinter - bIsPrinter;
      });

      for (const iface of ordered) {
        const alt = iface.alternates?.find((al: any) => al.endpoints?.some((ep: any) => ep.direction === 'out')) || iface.alternate;
        const ep = alt?.endpoints?.find((e: any) => e.direction === 'out');
        if (ep) {
          await device.claimInterface(iface.interfaceNumber);
          if (alt.alternateSetting !== undefined && alt.alternateSetting !== iface.alternate?.alternateSetting) {
            await device.selectAlternateInterface(iface.interfaceNumber, alt.alternateSetting).catch(() => {});
          }
          claimedIface = iface;
          outEndpoint = ep;
          break;
        }
      }

      if (!outEndpoint || !claimedIface) {
        throw new Error('No USB OUT endpoint found on printer.');
      }

      const bytes = new TextEncoder().encode(zpl);
      const CHUNK_SIZE = 512;
      for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
        const slice = bytes.slice(offset, offset + CHUNK_SIZE);
        await device.transferOut(outEndpoint.endpointNumber, slice);
      }
      await device.releaseInterface(claimedIface.interfaceNumber).catch(() => {});
      await device.close().catch(() => {});
      const msg = `Printed ${totalStickerCount} label(s) via USB OTG / WebUSB.`;
      setBridgeStatus({ type: 'success', text: msg });
      onToast('success', 'USB Printed!', msg);
      return true;
    } catch (err) {
      if (interactive) {
        const isNotFound = err instanceof Error && err.name === 'NotFoundError';
        const errMsg = err instanceof Error ? err.message : 'USB access denied';
        const hint = isNotFound
          ? 'No USB OTG printer detected. On mobile: turn on OTG in Phone Settings, tap "RawBT" for Bluetooth, or set your PC\'s LAN Bridge IP (e.g. http://192.168.1.x:4646).'
          : `WebUSB Error: ${errMsg}. On Android, plug TVS LP 46 via OTG and select it in Chrome; on desktop, use Print Bridge or Shop LAN URL.`;
        setBridgeStatus({ type: 'error', text: hint });
        onToast('error', isNotFound ? 'No USB Printer Found' : 'WebUSB Failed', hint);
      }
      return false;
    }
  };

  const handleWebUsbPrint = async () => {
    const zpl = buildBplzPayload();
    if (!zpl) {
      onToast('info', 'No Stickers', 'Please add at least one product sticker to print.');
      return;
    }
    await sendViaWebUsb(zpl, true);
  };

  const handleRawBtPrint = () => {
    const zpl = buildBplzPayload();
    if (!zpl) {
      onToast('info', 'No Stickers', 'Please add at least one product sticker to print.');
      return;
    }
    const b64 = btoa(unescape(encodeURIComponent(zpl)));
    window.location.href = `rawbt:base64,${b64}`;
  };

  const handleDirectBplzPrint = async () => {
    const zpl = buildBplzPayload();
    if (!zpl) {
      onToast('info', 'No Stickers', 'Please add at least one product sticker to print.');
      return;
    }
    setBridgeStatus(null);
    const cleanBridgeUrl = (calibration.bridgeUrl || 'http://localhost:4646').trim().replace(/\/+$/, '');
    const isAndroid = /Android/i.test(navigator.userAgent);
    const isDefaultLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(cleanBridgeUrl);

    // On Android mobile with USB OTG, prefer native WebUSB first when no LAN Bridge URL is set
    if (isAndroid && isDefaultLocal) {
      const usbOk = await sendViaWebUsb(zpl, true);
      if (usbOk) return;
    }

    const endpoints = isDefaultLocal
      ? ['http://localhost:4646/print-bplz', 'http://127.0.0.1:4646/print-bplz']
      : [`${cleanBridgeUrl}/print-bplz`];

    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ zpl }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          continue;
        }
        const msg = `Sent ${totalStickerCount} label(s) to ${data.printer || 'TVSE LP 46 Dlite'}.`;
        setBridgeStatus({ type: 'success', text: msg });
        onToast('success', 'Printed Directly!', msg);
        return;
      } catch {
        // Fallback to top-level form POST below when Chrome blocks HTTPS -> bridge fetch
      }
    }

    if (submitFormToBridge(zpl, cleanBridgeUrl)) {
      const msg = `Sent ${totalStickerCount} label(s) via popup bridge (${cleanBridgeUrl}).`;
      setBridgeStatus({ type: 'success', text: msg });
      onToast('success', 'Sent to Printer Bridge', msg);
      return;
    }

    const errText = `Popup blocked or bridge offline at ${cleanBridgeUrl}. On Android USB OTG, use "USB Direct"; on laptops, set Shop LAN Bridge URL or run Win Bridge Setup.`;
    setBridgeStatus({ type: 'error', text: errText });
    onToast('error', 'Popup Blocked', errText);
  };

  // Print Barcode Stickers via dedicated print window (reusable helper)
  const executePrint = (
    itemsToPrint: StickerItem[] = stickerItems,
    layoutToUse: StickerLayout = selectedLayout,
    isCalibrationTest = false
  ) => {
    let list: Product[] = [];
    if (isCalibrationTest) {
      const sampleProd: Product = itemsToPrint[0]?.product || {
        id: 'cal_test',
        name: 'TVS LP46 CALIBRATION',
        sku: 'CAL-TEST-01',
        barcode: '8901234567890',
        category: 'TEST',
        mrp: 100,
        purchaseRate: 70,
        saleRate: 90,
        gstRate: 0,
        stockQty: 1,
        unit: 'Pcs',
        lowStockThreshold: 1,
        isActive: true,
        createdAt: '',
        updatedAt: '',
      };
      const testCount = layoutToUse === 'Thermal-100x25-2Up' ? 2 : 1;
      list = Array.from({ length: testCount }, () => sampleProd);
    } else {
      itemsToPrint.forEach(item => {
        for (let i = 0; i < item.count; i++) {
          list.push(item.product);
        }
      });
    }

    if (list.length === 0) {
      onToast('info', 'No Stickers', 'Please add at least one product sticker to print.');
      return;
    }

    const printWin = window.open('', '_blank');
    if (!printWin) {
      onToast('error', 'Popup Blocked', 'Please allow popups to print barcode stickers.');
      return;
    }

    const cal = calibration;
    const total2UpWidthMm = Number((cal.labelWidthMm * 2 + cal.columnGapMm).toFixed(2));
    let pageStyles = '';
    let gridStyles = '';
    let stickerStyles = '';
    let rowStyles = '';

    if (layoutToUse === 'A4-24') {
      // 3 cols x 8 rows on A4 (70mm x 37mm per label)
      pageStyles = `@page { size: A4 portrait; margin: 4mm 5mm; }`;
      gridStyles = `
        display: grid;
        grid-template-columns: repeat(3, 70mm);
        grid-auto-rows: 37mm;
        gap: 0mm 2.5mm;
        width: 210mm;
      `;
      stickerStyles = `
        width: 70mm;
        height: 37mm;
        box-sizing: border-box;
        padding: 2.5mm 3mm;
        page-break-inside: avoid;
      `;
    } else if (layoutToUse === 'A4-40') {
      // 4 cols x 10 rows on A4 (52.5mm x 29.7mm per label)
      pageStyles = `@page { size: A4 portrait; margin: 3mm 4mm; }`;
      gridStyles = `
        display: grid;
        grid-template-columns: repeat(4, 50mm);
        grid-auto-rows: 29.7mm;
        gap: 0mm 2mm;
        width: 210mm;
      `;
      stickerStyles = `
        width: 50mm;
        height: 29.7mm;
        box-sizing: border-box;
        padding: 1.5mm 2mm;
        page-break-inside: avoid;
      `;
    } else if (layoutToUse === 'Thermal-100x25-2Up') {
      // TVS LP 46 Dlite 2-Up Thermal Roll (two calibrated labels per row + center gap)
      if (cal.rotate90) {
        pageStyles = `
          @page { size: ${cal.labelHeightMm}mm ${total2UpWidthMm}mm; margin: 0 !important; }
          html, body { width: ${cal.labelHeightMm}mm; margin: 0 !important; padding: 0 !important; }
        `;
        gridStyles = `display: block; width: ${cal.labelHeightMm}mm;`;
        rowStyles = `
          position: absolute;
          top: 0;
          left: 0;
          display: grid;
          grid-template-columns: ${cal.labelWidthMm}mm ${cal.labelWidthMm}mm;
          column-gap: ${cal.columnGapMm}mm;
          width: ${total2UpWidthMm}mm;
          height: ${cal.labelHeightMm}mm;
          transform-origin: top left;
          transform: translate(${cal.labelHeightMm + cal.offsetXmm}mm, ${cal.offsetYmm}mm) rotate(90deg);
        `;
      } else {
        pageStyles = `
          @page { size: ${total2UpWidthMm}mm ${cal.labelHeightMm}mm; margin: 0 !important; }
          html, body { width: ${total2UpWidthMm}mm; margin: 0 !important; padding: 0 !important; }
        `;
        gridStyles = `display: block; width: ${total2UpWidthMm}mm;`;
        rowStyles = `
          display: grid;
          grid-template-columns: ${cal.labelWidthMm}mm ${cal.labelWidthMm}mm;
          column-gap: ${cal.columnGapMm}mm;
          width: ${total2UpWidthMm}mm;
          height: ${cal.labelHeightMm}mm;
          transform: translate(${cal.offsetXmm}mm, ${cal.offsetYmm}mm);
          page-break-inside: avoid;
          break-inside: avoid;
        `;
      }
      stickerStyles = `
        width: ${cal.labelWidthMm}mm;
        height: ${cal.labelHeightMm}mm;
        box-sizing: border-box;
        padding: 1.2mm 1.8mm;
        page-break-inside: avoid;
        break-inside: avoid;
      `;
    } else {
      // Direct Thermal Roll (50mm x 25mm 1-Up calibrated)
      pageStyles = `
        @page { size: ${cal.labelWidthMm}mm ${cal.labelHeightMm}mm; margin: 0 !important; }
        html, body { width: ${cal.labelWidthMm}mm; margin: 0 !important; padding: 0 !important; }
      `;
      gridStyles = `display: block; width: ${cal.labelWidthMm}mm;`;
      stickerStyles = `
        width: ${cal.labelWidthMm}mm;
        height: ${cal.labelHeightMm}mm;
        box-sizing: border-box;
        padding: 1.2mm 1.8mm;
        transform: translate(${cal.offsetXmm}mm, ${cal.offsetYmm}mm);
        page-break-inside: avoid;
        break-inside: avoid;
      `;
    }

    const renderStickerCard = (prod: Product, extraCardStyle = '') => {
      const barcodeValue = (prod.barcode && prod.barcode.trim()) || prod.sku;
      const encoded = encodeCode128(barcodeValue);
      const svgBars = encoded.bars.map(b => 
        `<rect x="${b.x}" y="0" width="${b.width}" height="32" fill="#000" />`
      ).join('');
      const savingsAmt = Math.max(0, Number((prod.mrp - prod.saleRate).toFixed(2)));
      const todayStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: '2-digit' });
      const metaLine = [
        contentPrefs.showPkdDate ? `PKD: ${todayStr}` : '',
        contentPrefs.showExpiry && contentPrefs.customExpiry.trim() ? `EXP: ${contentPrefs.customExpiry.trim()}` : '',
        contentPrefs.customFooter.trim() ? contentPrefs.customFooter.trim() : '',
      ].filter(Boolean).join(' | ');

      return `
        <div class="sticker-card ${isCalibrationTest ? 'cal-test-border' : ''} ${contentPrefs.showBorder ? 'print-border' : ''}" style="${stickerStyles}${extraCardStyle}">
          ${isCalibrationTest ? `<div class="cal-meta">${cal.labelWidthMm}×${cal.labelHeightMm} Gap:${cal.columnGapMm} X:${cal.offsetXmm} Y:${cal.offsetYmm}</div>` : ''}
          ${showShopName && !isCalibrationTest ? `<div class="store-name">${shopProfile.shopName || 'WEBRAJYA'}</div>` : ''}
          ${showProductName ? `<div class="product-name">${prod.name}${contentPrefs.showUnit && prod.unit ? ` (${prod.unit})` : ''}</div>` : ''}
          
          <div class="barcode-wrapper">
            <svg viewBox="0 0 ${encoded.totalWidth} 32" preserveAspectRatio="none" ${cal.boldThermal ? 'shape-rendering="crispEdges"' : ''} style="width: 100%; height: ${contentPrefs.barcodeHeightPx}px; display: block;">
              ${svgBars}
            </svg>
          </div>

          ${showCodeText ? `<div class="barcode-text font-mono">${barcodeValue}</div>` : ''}

          <div class="price-row ${contentPrefs.priceLayout === 'stacked' ? 'stacked' : ''}">
            ${showMrp ? `<span class="mrp">${contentPrefs.mrpPrefix ? `${contentPrefs.mrpPrefix} ` : ''}₹${prod.mrp.toFixed(2)}</span>` : ''}
            ${showSalePrice ? `<span class="sale">${contentPrefs.salePrefix ? `${contentPrefs.salePrefix} ` : ''}₹${prod.saleRate.toFixed(2)}</span>` : ''}
            ${contentPrefs.showSavings && savingsAmt > 0 ? `<span class="save-badge">Save ₹${savingsAmt.toFixed(0)}</span>` : ''}
          </div>
          ${metaLine ? `<div class="meta-line">${metaLine}</div>` : ''}
        </div>
      `;
    };

    let stickersHtml = '';
    if (layoutToUse === 'Thermal-100x25-2Up') {
      const rows: string[] = [];
      for (let i = 0; i < list.length; i += 2) {
        const isLastRow = i + 2 >= list.length;
        const pageBreakStyle = isLastRow ? '' : 'page-break-after: always; break-after: page;';
        const leftCard = renderStickerCard(list[i]);
        const rightCard = list[i + 1] ? renderStickerCard(list[i + 1]) : '<div></div>';
        if (cal.rotate90) {
          rows.push(
            `<div class="label-row-wrap" style="position: relative; width: ${cal.labelHeightMm}mm; height: ${total2UpWidthMm}mm; page-break-inside: avoid; break-inside: avoid; ${pageBreakStyle}"><div class="label-row" style="${rowStyles}">${leftCard}${rightCard}</div></div>`
          );
        } else {
          rows.push(
            `<div class="label-row" style="${rowStyles}${pageBreakStyle}">${leftCard}${rightCard}</div>`
          );
        }
      }
      stickersHtml = rows.join('');
    } else if (layoutToUse === 'Thermal-50x25') {
      stickersHtml = list.map((prod, idx) => {
        const isLast = idx === list.length - 1;
        return renderStickerCard(prod, isLast ? '' : 'page-break-after: always; break-after: page;');
      }).join('');
    } else {
      stickersHtml = list.map(prod => renderStickerCard(prod)).join('');
    }

    const fullHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Barcode Stickers - WebRajya Invoice</title>
        <style>
          ${pageStyles}
          * { box-sizing: border-box; -webkit-print-color-adjust: exact; margin: 0; padding: 0; }
          body { 
            font-family: system-ui, -apple-system, sans-serif; 
            background: #fff; 
            color: #000;
          }
          .sticker-grid {
            ${gridStyles}
          }
          .sticker-card {
            border: 1px dashed #e2e8f0;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            align-items: ${contentPrefs.textAlign === 'left' ? 'flex-start' : contentPrefs.textAlign === 'right' ? 'flex-end' : 'center'};
            text-align: ${contentPrefs.textAlign};
            overflow: hidden;
            background: #fff;
          }
          .store-name {
            font-size: 8px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            line-height: 1;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            width: 100%;
          }
          .product-name {
            font-size: ${contentPrefs.titleSize === 'sm' ? '7.5px' : contentPrefs.titleSize === 'lg' ? '10.5px' : '9px'};
            font-weight: 700;
            line-height: 1.1;
            max-height: 19px;
            overflow: hidden;
            text-overflow: ellipsis;
            width: 100%;
            margin-top: 1px;
          }
          .barcode-wrapper {
            width: 90%;
            margin: 1.5px auto;
          }
          .barcode-text {
            font-size: 8px;
            font-family: monospace;
            font-weight: 600;
            line-height: 1;
            letter-spacing: 1px;
            width: 100%;
          }
          .price-row {
            display: flex;
            justify-content: ${contentPrefs.textAlign === 'left' ? 'flex-start' : contentPrefs.textAlign === 'right' ? 'flex-end' : 'center'};
            align-items: baseline;
            gap: 5px;
            width: 100%;
            margin-top: 1px;
          }
          .price-row.stacked {
            flex-direction: column;
            align-items: ${contentPrefs.textAlign === 'left' ? 'flex-start' : contentPrefs.textAlign === 'right' ? 'flex-end' : 'center'};
            gap: 0px;
          }
          .mrp {
            font-size: ${
              contentPrefs.priceSize === 'xs'
                ? '7.5px'
                : contentPrefs.priceSize === 'sm'
                ? '8.5px'
                : contentPrefs.priceSize === 'lg'
                ? '11px'
                : contentPrefs.priceSize === 'xl'
                ? '13px'
                : '9.5px'
            };
            font-weight: 800;
            color: #222;
            text-decoration: line-through;
          }
          .sale {
            font-size: ${
              contentPrefs.priceSize === 'xs'
                ? '8px'
                : contentPrefs.priceSize === 'sm'
                ? '9px'
                : contentPrefs.priceSize === 'lg'
                ? '12.5px'
                : contentPrefs.priceSize === 'xl'
                ? '14.5px'
                : '10.5px'
            };
            font-weight: 900;
            color: #000;
          }
          .save-badge {
            font-size: 7px;
            font-weight: 800;
            border: 0.25mm solid #000;
            padding: 0 2px;
          }
          .meta-line {
            font-size: 6.5px;
            font-weight: 700;
            color: #222;
            width: 100%;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .cal-meta {
            font-size: 6.5px;
            font-family: monospace;
            font-weight: 800;
            color: #000;
            line-height: 1;
          }
          @media print {
            .sticker-card {
              border: none !important;
            }
            .sticker-card.print-border,
            .sticker-card.cal-test-border {
              border: 0.3mm solid #000 !important;
            }
          }
        </style>
      </head>
      <body>
        <div class="sticker-grid">
          ${stickersHtml}
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
      </html>
    `;

    printWin.document.open();
    printWin.document.write(fullHtml);
    printWin.document.close();
  };

  const handlePrint = () => {
    const invalidItem = stickerItems.find(
      (it) => it.product.mrp > 0 && it.product.saleRate > it.product.mrp
    );
    if (invalidItem) {
      alert(
        `Legal Metrology Compliance Block:\n"${invalidItem.product.name}" has Selling Rate (₹${invalidItem.product.saleRate}) higher than MRP (₹${invalidItem.product.mrp}). Please fix the price before printing stickers.`
      );
      return;
    }
    executePrint(stickerItems, selectedLayout);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Barcode Sticker & Price Label Generator"
      subtitle="Print ready-to-peel barcode stickers for retail shelves & stationary items"
      maxWidth="5xl"
      fullScreenOnMobile
    >
      <div className="space-y-3 sm:space-y-4 overflow-x-hidden">
        {/* Top Controls: Layout Selector & Print Buttons (Mobile-first, zero horizontal overflow) */}
        <div className="flex flex-col gap-2.5 p-2.5 sm:p-3 bg-[#F5F9FF] border border-[#D8E1EC] rounded-xl">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="text-[11px] sm:text-xs font-extrabold text-[#172B4D] shrink-0">Label Format:</span>
              <div className="grid grid-cols-2 sm:inline-flex bg-white border border-[#D8E1EC] p-0.5 rounded-lg text-[11px] sm:text-xs font-bold shadow-2xs gap-0.5 sm:gap-0">
                <button
                  type="button"
                  onClick={() => handleSelectLayout('Thermal-50x25')}
                  className={`px-2.5 py-1.5 sm:py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 truncate ${
                    selectedLayout === 'Thermal-50x25' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5 shrink-0" /> <span>TVS 1-Up (50×25)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectLayout('Thermal-100x25-2Up')}
                  className={`px-2.5 py-1.5 sm:py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 truncate ${
                    selectedLayout === 'Thermal-100x25-2Up' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5 shrink-0" /> <span>TVS 2-Up (×2)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectLayout('A4-24')}
                  className={`px-2.5 py-1.5 sm:py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 truncate ${
                    selectedLayout === 'A4-24' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" /> <span>A4 - 24 (3×8)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectLayout('A4-40')}
                  className={`px-2.5 py-1.5 sm:py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 truncate ${
                    selectedLayout === 'A4-40' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" /> <span>A4 - 40 (4×10)</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2">
              <span className="text-[11px] sm:text-xs font-mono font-bold text-[#15803D] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200 whitespace-nowrap">
                {pageEstimate}
              </span>
              <button
                type="button"
                onClick={() => setShowCalibration((v) => !v)}
                className={`px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
                  showCalibration
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-white hover:bg-[#F8FAFC] text-[#172B4D] border-[#CBD5E1]'
                }`}
                title="Calibrate TVS LP 46 Dlite width, height, 2-up gap & X/Y offset"
              >
                <Sliders className="w-3.5 h-3.5" /> Calibrate
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
            <button
              type="button"
              onClick={handleDirectBplzPrint}
              disabled={flatStickers.length === 0}
              className="w-full sm:w-auto px-3 sm:px-4 py-2 bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              title="Print directly via USB OTG (Android) or Print Bridge (Desktop)"
            >
              <Printer className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> <span>Direct Print (TVS)</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={flatStickers.length === 0}
              className="w-full sm:w-auto px-3 sm:px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4 shrink-0" /> <span>Print Labels</span>
            </button>
          </div>
        </div>

        {/* TVS LP 46 Dlite Thermal Calibration Panel */}
        {bridgeStatus && (
          <div className={`px-3 py-2 rounded-lg text-xs font-bold border ${
            bridgeStatus.type === 'success'
              ? 'bg-emerald-50 text-[#15803D] border-emerald-200'
              : 'bg-red-50 text-[#DC2626] border-red-200'
          }`}>
            {bridgeStatus.text}
          </div>
        )}
        {showCalibration && (
          <div className="p-3.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-[#92400E] uppercase tracking-wider flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5" /> TVS LP 46 Dlite Calibration ({selectedLayout === 'Thermal-100x25-2Up' ? '2-Up Roll' : selectedLayout === 'Thermal-50x25' ? '1-Up Roll' : selectedLayout})
                </h4>
                <p className="text-[11px] text-[#78350F] mt-0.5">
                  Total row paper width: <strong className="font-mono">{selectedLayout === 'Thermal-100x25-2Up' ? (calibration.labelWidthMm * 2 + calibration.columnGapMm).toFixed(1) : calibration.labelWidthMm.toFixed(1)}mm × {calibration.labelHeightMm.toFixed(1)}mm</strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateCalibration(DEFAULT_THERMAL_CALIBRATION)}
                  className="px-2.5 py-1.5 bg-white hover:bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D] rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  Reset Defaults
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadWindowsBridgeInstaller();
                    onToast('success', 'Windows Bridge Installer Downloaded', 'Double-click WebRajya-Print-Bridge-Setup.bat on your Windows PC.');
                  }}
                  className="px-2.5 py-1.5 bg-[#047857] hover:bg-[#065F46] text-white rounded-lg text-[11px] font-bold cursor-pointer"
                  title="Download 1-click Windows Print Bridge installer (.bat) for client laptops"
                >
                  Win Bridge Setup (.bat)
                </button>
                {!/iPhone|iPad|iPod/i.test(navigator.userAgent) && (
                  <>
                    <button
                      type="button"
                      onClick={handleWebUsbPrint}
                      className="px-2.5 py-1.5 bg-[#0369A1] hover:bg-[#075985] text-white rounded-lg text-[11px] font-bold cursor-pointer"
                      title="Print directly over USB OTG on Android Chrome (no bridge or localhost needed)"
                    >
                      USB Direct (Android OTG)
                    </button>
                    <button
                      type="button"
                      onClick={handleRawBtPrint}
                      className="px-2.5 py-1.5 bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg text-[11px] font-bold cursor-pointer"
                      title="Send BPLZ labels to RawBT app on Android (USB OTG or Bluetooth)"
                    >
                      RawBT (Android)
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const payload = buildBplzPayload();
                    if (!payload) {
                      onToast('info', 'No Stickers', 'Add at least 1 product to generate BPLZ.');
                      return;
                    }
                    const blob = new Blob([payload], { type: 'text/plain;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'tvs-lp46-bplz-labels.prn';
                    a.click();
                    URL.revokeObjectURL(url);
                    onToast('success', 'BPLZ File Downloaded', 'Send tvs-lp46-bplz-labels.prn directly to TVSE LP 46 Dlite.');
                  }}
                  className="px-2.5 py-1.5 bg-[#0F172A] hover:bg-[#1E293B] text-white rounded-lg text-[11px] font-bold cursor-pointer"
                  title="Download raw 203 DPI BPLZ/ZPL file for TVS LP 46 Dlite (bypasses Chrome print scaling)"
                >
                  Download BPLZ (.prn)
                </button>
                <button
                  type="button"
                  onClick={() => executePrint(stickerItems, selectedLayout, true)}
                  className="px-3 py-1.5 bg-[#D97706] hover:bg-[#B45309] text-white rounded-lg text-[11px] font-extrabold flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print 1-Row Test
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-[#78350F] mb-0.5">Label Width (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min="25"
                  max="100"
                  value={calibration.labelWidthMm}
                  onChange={(e) => updateCalibration({ labelWidthMm: Math.max(25, Number(e.target.value) || 50) })}
                  className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-[#FCD34D] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#78350F] mb-0.5">Label Height (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min="15"
                  max="100"
                  value={calibration.labelHeightMm}
                  onChange={(e) => updateCalibration({ labelHeightMm: Math.max(15, Number(e.target.value) || 25) })}
                  className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-[#FCD34D] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#78350F] mb-0.5">2-Up Gap (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="15"
                  value={calibration.columnGapMm}
                  onChange={(e) => updateCalibration({ columnGapMm: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-[#FCD34D] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#78350F] mb-0.5">X Offset (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min="-15"
                  max="15"
                  value={calibration.offsetXmm}
                  onChange={(e) => updateCalibration({ offsetXmm: Number(e.target.value) || 0 })}
                  className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-[#FCD34D] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#78350F] mb-0.5">Y Offset (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min="-15"
                  max="15"
                  value={calibration.offsetYmm}
                  onChange={(e) => updateCalibration({ offsetYmm: Number(e.target.value) || 0 })}
                  className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-[#FCD34D] rounded-lg"
                />
              </div>
              <div className="flex flex-col gap-1 justify-end pb-0.5">
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#78350F] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={calibration.boldThermal}
                    onChange={(e) => updateCalibration({ boldThermal: e.target.checked })}
                    className="w-3.5 h-3.5 accent-[#D97706] rounded cursor-pointer"
                  />
                  <span>203 DPI Crisp Bars</span>
                </label>
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#78350F] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={calibration.rotate90}
                    onChange={(e) => updateCalibration({ rotate90: e.target.checked })}
                    className="w-3.5 h-3.5 accent-[#D97706] rounded cursor-pointer"
                  />
                  <span>Rotate 90° (Fix Sideways)</span>
                </label>
              </div>
              <div className="col-span-2 sm:col-span-6">
                <label className="block text-[10px] font-bold text-[#78350F] mb-0.5">
                  Print Bridge URL (use Shop LAN IP like http://192.168.1.15:4646 to print from any phone/laptop on Wi-Fi)
                </label>
                <input
                  type="text"
                  value={calibration.bridgeUrl}
                  onChange={(e) => updateCalibration({ bridgeUrl: e.target.value })}
                  placeholder="http://localhost:4646"
                  className="w-full px-2.5 py-1 text-xs font-mono font-bold bg-white border border-[#FCD34D] rounded-lg"
                />
              </div>
            </div>

            <div className="p-2.5 bg-white/90 border border-[#FDE68A] rounded-lg text-[11px] text-[#78350F] space-y-1">
              <div className="font-extrabold text-[#92400E]">TVS LP 46 Dlite Setup Checklist (for Client Windows PCs):</div>
              <div>1. <strong>1-Click Bridge Install:</strong> Click <strong>Win Bridge Setup (.bat)</strong> above, double-click it on the Windows PC (installs <a href="https://nodejs.org/" target="_blank" rel="noreferrer" className="underline font-bold">Node.js</a> if missing), and allow popups.</div>
              <div>2. <strong>Windows Printer:</strong> Set Driver to <strong>SNBC TVSE LP46 Dlite BPLZ</strong>, Paper to <strong className="font-mono">{selectedLayout === 'Thermal-100x25-2Up' ? `${(calibration.labelWidthMm * 2 + calibration.columnGapMm).toFixed(0)}mm × ${calibration.labelHeightMm.toFixed(0)}mm` : `${calibration.labelWidthMm.toFixed(0)}mm × ${calibration.labelHeightMm.toFixed(0)}mm`}</strong>, and check <strong>Sharing → Share this printer</strong>.</div>
              <div>3. <strong>Browser Print Fallback:</strong> Set <strong>Margins → None</strong> and <strong>UNCHECK "Headers and footers"</strong>.</div>
            </div>
          </div>
        )}

        {/* Content Columns: Configuration & Products vs Live Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Column (5 Cols): Product Picker & Display Switches */}
          <div className="lg:col-span-5 space-y-3">
            {/* Collapsible Display & Style Customization */}
            <div className="bg-white border border-[#D8E1EC] rounded-xl shadow-xs overflow-hidden">
              <button
                type="button"
                onClick={() => setShowStyleSettings((v) => !v)}
                className="w-full p-3 flex items-center justify-between text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-[11px] font-extrabold text-[#172B4D] uppercase tracking-wider block">
                    Label Content & Style
                  </span>
                  <span className="text-[10px] text-[#64748B] truncate block">
                    {[
                      contentPrefs.showShopName && 'Shop',
                      contentPrefs.showProductName && 'Title',
                      contentPrefs.showMrp && 'MRP',
                      contentPrefs.showSalePrice && 'Price',
                      contentPrefs.showCodeText && 'Barcode',
                    ].filter(Boolean).join(' · ') || 'Custom'}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2563EB] shrink-0">
                  {showStyleSettings ? 'Hide' : 'Customize'}
                  {showStyleSettings ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </span>
              </button>

              {showStyleSettings && (
              <div className="px-3 pb-3 pt-1 border-t border-[#E2E8F0] space-y-2.5">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => updateContentPrefs(DEFAULT_LABEL_CONTENT_PREFS)}
                    className="text-[10px] font-bold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    Reset Style
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold text-[#172B4D]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contentPrefs.showShopName}
                    onChange={e => updateContentPrefs({ showShopName: e.target.checked })}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>Shop Name</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contentPrefs.showProductName}
                    onChange={e => updateContentPrefs({ showProductName: e.target.checked })}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>Product Title</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contentPrefs.showMrp}
                    onChange={e => updateContentPrefs({ showMrp: e.target.checked })}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>MRP Strike-off</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contentPrefs.showSalePrice}
                    onChange={e => updateContentPrefs({ showSalePrice: e.target.checked })}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>Selling Price</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contentPrefs.showCodeText}
                    onChange={e => updateContentPrefs({ showCodeText: e.target.checked })}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>Barcode / SKU</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contentPrefs.showUnit}
                    onChange={e => updateContentPrefs({ showUnit: e.target.checked })}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>Pack / Unit</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contentPrefs.showPkdDate}
                    onChange={e => updateContentPrefs({ showPkdDate: e.target.checked })}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>PKD Date</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contentPrefs.showExpiry}
                    onChange={e => updateContentPrefs({ showExpiry: e.target.checked })}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>Expiry Date</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contentPrefs.showSavings}
                    onChange={e => updateContentPrefs({ showSavings: e.target.checked })}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>Save ₹ Badge</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contentPrefs.showBorder}
                    onChange={e => updateContentPrefs({ showBorder: e.target.checked })}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>Print Border</span>
                </label>
              </div>

              {/* Typography, Barcode & Prefix Controls */}
              <div className="pt-2 border-t border-[#E2E8F0] grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <label className="block font-bold text-[#64748B] mb-0.5">MRP Prefix</label>
                  <input
                    type="text"
                    value={contentPrefs.mrpPrefix}
                    onChange={e => updateContentPrefs({ mrpPrefix: e.target.value })}
                    placeholder="MRP:"
                    className="w-full px-2 py-1 border border-[#D8E1EC] rounded-md text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#64748B] mb-0.5">Sale Prefix</label>
                  <input
                    type="text"
                    value={contentPrefs.salePrefix}
                    onChange={e => updateContentPrefs({ salePrefix: e.target.value })}
                    placeholder="OUR:"
                    className="w-full px-2 py-1 border border-[#D8E1EC] rounded-md text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#64748B] mb-0.5">Title Size</label>
                  <select
                    value={contentPrefs.titleSize}
                    onChange={e => updateContentPrefs({ titleSize: e.target.value as 'sm' | 'md' | 'lg' })}
                    className="w-full px-2 py-1 border border-[#D8E1EC] rounded-md text-xs font-semibold bg-white"
                  >
                    <option value="sm">Small</option>
                    <option value="md">Medium</option>
                    <option value="lg">Large</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#64748B] mb-0.5">Price Size</label>
                  <select
                    value={contentPrefs.priceSize}
                    onChange={e => updateContentPrefs({ priceSize: e.target.value as 'xs' | 'sm' | 'md' | 'lg' | 'xl' })}
                    className="w-full px-2 py-1 border border-[#D8E1EC] rounded-md text-xs font-semibold bg-white"
                  >
                    <option value="xs">Extra Small</option>
                    <option value="sm">Small</option>
                    <option value="md">Medium</option>
                    <option value="lg">Large</option>
                    <option value="xl">Extra Large</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#64748B] mb-0.5">Alignment</label>
                  <select
                    value={contentPrefs.textAlign}
                    onChange={e => updateContentPrefs({ textAlign: e.target.value as 'left' | 'center' | 'right' })}
                    className="w-full px-2 py-1 border border-[#D8E1EC] rounded-md text-xs font-semibold bg-white"
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#64748B] mb-0.5">Price Style</label>
                  <select
                    value={contentPrefs.priceLayout}
                    onChange={e => updateContentPrefs({ priceLayout: e.target.value as 'inline' | 'stacked' })}
                    className="w-full px-2 py-1 border border-[#D8E1EC] rounded-md text-xs font-semibold bg-white"
                  >
                    <option value="inline">Side-by-Side</option>
                    <option value="stacked">Stacked</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#64748B] mb-0.5">Barcode Height ({contentPrefs.barcodeHeightPx}px)</label>
                  <input
                    type="range"
                    min={16}
                    max={34}
                    value={contentPrefs.barcodeHeightPx}
                    onChange={e => updateContentPrefs({ barcodeHeightPx: Number(e.target.value) })}
                    className="w-full accent-[#2563EB] cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#64748B] mb-0.5">Custom Footer</label>
                  <input
                    type="text"
                    value={contentPrefs.customFooter}
                    onChange={e => updateContentPrefs({ customFooter: e.target.value })}
                    placeholder="e.g. THANK YOU"
                    className="w-full px-2 py-1 border border-[#D8E1EC] rounded-md text-xs font-semibold"
                  />
                </div>
                {contentPrefs.showExpiry && (
                  <div className="col-span-2">
                    <label className="block font-bold text-[#64748B] mb-0.5">Expiry / Best Before Text</label>
                    <input
                      type="text"
                      value={contentPrefs.customExpiry}
                      onChange={e => updateContentPrefs({ customExpiry: e.target.value })}
                      placeholder="e.g. 12/2027 or 6 Months"
                      className="w-full px-2 py-1 border border-[#D8E1EC] rounded-md text-xs font-semibold"
                    />
                  </div>
                )}
              </div>
              </div>
              )}
            </div>

            {/* Product Search Add Box */}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#64748B]" />
              <input
                type="text"
                placeholder="Search products to add to sticker sheet..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-white border border-[#D8E1EC] rounded-xl text-xs text-[#172B4D] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] shadow-xs"
              />

              {searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-10 mt-1 bg-white border border-[#D8E1EC] rounded-xl shadow-lg z-20 max-h-48 overflow-y-auto divide-y divide-[#E2E8F0]">
                  {searchResults.map(prod => (
                    <div
                      key={prod.id}
                      onClick={() => handleAddProduct(prod)}
                      className="p-2 hover:bg-[#F5F9FF] cursor-pointer flex items-center justify-between text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-bold text-[#172B4D] truncate">{prod.name}</div>
                        <div className="text-[10px] text-[#64748B] font-mono">
                          SKU: {prod.sku} | Barcode: {prod.barcode || 'None'} | ₹{prod.saleRate}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="px-2 py-1 bg-[#2563EB] text-white rounded text-[11px] font-bold shrink-0"
                      >
                        + Add
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Selected Products List & Quantity */}
            <div className="bg-white border border-[#D8E1EC] rounded-xl overflow-hidden shadow-xs">
              <div className="p-2.5 bg-[#F5F9FF] border-b border-[#D8E1EC] flex items-center justify-between">
                <span className="text-xs font-bold text-[#172B4D]">Queue Products ({stickerItems.length})</span>
                <div className="flex items-center gap-2">
                  {stickerItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setStickerItems([]);
                        onToast('info', 'Queue Cleared', 'Removed all items from sticker queue.');
                      }}
                      className="text-[11px] text-red-600 hover:underline font-bold cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <span className="text-[11px] text-[#64748B]">Copies per item</span>
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto divide-y divide-[#E2E8F0]">
                {stickerItems.length === 0 ? (
                  <div className="p-4 text-center text-xs text-[#64748B]">
                    No items selected. Search and add products above.
                  </div>
                ) : (
                  stickerItems.map(item => (
                    <div key={item.product.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-[#172B4D] truncate">{item.product.name}</div>
                        <div className="text-[10px] text-[#64748B] font-mono">
                          {item.product.barcode || item.product.sku} | MRP: ₹{item.product.mrp}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={item.countText !== undefined ? item.countText : String(item.count)}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => handleCountInputChange(item.product.id, e.target.value)}
                          onBlur={() => handleCountInputBlur(item.product.id)}
                          className="w-16 px-2 py-1 border border-[#D8E1EC] rounded-lg text-center font-bold font-mono text-xs focus:outline-none focus:border-[#2563EB]"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.product.id)}
                          className="p-1 text-[#EF4444] hover:bg-red-50 rounded transition-colors cursor-pointer"
                          title="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right Column (7 Cols): Live Preview Canvas */}
          <div className="lg:col-span-7 bg-[#F1F5F9] border border-[#D8E1EC] rounded-xl p-3 flex flex-col shadow-inner">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-extrabold text-[#172B4D] uppercase tracking-wider">
                Live Print Layout Preview ({selectedLayout})
              </span>
              <span className="text-[11px] text-[#64748B]">
                Showing first {Math.min(12, flatStickers.length)} of {flatStickers.length}
              </span>
            </div>

            <div className="bg-white p-3 rounded-lg border border-[#CBD5E1] shadow-xs max-h-[460px] overflow-y-auto">
              {flatStickers.length === 0 ? (
                <div className="py-12 text-center text-[#64748B] text-xs">
                  Select products to preview sticker sheet layout.
                </div>
              ) : (
                <div 
                  className={`grid gap-2 ${
                    selectedLayout === 'A4-40' 
                      ? 'grid-cols-2 sm:grid-cols-4' 
                      : selectedLayout === 'Thermal-50x25' || selectedLayout === 'Thermal-100x25-2Up'
                      ? 'grid-cols-1 sm:grid-cols-2 max-w-sm mx-auto'
                      : 'grid-cols-2 sm:grid-cols-3'
                  }`}
                >
                  {flatStickers.slice(0, 18).map((prod, idx) => {
                    const code = (prod.barcode && prod.barcode.trim()) || prod.sku;
                    const encoded = encodeCode128(code);
                    const savingsAmt = Math.max(0, Number((prod.mrp - prod.saleRate).toFixed(2)));
                    const todayStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: '2-digit' });
                    const metaLine = [
                      contentPrefs.showPkdDate ? `PKD: ${todayStr}` : '',
                      contentPrefs.showExpiry && contentPrefs.customExpiry.trim() ? `EXP: ${contentPrefs.customExpiry.trim()}` : '',
                      contentPrefs.customFooter.trim() ? contentPrefs.customFooter.trim() : '',
                    ].filter(Boolean).join(' | ');
                    const alignCls =
                      contentPrefs.textAlign === 'left'
                        ? 'items-start text-left'
                        : contentPrefs.textAlign === 'right'
                        ? 'items-end text-right'
                        : 'items-center text-center';
                    const titleCls =
                      contentPrefs.titleSize === 'sm'
                        ? 'text-[8px]'
                        : contentPrefs.titleSize === 'lg'
                        ? 'text-[11px]'
                        : 'text-[9px]';
                    const priceCls =
                      contentPrefs.priceSize === 'xs'
                        ? 'text-[8px]'
                        : contentPrefs.priceSize === 'sm'
                        ? 'text-[9px]'
                        : contentPrefs.priceSize === 'lg'
                        ? 'text-[12.5px]'
                        : contentPrefs.priceSize === 'xl'
                        ? 'text-[14.5px]'
                        : 'text-[10.5px]';

                    return (
                      <div 
                        key={idx} 
                        className={`p-2 rounded flex flex-col justify-between bg-white shadow-2xs min-h-[90px] ${alignCls} ${
                          contentPrefs.showBorder ? 'border border-[#0F172A]' : 'border border-dashed border-[#CBD5E1]'
                        }`}
                      >
                        {showShopName && (
                          <div className="text-[8px] font-extrabold uppercase text-[#172B4D] truncate w-full">
                            {shopProfile.shopName || 'WEBRAJYA'}
                          </div>
                        )}
                        {showProductName && (
                          <div className={`${titleCls} font-bold text-[#172B4D] truncate w-full leading-tight`}>
                            {prod.name}{contentPrefs.showUnit && prod.unit ? ` (${prod.unit})` : ''}
                          </div>
                        )}

                        <div className="w-full my-1">
                          <svg 
                            viewBox={`0 0 ${encoded.totalWidth} 32`} 
                            preserveAspectRatio="none" 
                            className="w-full block"
                            style={{ height: `${contentPrefs.barcodeHeightPx}px` }}
                          >
                            {encoded.bars.map((b, bi) => (
                              <rect key={bi} x={b.x} y="0" width={b.width} height="32" fill="#000" />
                            ))}
                          </svg>
                        </div>

                        {showCodeText && (
                          <div className="text-[8px] font-mono font-bold text-[#64748B] tracking-wider w-full">
                            {code}
                          </div>
                        )}

                        <div
                          className={`flex gap-1 w-full mt-0.5 ${
                            contentPrefs.priceLayout === 'stacked'
                              ? `flex-col ${contentPrefs.textAlign === 'left' ? 'items-start' : contentPrefs.textAlign === 'right' ? 'items-end' : 'items-center'}`
                              : `items-baseline ${contentPrefs.textAlign === 'left' ? 'justify-start' : contentPrefs.textAlign === 'right' ? 'justify-end' : 'justify-center'}`
                          }`}
                        >
                          {showMrp && (
                            <span className="text-[8px] line-through text-[#94A3B8]">
                              {contentPrefs.mrpPrefix ? `${contentPrefs.mrpPrefix} ` : ''}₹{prod.mrp}
                            </span>
                          )}
                          {showSalePrice && (
                            <span className={`${priceCls} font-black text-[#172B4D]`}>
                              {contentPrefs.salePrefix ? `${contentPrefs.salePrefix} ` : ''}₹{prod.saleRate}
                            </span>
                          )}
                          {contentPrefs.showSavings && savingsAmt > 0 && (
                            <span className="text-[7px] font-extrabold border border-[#0F172A] px-1 rounded-xs text-[#0F172A]">
                              Save ₹{savingsAmt.toFixed(0)}
                            </span>
                          )}
                        </div>
                        {metaLine && (
                          <div className="text-[7px] font-bold text-[#475569] truncate w-full mt-0.5">
                            {metaLine}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
