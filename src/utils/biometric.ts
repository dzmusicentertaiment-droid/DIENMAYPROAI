// WebAuthn Platform Biometric (Android Fingerprint / Face Unlock) & PIN Hash Utilities

export async function hashPin(pin: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const enc = new TextEncoder().encode(`dienmaypro_salt_${pin}`);
    const digest = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash if subtle crypto unavailable
  let h = 2166136261;
  for (let i = 0; i < pin.length; i++) {
    h ^= pin.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !window.PublicKeyCredential ||
    typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
  ) {
    return false;
  }
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(base64url: string): ArrayBuffer {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function registerBiometricCredential(storeName: string): Promise<{
  ok: boolean;
  credentialId?: string;
  error?: string;
}> {
  try {
    const available = await isPlatformBiometricAvailable();
    if (!available) {
      return {
        ok: false,
        error:
          'Thiết bị hoặc trình duyệt trong khung xem thử chưa bật cảm biến sinh trắc học. Khi mở trực tiếp trên Chrome Android (Xiaomi 17 Pro Max), bạn có thể bật vân tay/khuôn mặt hệ thống.',
      };
    }

    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: storeName || 'Điện Máy Pro',
        },
        user: {
          id: userId,
          name: 'chu-cua-hang',
          displayName: 'Chủ cửa hàng Điện Máy Pro',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { ok: false, error: 'Đã hủy đăng ký vân tay / khuôn mặt.' };
    }

    return {
      ok: true,
      credentialId: bufferToBase64Url(credential.rawId),
    };
  } catch (err: unknown) {
    const errorObj = err as { name?: string; message?: string };
    if (errorObj?.name === 'NotAllowedError') {
      return {
        ok: false,
        error:
          'Chưa cấp quyền sinh trắc học hoặc trình duyệt đang chạy trong khung nhúng. Bạn vẫn có thể dùng mã PIN 6 số để khóa an toàn.',
      };
    }
    return {
      ok: false,
      error: errorObj?.message || 'Không thể kích hoạt vân tay/khuôn mặt trên thiết bị này.',
    };
  }
}

export async function verifyBiometricCredential(credentialId: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            type: 'public-key',
            id: base64UrlToBuffer(credentialId),
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    if (!assertion) {
      return { ok: false, error: 'Xác thực không thành công.' };
    }
    return { ok: true };
  } catch (err: unknown) {
    const errorObj = err as { name?: string; message?: string };
    if (errorObj?.name === 'NotAllowedError') {
      return { ok: false, error: 'Đã hủy quét vân tay / khuôn mặt. Vui lòng thử lại hoặc nhập mã PIN.' };
    }
    return { ok: false, error: errorObj?.message || 'Không thể xác thực sinh trắc học.' };
  }
}
