import React, { useState, useMemo, useRef } from 'react';
import { 
  Printer, X, Tag, Search, Plus, Trash2, CheckCircle2, 
  Settings2, Copy, Sliders, LayoutGrid, Check, Sparkles
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { Product, ShopProfile } from '../../types';
import { encodeCode128 } from '../../utils/barcode128';
import { formatCurrency } from '../../utils/formatters';

export type StickerLayout = 'A4-24' | 'A4-40' | 'Thermal-50x25' | 'Thermal-100x25-2Up';

const LABEL_LAYOUT_STORAGE_KEY = 'webrajya_label_layout';
const LABEL_CALIBRATION_STORAGE_KEY = 'webrajya_label_calibration';

interface ThermalCalibration {
  labelWidthMm: number;
  labelHeightMm: number;
  columnGapMm: number;
  offsetXmm: number;
  offsetYmm: number;
  boldThermal: boolean;
  rotate90: boolean;
}

const DEFAULT_THERMAL_CALIBRATION: ThermalCalibration = {
  labelWidthMm: 50,
  labelHeightMm: 25,
  columnGapMm: 2,
  offsetXmm: 0,
  offsetYmm: 0,
  boldThermal: true,
  rotate90: false,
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
  const [calibration, setCalibration] = useState<ThermalCalibration>(() => {
    try {
      const raw = localStorage.getItem(LABEL_CALIBRATION_STORAGE_KEY);
      if (raw) {
        return { ...DEFAULT_THERMAL_CALIBRATION, ...JSON.parse(raw) };
      }
    } catch {}
    return DEFAULT_THERMAL_CALIBRATION;
  });

  const updateCalibration = (patch: Partial<ThermalCalibration>) => {
    setCalibration((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(LABEL_CALIBRATION_STORAGE_KEY, JSON.stringify(next));
      } catch {}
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
  };

  // Display toggles
  const [showShopName, setShowShopName] = useState(true);
  const [showProductName, setShowProductName] = useState(true);
  const [showMrp, setShowMrp] = useState(true);
  const [showSalePrice, setShowSalePrice] = useState(true);
  const [showCodeText, setShowCodeText] = useState(true);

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

    for (let i = 0; i < list.length; i += step) {
      const pair = step === 2 ? [list[i], list[i + 1]].filter(Boolean) : [list[i]];
      let zpl = `^XA\n^PW${totalDots}\n^LL${hDots}\n^MD15\n`;
      pair.forEach((p, colIdx) => {
        const baseX = colIdx * (wDots + gDots) + xOff + 16;
        const baseY = yOff + 10;
        const code = (p.barcode && p.barcode.trim()) || p.sku;
        const title = (p.name || '').slice(0, 22).replace(/[\^~]/g, '');
        if (showShopName) {
          zpl += `^FO${baseX},${baseY}^A0N,16,16^FD${(shopProfile.shopName || 'WEBRAJYA').slice(0, 22)}^FS\n`;
        }
        if (showProductName) {
          zpl += `^FO${baseX},${baseY + 20}^A0N,18,18^FD${title}^FS\n`;
        }
        zpl += `^FO${baseX},${baseY + 44}^BY2,2,54^BCN,54,${showCodeText ? 'Y' : 'N'},N,N^FD${code}^FS\n`;
        const priceLine = [
          showMrp ? `MRP:${p.mrp.toFixed(0)}` : '',
          showSalePrice ? `OUR:${p.saleRate.toFixed(0)}` : '',
        ].filter(Boolean).join('  ');
        if (priceLine) {
          zpl += `^FO${baseX},${baseY + 126}^A0N,20,20^FD${priceLine}^FS\n`;
        }
      });
      zpl += `^XZ\n`;
      cmds.push(zpl);
    }
    return cmds.join('');
  };

  const handleDirectBplzPrint = async () => {
    const zpl = buildBplzPayload();
    if (!zpl) {
      onToast('info', 'No Stickers', 'Please add at least one product sticker to print.');
      return;
    }
    try {
      const res = await fetch('http://127.0.0.1:4646/print-bplz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zpl }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Bridge error');
      }
      onToast('success', 'Printed Directly!', `Sent ${totalStickerCount} label(s) to ${data.printer || 'TVSE LP 46 Dlite'}.`);
    } catch {
      onToast(
        'info',
        'Print Bridge Not Running',
        'Run "npm run print-bridge" in terminal for 1-click USB printing, or use Download BPLZ (.prn).'
      );
    }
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

      return `
        <div class="sticker-card ${isCalibrationTest ? 'cal-test-border' : ''}" style="${stickerStyles}${extraCardStyle}">
          ${isCalibrationTest ? `<div class="cal-meta">${cal.labelWidthMm}×${cal.labelHeightMm} Gap:${cal.columnGapMm} X:${cal.offsetXmm} Y:${cal.offsetYmm}</div>` : ''}
          ${showShopName && !isCalibrationTest ? `<div class="store-name">${shopProfile.shopName || 'WEBRAJYA'}</div>` : ''}
          ${showProductName ? `<div class="product-name">${prod.name}</div>` : ''}
          
          <div class="barcode-wrapper">
            <svg viewBox="0 0 ${encoded.totalWidth} 32" preserveAspectRatio="none" ${cal.boldThermal ? 'shape-rendering="crispEdges"' : ''} style="width: 100%; height: 24px; display: block;">
              ${svgBars}
            </svg>
          </div>

          ${showCodeText ? `<div class="barcode-text font-mono">${barcodeValue}</div>` : ''}

          <div class="price-row">
            ${showMrp ? `<span class="mrp">MRP: ₹${prod.mrp.toFixed(2)}</span>` : ''}
            ${showSalePrice ? `<span class="sale">OUR: ₹${prod.saleRate.toFixed(2)}</span>` : ''}
          </div>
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
            align-items: center;
            text-align: center;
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
            font-size: 9px;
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
          }
          .price-row {
            display: flex;
            justify-content: center;
            align-items: baseline;
            gap: 6px;
            width: 100%;
            margin-top: 1px;
          }
          .mrp {
            font-size: 8px;
            color: #444;
            text-decoration: line-through;
          }
          .sale {
            font-size: 10px;
            font-weight: 900;
            color: #000;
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
            .sticker-card.cal-test-border {
              border: 0.35mm solid #000 !important;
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
    executePrint(stickerItems, selectedLayout);
  };

  // 1-Click Load All Catalog Products (1 Label Each) with smart 1-page layout auto-selection
  const handleLoadAllProducts = (autoPrint = false) => {
    const activeProducts = products.filter(p => p.isActive !== false);
    if (activeProducts.length === 0) {
      onToast('info', 'No Products', 'Your product catalog has no active products.');
      return;
    }

    let layoutToUse: StickerLayout = selectedLayout;
    if (selectedLayout !== 'Thermal-50x25') {
      if (activeProducts.length <= 24) {
        layoutToUse = 'A4-24';
        setSelectedLayout('A4-24');
      } else if (activeProducts.length <= 40) {
        layoutToUse = 'A4-40';
        setSelectedLayout('A4-40');
      }
    }

    const items: StickerItem[] = activeProducts.map(prod => ({
      product: prod,
      count: 1
    }));

    setStickerItems(items);
    onToast(
      'success',
      'All Products Loaded',
      `Queued 1 label each for ${activeProducts.length} product(s)${activeProducts.length <= (layoutToUse === 'A4-40' ? 40 : 24) ? ' (fits 1 page)' : ''}.`
    );

    if (autoPrint) {
      setTimeout(() => {
        executePrint(items, layoutToUse);
      }, 150);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Barcode Sticker & Price Label Generator"
      subtitle="Print ready-to-peel barcode stickers for retail shelves & stationary items"
      maxWidth="4xl"
    >
      <div className="space-y-4">
        {/* Top Controls: Layout Selector & Print Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-[#F5F9FF] border border-[#D8E1EC] rounded-xl">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#172B4D]">Label Format:</span>
            <div className="inline-flex flex-wrap bg-white border border-[#D8E1EC] p-0.5 rounded-lg text-xs font-bold shadow-2xs">
              <button
                type="button"
                onClick={() => handleSelectLayout('Thermal-50x25')}
                className={`px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center gap-1.5 ${
                  selectedLayout === 'Thermal-50x25' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'
                }`}
              >
                <Tag className="w-3.5 h-3.5" /> TVS 1-Up (50×25mm)
              </button>
              <button
                type="button"
                onClick={() => handleSelectLayout('Thermal-100x25-2Up')}
                className={`px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center gap-1.5 ${
                  selectedLayout === 'Thermal-100x25-2Up' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'
                }`}
              >
                <Tag className="w-3.5 h-3.5" /> TVS 2-Up (50×25mm ×2)
              </button>
              <button
                type="button"
                onClick={() => handleSelectLayout('A4-24')}
                className={`px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center gap-1.5 ${
                  selectedLayout === 'A4-24' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> A4 - 24 (3x8)
              </button>
              <button
                type="button"
                onClick={() => handleSelectLayout('A4-40')}
                className={`px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center gap-1.5 ${
                  selectedLayout === 'A4-40' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> A4 - 40 (4x10)
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-bold text-[#15803D] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
              {pageEstimate}
            </span>
            <button
              type="button"
              onClick={() => setShowCalibration((v) => !v)}
              className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                showCalibration
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white hover:bg-[#F8FAFC] text-[#172B4D] border-[#CBD5E1]'
              }`}
              title="Calibrate TVS LP 46 Dlite width, height, 2-up gap & X/Y offset"
            >
              <Sliders className="w-3.5 h-3.5" /> Calibrate Printer
            </button>
            <button
              type="button"
              onClick={handleDirectBplzPrint}
              disabled={flatStickers.length === 0}
              className="px-3.5 py-2 bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              title="Print directly to connected TVSE LP 46 Dlite via local Print Bridge (bypasses Chrome dialog)"
            >
              <Printer className="w-3.5 h-3.5 text-emerald-400" /> Direct Print (TVS)
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={flatStickers.length === 0}
              className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Print Labels
            </button>
          </div>
        </div>

        {/* TVS LP 46 Dlite Thermal Calibration Panel */}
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
            </div>

            <div className="p-2.5 bg-white/90 border border-[#FDE68A] rounded-lg text-[11px] text-[#78350F] space-y-1">
              <div className="font-extrabold text-[#92400E]">TVS LP 46 Dlite Setup Checklist (to stop blank/about:blank prints):</div>
              <div>1. <strong>Printer Gap Sensor:</strong> Hold the <strong>FEED</strong> button on TVS LP 46 Dlite until it feeds 2–3 labels to calibrate the 2-Up gap.</div>
              <div>2. <strong>Windows Printer Preferences:</strong> Set Paper/Stock size to <strong className="font-mono">{selectedLayout === 'Thermal-100x25-2Up' ? `${(calibration.labelWidthMm * 2 + calibration.columnGapMm).toFixed(0)}mm × ${calibration.labelHeightMm.toFixed(0)}mm` : `${calibration.labelWidthMm.toFixed(0)}mm × ${calibration.labelHeightMm.toFixed(0)}mm`}</strong> (Portrait, Darkness 15).</div>
              <div>3. <strong>Chrome Print Dialog:</strong> Set <strong>Margins → None</strong> and <strong>UNCHECK "Headers and footers"</strong> (this removes <code>about:blank</code> and timestamp).</div>
            </div>
          </div>
        )}

        {/* Quick Presets Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 bg-gradient-to-r from-blue-50 via-indigo-50 to-emerald-50 border border-blue-200/80 rounded-xl shadow-2xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-black text-[#1E3A8A] flex items-center gap-1.5 shrink-0">
              <Sparkles className="w-4 h-4 text-amber-500" /> 1-Click Options:
            </span>
            <button
              type="button"
              onClick={() => handleLoadAllProducts(false)}
              className="px-3 py-1.5 bg-white hover:bg-blue-50 text-[#1D4ED8] border border-blue-300 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs hover:shadow-xs active:scale-95 cursor-pointer"
              title="Add 1 label for each product in your catalog into the sheet"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-blue-600" />
              <span>All Products (1 Label Each)</span>
            </button>
            <button
              type="button"
              onClick={() => handleLoadAllProducts(true)}
              className="px-3.5 py-1.5 bg-[#16A34A] hover:bg-[#15803D] text-white rounded-lg text-xs font-black flex items-center gap-1.5 transition-all shadow-xs hover:shadow-md active:scale-95 cursor-pointer"
              title="1-Click: Load 1 label per product and open print window immediately"
            >
              <Printer className="w-3.5 h-3.5 text-white" />
              <span>1-Click Print All (1 Page Sheet)</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {stickerItems.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStickerItems([]);
                  onToast('info', 'Queue Cleared', 'Removed all items from sticker queue.');
                }}
                className="text-xs text-[#64748B] hover:text-red-600 font-bold flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white/60 transition-colors cursor-pointer"
                title="Clear all queued items"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear Queue
              </button>
            )}
          </div>
        </div>

        {/* Content Columns: Configuration & Products vs Live Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Column (5 Cols): Product Picker & Display Switches */}
          <div className="lg:col-span-5 space-y-3">
            {/* Display Switches */}
            <div className="p-3 bg-white border border-[#D8E1EC] rounded-xl shadow-xs space-y-2">
              <span className="text-[11px] font-extrabold text-[#172B4D] uppercase tracking-wider block">
                Label Content Options
              </span>
              <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-[#172B4D]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showShopName}
                    onChange={e => setShowShopName(e.target.checked)}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>Shop Name</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showProductName}
                    onChange={e => setShowProductName(e.target.checked)}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>Product Title</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showMrp}
                    onChange={e => setShowMrp(e.target.checked)}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>MRP Strike-off</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSalePrice}
                    onChange={e => setShowSalePrice(e.target.checked)}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>Selling Price</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer col-span-2">
                  <input
                    type="checkbox"
                    checked={showCodeText}
                    onChange={e => setShowCodeText(e.target.checked)}
                    className="w-3.5 h-3.5 text-[#2563EB] rounded cursor-pointer"
                  />
                  <span>Barcode Text / SKU Code</span>
                </label>
              </div>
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
                <span className="text-[11px] text-[#64748B]">Copies per item</span>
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
                    return (
                      <div 
                        key={idx} 
                        className="border border-dashed border-[#CBD5E1] p-2 rounded flex flex-col justify-between items-center text-center bg-white shadow-2xs min-h-[90px]"
                      >
                        {showShopName && (
                          <div className="text-[8px] font-extrabold uppercase text-[#172B4D] truncate w-full">
                            {shopProfile.shopName || 'WEBRAJYA'}
                          </div>
                        )}
                        {showProductName && (
                          <div className="text-[9px] font-bold text-[#172B4D] truncate w-full leading-tight">
                            {prod.name}
                          </div>
                        )}

                        <div className="w-full my-1">
                          <svg 
                            viewBox={`0 0 ${encoded.totalWidth} 32`} 
                            preserveAspectRatio="none" 
                            className="w-full h-6 block"
                          >
                            {encoded.bars.map((b, bi) => (
                              <rect key={bi} x={b.x} y="0" width={b.width} height="32" fill="#000" />
                            ))}
                          </svg>
                        </div>

                        {showCodeText && (
                          <div className="text-[8px] font-mono font-bold text-[#64748B] tracking-wider">
                            {code}
                          </div>
                        )}

                        <div className="flex items-baseline justify-center gap-1.5 w-full mt-0.5">
                          {showMrp && (
                            <span className="text-[8px] line-through text-[#94A3B8]">
                              ₹{prod.mrp}
                            </span>
                          )}
                          {showSalePrice && (
                            <span className="text-[10px] font-black text-[#172B4D]">
                              ₹{prod.saleRate}
                            </span>
                          )}
                        </div>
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
