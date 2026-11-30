import type { UnitType, GstRate } from '../types';

export type BillDocumentType = 'TAX_INVOICE' | 'DELIVERY_CHALLAN' | 'RETAIL_BILL' | 'ESTIMATE';

export interface ImageQualityReport {
  isAcceptable: boolean;
  reasons: string[];
  width: number;
  height: number;
  meanBrightness: number;
  blurScore: number;
}

export interface BillQualityCheck {
  isBillDocument: boolean;
  isReadable: boolean;
  issues: string[];
  declineReason?: string;
  suggestedRotation?: 0 | 90 | 180 | 270;
}

export class BillDeclinedError extends Error {
  reasons: string[];
  stage: 'client' | 'ai';
  suggestedRotation?: 0 | 90 | 180 | 270;

  constructor(reasons: string[], stage: 'client' | 'ai', suggestedRotation?: 0 | 90 | 180 | 270) {
    super(reasons[0] || 'Bill image is not clear enough to scan.');
    this.name = 'BillDeclinedError';
    this.reasons = reasons;
    this.stage = stage;
    this.suggestedRotation = suggestedRotation;
  }
}

export interface ExtractedBillItem {
  rawName: string;
  barcode?: string;
  sku?: string;
  hsnCode?: string;
  quantity: number;
  caseQty?: number;
  freeQuantity?: number;
  unit: UnitType;
  purchaseRate: number;
  mrp: number;
  discountPct?: number;
  discountAmount?: number;
  taxableAmount?: number;
  gstRate: GstRate;
  totalAmount: number;
  mathMismatch?: boolean;
}

export interface ExtractedBill {
  documentType?: BillDocumentType;
  hasGst?: boolean;
  suggestedRotation?: 0 | 90 | 180 | 270;
  supplier: {
    name: string;
    mobile?: string;
    gstin?: string;
    address?: string;
    invoiceNumber: string;
    invoiceDate: string;
  };
  items: ExtractedBillItem[];
  totals: {
    subtotal: number;
    totalDiscount?: number;
    totalGst: number;
    adjustments?: number;
    grandTotal: number;
  };
  rawExtractionNotes?: string;
}

/**
 * Assess image brightness and sharpness (Laplacian variance) on a downsampled probe canvas.
 */
function assessCanvasQuality(
  img: HTMLImageElement,
  origWidth: number,
  origHeight: number
): ImageQualityReport {
  const reasons: string[] = [];
  const shortSide = Math.min(origWidth, origHeight);

  if (shortSide < 480) {
    reasons.push(`Image resolution (${origWidth}×${origHeight}) is too low to read small bill numbers.`);
  }

  const probeW = 320;
  const probeH = Math.max(1, Math.round((origHeight * probeW) / origWidth));
  const probeCanvas = document.createElement('canvas');
  probeCanvas.width = probeW;
  probeCanvas.height = probeH;
  const pCtx = probeCanvas.getContext('2d');

  let meanBrightness = 128;
  let blurScore = 100;

  if (pCtx) {
    pCtx.drawImage(img, 0, 0, probeW, probeH);
    const { data } = pCtx.getImageData(0, 0, probeW, probeH);
    const gray = new Float32Array(probeW * probeH);

    let sumLum = 0;
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      gray[p] = lum;
      sumLum += lum;
    }
    meanBrightness = sumLum / (probeW * probeH);

    if (meanBrightness < 35) {
      reasons.push('Image is too dark. Please capture the bill in brighter lighting.');
    } else if (meanBrightness > 246) {
      reasons.push('Image is overexposed or washed out by glare.');
    }

    // Discrete 4-neighbor Laplacian variance for sharpness
    let lapSum = 0;
    let lapSqSum = 0;
    let count = 0;
    for (let y = 1; y < probeH - 1; y++) {
      for (let x = 1; x < probeW - 1; x++) {
        const idx = y * probeW + x;
        const lap = 4 * gray[idx] - gray[idx - 1] - gray[idx + 1] - gray[idx - probeW] - gray[idx + probeW];
        lapSum += lap;
        lapSqSum += lap * lap;
        count++;
      }
    }
    if (count > 0) {
      const meanLap = lapSum / count;
      blurScore = lapSqSum / count - meanLap * meanLap;
      if (blurScore < 16) {
        reasons.push('Image appears too blurry or out of focus. Hold steady and retake.');
      }
    }
  }

  return {
    isAcceptable: reasons.length === 0,
    reasons,
    width: origWidth,
    height: origHeight,
    meanBrightness: Math.round(meanBrightness),
    blurScore: Math.round(blurScore)
  };
}

/**
 * Preprocess an image or PDF (File or Data URL):
 * - For PDFs (`application/pdf`), passes through raw base64 directly for Gemini Vision.
 * - For images, auto-scales down to maxDimension (default 2400px),
 *   converts to JPEG 0.90, and runs fast client-side clarity checks.
 */
export async function preprocessImage(
  input: File | string,
  maxDimension = 2400
): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  quality: ImageQualityReport;
}> {
  const isPdfFile = typeof input !== 'string' && input.type === 'application/pdf';
  const isPdfDataUrl = typeof input === 'string' && input.startsWith('data:application/pdf');
  const isHeicFile =
    typeof input !== 'string' &&
    (input.type === 'image/heic' ||
      input.type === 'image/heif' ||
      /\.(heic|heif)$/i.test(input.name || ''));
  const isHeicDataUrl =
    typeof input === 'string' &&
    (input.startsWith('data:image/heic') || input.startsWith('data:image/heif'));

  if (isPdfFile || isPdfDataUrl || isHeicFile || isHeicDataUrl) {
    const dataUrl =
      typeof input === 'string'
        ? input
        : await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(String(e.target?.result || ''));
            reader.onerror = () => reject(new Error('Failed to read uploaded file.'));
            reader.readAsDataURL(input);
          });
    const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
    const detectedMime =
      isPdfFile || isPdfDataUrl
        ? 'application/pdf'
        : mimeMatch?.[1] && mimeMatch[1].startsWith('image/')
          ? mimeMatch[1]
          : 'image/heic';
    const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
    return {
      dataUrl,
      base64,
      mimeType: detectedMime,
      width: 0,
      height: 0,
      quality: {
        isAcceptable: true,
        reasons: [],
        width: 0,
        height: 0,
        meanBrightness: 128,
        blurScore: 100
      }
    };
  }

  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      const origWidth = img.naturalWidth || img.width;
      const origHeight = img.naturalHeight || img.height;
      const quality = assessCanvasQuality(img, origWidth, origHeight);

      let width = origWidth;
      let height = origHeight;
      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Failed to get 2D canvas context'));
        return;
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      const mimeType = 'image/jpeg';
      const dataUrl = canvas.toDataURL(mimeType, 0.90);
      const base64 = dataUrl.replace(/^data:image\/[a-z]+;base64,/, '');

      resolve({ dataUrl, base64, mimeType, width, height, quality });
    };

    img.onerror = () =>
      reject(
        new Error(
          'Could not load this file as an image (e.g. unsupported HEIC or corrupted file). Please upload JPG, PNG, WebP, or PDF.'
        )
      );

    if (typeof input === 'string') {
      if (input.startsWith('http://') || input.startsWith('https://')) {
        img.crossOrigin = 'anonymous';
      }
      img.src = input;
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        img.src = e.target?.result as string;
      };
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(input);
    }
  });
}

/**
 * Rotate a data URL clockwise by 90, 180, or 270 degrees for preview or re-scanning.
 */
export async function rotateImageDataUrl(
  dataUrl: string,
  degrees: 90 | 180 | 270
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const swap = degrees === 90 || degrees === 270;
      const canvas = document.createElement('canvas');
      canvas.width = swap ? img.height : img.width;
      canvas.height = swap ? img.width : img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Failed to get 2D canvas context'));
        return;
      }
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((degrees * Math.PI) / 180);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      resolve(canvas.toDataURL('image/jpeg', 0.90));
    };
    img.onerror = (err) => reject(err);
    img.src = dataUrl;
  });
}

const GEMINI_BILL_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    qualityCheck: {
      type: 'OBJECT',
      properties: {
        isBillDocument: { type: 'BOOLEAN' },
        isReadable: { type: 'BOOLEAN' },
        issues: { type: 'ARRAY', items: { type: 'STRING' } },
        declineReason: { type: 'STRING', nullable: true },
        suggestedRotation: { type: 'INTEGER', nullable: true }
      },
      required: ['isBillDocument', 'isReadable', 'issues']
    },
    documentType: {
      type: 'STRING',
      enum: ['TAX_INVOICE', 'DELIVERY_CHALLAN', 'RETAIL_BILL', 'ESTIMATE']
    },
    hasGst: { type: 'BOOLEAN' },
    supplier: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        mobile: { type: 'STRING', nullable: true },
        gstin: { type: 'STRING', nullable: true },
        address: { type: 'STRING', nullable: true },
        invoiceNumber: { type: 'STRING' },
        invoiceDate: { type: 'STRING' }
      },
      required: ['name', 'invoiceNumber', 'invoiceDate']
    },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          rawName: { type: 'STRING' },
          barcode: { type: 'STRING', nullable: true },
          sku: { type: 'STRING', nullable: true },
          hsnCode: { type: 'STRING', nullable: true },
          quantity: { type: 'NUMBER' },
          caseQty: { type: 'NUMBER', nullable: true },
          freeQuantity: { type: 'NUMBER', nullable: true },
          unit: {
            type: 'STRING',
            enum: ['Pcs', 'Pkt', 'Box', 'Dozen', 'Ream', 'Set', 'Roll', 'Pad']
          },
          purchaseRate: { type: 'NUMBER' },
          mrp: { type: 'NUMBER' },
          discountPct: { type: 'NUMBER', nullable: true },
          discountAmount: { type: 'NUMBER', nullable: true },
          taxableAmount: { type: 'NUMBER', nullable: true },
          gstRate: { type: 'NUMBER' },
          totalAmount: { type: 'NUMBER' },
          isStruckThrough: { type: 'BOOLEAN', nullable: true }
        },
        required: ['rawName', 'quantity', 'unit', 'purchaseRate', 'mrp', 'gstRate', 'totalAmount']
      }
    },
    totals: {
      type: 'OBJECT',
      properties: {
        subtotal: { type: 'NUMBER' },
        totalDiscount: { type: 'NUMBER', nullable: true },
        totalGst: { type: 'NUMBER' },
        adjustments: { type: 'NUMBER', nullable: true },
        grandTotal: { type: 'NUMBER' }
      },
      required: ['subtotal', 'totalGst', 'grandTotal']
    }
  },
  required: ['qualityCheck', 'documentType', 'hasGst', 'supplier', 'items', 'totals']
};

/**
 * Call Gemini Vision AI with multi-format FMCG/Mart bill extraction and built-in quality gate.
 */
export async function extractBillWithGemini(
  base64Image: string,
  mimeType: string,
  apiKey: string,
  options?: { skipQualityGate?: boolean }
): Promise<ExtractedBill> {
  const prompt = `You are a high-accuracy Indian FMCG, grocery, and general-mart purchase bill parser.

STEP 1 — IMAGE CLARITY & DOCUMENT GATE (MANDATORY):
First evaluate if the image is a readable purchase bill / invoice / delivery challan:
- Set "qualityCheck.isBillDocument" to false if the image is not an invoice, bill, receipt, or challan.
- Set "qualityCheck.isReadable" to false if key item names, quantities, rates, or totals cannot be read reliably due to severe blur, heavy glare, darkness, crumpled folds hiding numbers, or cropped/cut-off table columns.
- Populate "qualityCheck.issues" with short specific issues, and "qualityCheck.declineReason" with a clear user-facing message (e.g., "Right-side rate and total columns are cut off" or "Text is too blurry to read item quantities").
- Set "qualityCheck.suggestedRotation" to 0, 90, 180, or 270 (clockwise degrees needed to make the bill upright). Many photos are rotated 90° or 270° — still read them accurately!
- If isBillDocument is false or isReadable is false, return empty items [] and stop.

STEP 2 — MULTI-FORMAT COLUMN NORMALIZATION:
The bill may be ANY of these formats:
1. FMCG Distributor Tax Invoices (e.g. HUL, Nestlé, ITC, Marg/Tally ERP):
   - Often have "Cs"/"CS" (Cases) + "Pcs"/"EA" (Pieces) + "Free". Capture "caseQty" if Cases > 0, "quantity" as total billed units, and "freeQuantity" from "Free".
   - Barcode/SKU may be under "UPC" or "MNF B.Code" — map to "barcode".
   - Discounts may be split across multiple columns ("Sch Disc" + "RS Disc", or "*Disc+Gst Benefit" + "*CD/RD/WSH") — sum them into "discountAmount".
   - Taxes may be split into "CGST%" and "SGST%" (e.g. 2.5% + 2.5% = 5%, or 9% + 9% = 18%). Always sum CGST% + SGST% into "gstRate" (0, 5, 12, 18, or 28).
2. Wholesale / Personal Care Invoices:
   - Sometimes the 8-digit HSN code is prefixed inside "Product Name" (e.g. "33051090 PL SHAMPOO ROSEMARY 180ML"). Extract "33051090" into "hsnCode" and keep the clean product name in "rawName".
3. Delivery Challans / Non-GST Bills (e.g. NOGA DC / MAIDC):
   - Often have NO GST, NO HSN, and NO line totals — only Product, PKG, PACKS/UNIT, BILLING PRICE TO RETAILS, and MRP.
   - Set "documentType": "DELIVERY_CHALLAN", "hasGst": false, "gstRate": 0, "purchaseRate" = billing price, and compute "totalAmount" = quantity * purchaseRate.
4. Retail GST Invoices:
   - Map "ITEM DESCRIPTION" -> "rawName", "QTY" -> "quantity", "RATE" -> "purchaseRate", "TOTAL" -> "totalAmount".

HANDWRITTEN EDITS & CROSSED-OUT ROWS:
- If an entire row is crossed out / struck through with a pen, set "isStruckThrough": true (it will be excluded).
- If a printed value (like pack size or quantity) is crossed out and a handwritten number is written beside it, ALWAYS use the handwritten corrected value.
- Ignore casual checkmarks (✓) or dashes next to quantities.
- Capture any bottom "Market Return" or "Credit/Debit Adj" in "totals.adjustments" (negative if subtracted from bill total).

Extract EVERY valid line item without skipping or summarizing.`;

  const CANDIDATE_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
  let lastError: any = null;

  for (const model of CANDIDATE_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: base64Image
                  }
                }
              ]
            }
          ],
          generationConfig: {
            temperature: 0.1,
            response_mime_type: 'application/json',
            response_schema: GEMINI_BILL_RESPONSE_SCHEMA
          }
        })
      });

      if (!response.ok) {
        if (response.status === 404) {
          continue;
        }
        const errorBody = await response.text();
        throw new Error(`Gemini API Error (${response.status}): ${errorBody}`);
      }

      const result = await response.json();
      const textContent = result?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (textContent) {
        return parseAndSanitizeBillJson(textContent, options);
      }
    } catch (err: any) {
      if (err instanceof BillDeclinedError) {
        throw err;
      }
      lastError = err;
      if (!String(err?.message || '').includes('404')) {
        throw err;
      }
    }
  }

  throw lastError || new Error('No compatible Gemini model could be reached for bill extraction.');
}

/**
 * Sanitizes and validates AI raw JSON output into a bulletproof ExtractedBill object.
 * Enforces the AI quality gate and flags per-line math mismatches.
 */
export function parseAndSanitizeBillJson(
  rawText: string,
  options?: { skipQualityGate?: boolean }
): ExtractedBill {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }

  const parsed = JSON.parse(cleaned);

  // Enforce AI quality gate if present
  const qc: BillQualityCheck | undefined = parsed?.qualityCheck;
  if (qc && !options?.skipQualityGate) {
    if (qc.isBillDocument === false || qc.isReadable === false) {
      const reasons: string[] = [];
      if (qc.declineReason) reasons.push(qc.declineReason);
      if (Array.isArray(qc.issues)) {
        for (const iss of qc.issues) {
          if (iss && !reasons.includes(iss)) reasons.push(iss);
        }
      }
      if (reasons.length === 0) {
        reasons.push(
          qc.isBillDocument === false
            ? 'The uploaded image does not appear to be a valid purchase bill or invoice.'
            : 'The bill image is not clear enough to extract items accurately.'
        );
      }
      const rot = [0, 90, 180, 270].includes(Number(qc.suggestedRotation))
        ? (Number(qc.suggestedRotation) as 0 | 90 | 180 | 270)
        : undefined;
      throw new BillDeclinedError(reasons, 'ai', rot);
    }
  }

  const validDocTypes: BillDocumentType[] = ['TAX_INVOICE', 'DELIVERY_CHALLAN', 'RETAIL_BILL', 'ESTIMATE'];
  const documentType: BillDocumentType = validDocTypes.includes(parsed?.documentType)
    ? parsed.documentType
    : 'TAX_INVOICE';
  const hasGst: boolean = typeof parsed?.hasGst === 'boolean'
    ? parsed.hasGst
    : documentType !== 'DELIVERY_CHALLAN';

  const supplier = {
    name: String(parsed?.supplier?.name || 'Wholesale Supplier').trim().toUpperCase(),
    mobile: parsed?.supplier?.mobile ? String(parsed.supplier.mobile).trim() : undefined,
    gstin: parsed?.supplier?.gstin ? String(parsed.supplier.gstin).trim().toUpperCase() : undefined,
    address: parsed?.supplier?.address ? String(parsed.supplier.address).trim() : undefined,
    invoiceNumber: String(parsed?.supplier?.invoiceNumber || `BILL-${Date.now().toString().slice(-5)}`).trim(),
    invoiceDate: parsed?.supplier?.invoiceDate || new Date().toISOString().slice(0, 10)
  };

  const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
  const validUnits: UnitType[] = ['Pcs', 'Pkt', 'Box', 'Dozen', 'Ream', 'Set', 'Roll', 'Pad'];

  const items: ExtractedBillItem[] = rawItems
    .filter((item: any) => !item?.isStruckThrough)
    .map((item: any, idx: number) => {
      const qty = Math.max(1, Number(item.quantity ?? item.qty ?? 1));
      const caseQty = item.caseQty != null ? Number(item.caseQty) : undefined;
      const freeQty = Number(item.freeQuantity ?? item.free_qty ?? 0);
      const purchaseRate = Math.max(0, Number(item.purchaseRate ?? item.rate ?? item.price ?? 0));
      const mrp = Number(item.mrp ?? (purchaseRate > 0 ? Math.round(purchaseRate * 1.35) : 50));

      const rawGst = hasGst ? Number(item.gstRate ?? item.gst ?? 0) : 0;
      const gstRate: GstRate = [0, 5, 12, 18, 28].includes(rawGst) ? (rawGst as GstRate) : 0;

      const discountAmount = item.discountAmount != null ? Number(item.discountAmount) : undefined;
      const discountPct = Number(item.discountPct ?? 0);
      const taxableAmount = item.taxableAmount != null ? Number(item.taxableAmount) : undefined;
      const totalAmount = Number(item.totalAmount ?? item.total ?? (qty * purchaseRate));

      const matchedUnit = validUnits.find(u => u.toLowerCase() === String(item.unit || '').toLowerCase()) || 'Pcs';

      // Strip leading 6-8 digit HSN code if AI left it in rawName
      let cleanName = String(item.rawName || item.name || item.description || `Item #${idx + 1}`).trim();
      let hsnCode = item.hsnCode || item.hsn ? String(item.hsnCode || item.hsn).trim() : undefined;
      const leadingHsnMatch = cleanName.match(/^(\d{6,8})\s+(.+)$/);
      if (leadingHsnMatch) {
        if (!hsnCode) hsnCode = leadingHsnMatch[1];
        cleanName = leadingHsnMatch[2].trim();
      }

      // Flag line-level math mismatch (> Rs 2.50 difference from both pre-tax and post-tax expected totals)
      let mathMismatch = false;
      if (purchaseRate > 0 && totalAmount > 0) {
        const base = qty * purchaseRate - (discountAmount || 0);
        const expectedPreTax = base;
        const expectedPostTax = base * (1 + gstRate / 100);
        const diffPre = Math.abs(totalAmount - expectedPreTax);
        const diffPost = Math.abs(totalAmount - expectedPostTax);
        if (diffPre > 2.5 && diffPost > 2.5) {
          mathMismatch = true;
        }
      }

      return {
        rawName: cleanName,
        barcode: item.barcode ? String(item.barcode).trim() : undefined,
        sku: item.sku ? String(item.sku).trim() : undefined,
        hsnCode,
        quantity: qty,
        caseQty,
        freeQuantity: freeQty,
        unit: matchedUnit,
        purchaseRate,
        mrp,
        discountPct,
        discountAmount,
        taxableAmount,
        gstRate,
        totalAmount,
        mathMismatch
      };
    });

  const subtotal = items.reduce((acc, it) => acc + (it.quantity * it.purchaseRate), 0);
  const totalGst = items.reduce((acc, it) => acc + (it.quantity * it.purchaseRate * (it.gstRate / 100)), 0);
  const adjustments = parsed?.totals?.adjustments != null ? Number(parsed.totals.adjustments) : 0;
  const grandTotal = Math.round((subtotal + totalGst + adjustments) * 100) / 100;

  const suggestedRotation = [0, 90, 180, 270].includes(Number(qc?.suggestedRotation))
    ? (Number(qc?.suggestedRotation) as 0 | 90 | 180 | 270)
    : undefined;

  return {
    documentType,
    hasGst,
    suggestedRotation,
    supplier,
    items,
    totals: {
      subtotal: Number(parsed?.totals?.subtotal ?? subtotal),
      totalDiscount: parsed?.totals?.totalDiscount != null ? Number(parsed.totals.totalDiscount) : undefined,
      totalGst: Number(parsed?.totals?.totalGst ?? totalGst),
      adjustments: adjustments || undefined,
      grandTotal: Number(parsed?.totals?.grandTotal ?? grandTotal)
    }
  };
}

/**
 * Built-in High-Fidelity Demo Bills:
 * Allows shopkeepers and testing agents to test instant AI bill scanning
 * without needing an active Gemini API key or real paper bill.
 */
export const DEMO_PURCHASE_BILLS: {
  id: string;
  name: string;
  description: string;
  distributor: string;
  bill: ExtractedBill;
}[] = [];
