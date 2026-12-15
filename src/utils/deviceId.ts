const DEVICE_ID_STORAGE_KEY = 'dmpro_device_id';
let fallbackMemoryDeviceId = '';

function generateDeviceId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randSeg = (len: number) => {
    let out = '';
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const arr = new Uint8Array(len);
      crypto.getRandomValues(arr);
      for (let i = 0; i < len; i++) {
        out += chars[arr[i] % chars.length];
      }
      return out;
    }
    for (let i = 0; i < len; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  };
  return `DMP-${randSeg(4)}-${randSeg(4)}`;
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[A-Z0-9-]{8,40}$/.test(existing.trim())) {
      return existing.trim();
    }
    const created = generateDeviceId();
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    if (!fallbackMemoryDeviceId) {
      fallbackMemoryDeviceId = generateDeviceId();
    }
    return fallbackMemoryDeviceId;
  }
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Thiết bị Web';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Điện thoại Android';
  if (/iPhone/i.test(ua)) return 'iPhone (iOS)';
  if (/iPad/i.test(ua)) return 'iPad (iPadOS)';
  if (/Windows/i.test(ua)) return 'Máy tính Windows';
  if (/Macintosh|Mac OS/i.test(ua)) return 'Máy tính Mac';
  if (/Linux/i.test(ua)) return 'Máy tính Linux';
  return 'Trình duyệt Web';
}

export function getRemainingDaysCeil(expiresAt: string | null | undefined): number | null {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return 0;
  return Math.ceil(ms / 86400000);
}
