export function formatVND(amount: number): string {
  if (!Number.isFinite(amount)) return '0 ₫';
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + ' ₫';
}

export function formatNumberInput(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  return new Intl.NumberFormat('vi-VN').format(Number(digits));
}

export function parseVNDInput(value: string): number {
  const digits = value.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

export function formatSignedNumberInput(value: string): string {
  const trimmed = value.trim();
  const isNeg = trimmed.startsWith('-');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return isNeg ? '-' : '';
  const formatted = new Intl.NumberFormat('vi-VN').format(Number(digits));
  return isNeg ? `-${formatted}` : formatted;
}

export function parseSignedVNDInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed === '-') return null;
  const isNeg = trimmed.startsWith('-');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  const num = Number(digits);
  return isNeg ? -num : num;
}

export function getTodayISO(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60 * 1000);
  return local.toISOString().split('T')[0];
}

export function getDefaultDeliveryDateTime(): string {
  const now = new Date();
  now.setHours(now.getHours() + 2);
  now.setMinutes(0, 0, 0);
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

export function formatDateVN(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('T')[0].split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTimeVN(isoDateTime: string): string {
  if (!isoDateTime) return '';
  const [datePart, timePart] = isoDateTime.split('T');
  const dateVN = formatDateVN(datePart);
  if (!timePart) return dateVN;
  return `${timePart.slice(0, 5)} · ${dateVN}`;
}

export function addMonthsToDateVN(isoDate: string, months: number): string {
  const d = new Date(isoDate || getTodayISO());
  if (Number.isNaN(d.getTime())) return '';
  d.setMonth(d.getMonth() + months);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function generateInvoiceCode(): string {
  const today = getTodayISO().replace(/-/g, '');
  const rand = String(Math.floor(100 + Math.random() * 900));
  return `HD-${today}-${rand}`;
}

export function generateQuoteCode(): string {
  const today = getTodayISO().replace(/-/g, '');
  const rand = String(Math.floor(100 + Math.random() * 900));
  return `BG-${today}-${rand}`;
}

export function normalizeVietnameseText(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function getWarrantyExpiryISO(isoDate: string, months: number): string {
  const d = new Date(isoDate || getTodayISO());
  if (Number.isNaN(d.getTime())) return '';
  d.setMonth(d.getMonth() + months);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDaysUntilISO(targetIsoDate: string): number {
  if (!targetIsoDate) return 9999;
  const today = new Date(getTodayISO() + 'T00:00:00');
  const target = new Date(targetIsoDate.split('T')[0] + 'T00:00:00');
  if (Number.isNaN(target.getTime())) return 9999;
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

