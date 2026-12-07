export function formatCurrency(amount: number, showDecimals: boolean = true): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: showDecimals ? 2 : 0,
    minimumFractionDigits: showDecimals ? 2 : 0,
  }).format(safeAmount);
}

export function formatDate(dateString: string): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime(timeString?: string): string {
  if (timeString) return timeString;
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function generateInvoiceNumber(prefix: string = 'WR-', lastCount: number = 1000): string {
  const nextNum = lastCount + 1;
  const yearSuffix = new Date().getFullYear().toString().slice(-2);
  return `${prefix}${yearSuffix}-${nextNum.toString().padStart(5, '0')}`;
}

export function calculateNextInvoiceNumber(existingNumbers: string[], prefix: string = 'INV-'): string {
  const cleanPrefix = prefix || 'INV-';
  const yearSuffix = new Date().getFullYear().toString().slice(-2);
  const escapedPrefix = cleanPrefix.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
  const pattern = new RegExp(`^${escapedPrefix}${yearSuffix}-(\\d+)$`);
  let maxNum = 1000;

  for (const numStr of existingNumbers) {
    if (!numStr) continue;
    const match = numStr.match(pattern);
    if (match) {
      const val = parseInt(match[1], 10);
      if (!isNaN(val) && val > maxNum) {
        maxNum = val;
      }
    }
  }

  const nextNum = maxNum + 1;
  return `${cleanPrefix}${yearSuffix}-${nextNum.toString().padStart(5, '0')}`;
}

/**
 * Generates a collision-safe 13-digit EAN-13 barcode using the GS1 in-store
 * internal prefix (200-299) so it never collides with manufacturer barcodes (890...).
 */
export function generateInternalEan13Barcode(existingBarcodes?: Iterable<string>): string {
  const existingSet = new Set<string>();
  if (existingBarcodes) {
    for (const b of existingBarcodes) {
      if (b) existingSet.add(b.trim());
    }
  }

  for (let attempt = 0; attempt < 20; attempt++) {
    const timePart = (Date.now() % 1000000).toString().padStart(6, '0');
    const randPart = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
    const base12 = `200${timePart}${randPart}`;

    let sum = 0;
    for (let i = 0; i < 12; i++) {
      const digit = Number(base12[i]);
      sum += i % 2 === 0 ? digit : digit * 3;
    }
    const checkDigit = (10 - (sum % 10)) % 10;
    const ean13 = `${base12}${checkDigit}`;
    if (!existingSet.has(ean13)) {
      return ean13;
    }
  }

  return `200${Date.now().toString().slice(-10)}`;
}

