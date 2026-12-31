import type { Product } from '../types';

export type ScaleBarcodeMode = 'weight_grams' | 'price_paise';

export interface ScaleBarcodeDecodeResult {
  prefix: string;
  pluCode: string;
  pluTrimmed: string;
  mode: ScaleBarcodeMode;
  weightKg?: number;
  grams?: number;
  priceRupees?: number;
}

export function isValidEan13CheckDigit(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(code[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === Number(code[12]);
}

export function parseScalePrefixes(raw?: string): string[] {
  if (!raw || !raw.trim()) return ['20', '21', '22', '27', '29'];
  return raw
    .split(',')
    .map((p) => p.trim())
    .filter((p) => /^\d{2}$/.test(p));
}

export function decodeScaleBarcode(
  rawCode: string,
  options?: { prefixes?: string[]; mode?: ScaleBarcodeMode }
): ScaleBarcodeDecodeResult | null {
  const clean = rawCode.trim().replace(/[\s\r\n\t>]+/g, '');
  if (!/^\d{13}$/.test(clean)) return null;
  if (!isValidEan13CheckDigit(clean)) return null;

  const prefix = clean.slice(0, 2);
  const allowedPrefixes = options?.prefixes && options.prefixes.length > 0
    ? options.prefixes
    : ['20', '21', '22', '27', '29'];
  if (!allowedPrefixes.includes(prefix)) return null;

  const pluCode = clean.slice(2, 7);
  const pluTrimmed = pluCode.replace(/^0+/, '') || '0';
  const valueDigits = parseInt(clean.slice(7, 12), 10);
  if (!Number.isFinite(valueDigits) || valueDigits <= 0) return null;

  const mode: ScaleBarcodeMode = options?.mode || 'weight_grams';
  if (mode === 'price_paise') {
    return {
      prefix,
      pluCode,
      pluTrimmed,
      mode,
      priceRupees: Number((valueDigits / 100).toFixed(2)),
    };
  }

  return {
    prefix,
    pluCode,
    pluTrimmed,
    mode: 'weight_grams',
    grams: valueDigits,
    weightKg: Number((valueDigits / 1000).toFixed(3)),
  };
}

export function findProductForScalePlu(
  products: Product[],
  pluCode: string,
  pluTrimmed: string
): Product | undefined {
  const targets = new Set([pluCode.toLowerCase(), pluTrimmed.toLowerCase()]);
  return products.find((p) => {
    const sku = (p.sku || '').trim().toLowerCase();
    const barcode = (p.barcode || '').trim().toLowerCase();
    const altMatch = (p.alternateBarcodes || []).some((b) => targets.has(b.trim().toLowerCase()));
    return (sku && targets.has(sku)) || (barcode && targets.has(barcode)) || altMatch;
  });
}

export function resolveScaleItemQty(
  product: Product,
  decoded: ScaleBarcodeDecodeResult
): number {
  if (decoded.mode === 'price_paise' && decoded.priceRupees && product.saleRate > 0) {
    return Math.max(0.001, Number((decoded.priceRupees / product.saleRate).toFixed(3)));
  }
  const kg = decoded.weightKg || 0;
  if (product.unit === 'Gm') {
    return decoded.grams || Math.round(kg * 1000);
  }
  return kg;
}
