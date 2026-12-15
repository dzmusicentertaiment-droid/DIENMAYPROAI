import QRCode from 'qrcode';

export interface VietnamBankInfo {
  bin: string;
  shortName: string;
  name: string;
}

export const VIETNAM_BANKS: VietnamBankInfo[] = [
  { bin: '970422', shortName: 'MBBank', name: 'Ngân hàng TMCP Quân Đội (MB)' },
  { bin: '970436', shortName: 'Vietcombank', name: 'Ngân hàng Ngoại thương Việt Nam (VCB)' },
  { bin: '970407', shortName: 'Techcombank', name: 'Ngân hàng Kỹ thương Việt Nam (TCB)' },
  { bin: '970416', shortName: 'ACB', name: 'Ngân hàng Á Châu (ACB)' },
  { bin: '970418', shortName: 'BIDV', name: 'Ngân hàng Đầu tư & Phát triển (BIDV)' },
  { bin: '970415', shortName: 'VietinBank', name: 'Ngân hàng Công thương Việt Nam (CTG)' },
  { bin: '970405', shortName: 'Agribank', name: 'Ngân hàng Nông nghiệp & PTNT (Agribank)' },
  { bin: '970403', shortName: 'Sacombank', name: 'Ngân hàng Sài Gòn Thương Tín (STB)' },
  { bin: '970432', shortName: 'VPBank', name: 'Ngân hàng Việt Nam Thịnh Vượng (VPB)' },
  { bin: '970423', shortName: 'TPBank', name: 'Ngân hàng Tiên Phong (TPB)' },
  { bin: '970441', shortName: 'VIB', name: 'Ngân hàng Quốc tế Việt Nam (VIB)' },
  { bin: '970437', shortName: 'HDBank', name: 'Ngân hàng Phát triển TP.HCM (HDB)' },
  { bin: '970448', shortName: 'OCB', name: 'Ngân hàng Phương Đông (OCB)' },
  { bin: '970426', shortName: 'MSB', name: 'Ngân hàng Hàng Hải Việt Nam (MSB)' },
  { bin: '970443', shortName: 'SHB', name: 'Ngân hàng Sài Gòn - Hà Nội (SHB)' },
  { bin: '970440', shortName: 'SeABank', name: 'Ngân hàng Đông Nam Á (SeABank)' },
  { bin: '970431', shortName: 'Eximbank', name: 'Ngân hàng Xuất Nhập Khẩu (EIB)' },
  { bin: '970449', shortName: 'LPBank', name: 'Ngân hàng Lộc Phát Việt Nam (LPB)' },
  { bin: '970429', shortName: 'SCB', name: 'Ngân hàng Sài Gòn (SCB)' },
  { bin: '970454', shortName: 'BVBank', name: 'Ngân hàng Bản Việt (BVBank)' },
  { bin: '546034', shortName: 'Cake', name: 'Ngân hàng số Cake by VPBank' },
  { bin: '963388', shortName: 'Timo', name: 'Ngân hàng số Timo by BVBank' },
];

function formatTLV(id: string, value: string): string {
  const len = value.length.toString().padStart(2, '0');
  return `${id}${len}${value}`;
}

function crc16CCITT(str: string): string {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function sanitizeVietQRText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface VietQRPayloadParams {
  bankBin: string;
  accountNumber: string;
  amount?: number;
  description?: string;
}

/**
 * Builds an official EMVCo / NAPAS 247 VietQR payload string
 * compatible with all Vietnamese banking apps.
 */
export function buildVietQRPayload({
  bankBin,
  accountNumber,
  amount,
  description,
}: VietQRPayloadParams): string {
  const cleanBin = bankBin.replace(/\D/g, '').trim();
  const cleanAcc = accountNumber.replace(/\s+/g, '').trim();
  if (!cleanBin || !cleanAcc) return '';

  const roundedAmount = amount && amount > 0 ? Math.round(amount) : 0;
  const isDynamic = roundedAmount > 0;

  const beneficiaryInfo = formatTLV('00', cleanBin) + formatTLV('01', cleanAcc);
  const merchantAccountInfo =
    formatTLV('00', 'A000000727') +
    formatTLV('01', beneficiaryInfo) +
    formatTLV('02', 'QRIBFTTA');

  let payload =
    formatTLV('00', '01') +
    formatTLV('01', isDynamic ? '12' : '11') +
    formatTLV('38', merchantAccountInfo) +
    formatTLV('53', '704');

  if (isDynamic) {
    payload += formatTLV('54', String(roundedAmount));
  }

  payload += formatTLV('58', 'VN');

  const cleanDesc = description ? sanitizeVietQRText(description).slice(0, 50) : '';
  if (cleanDesc) {
    const additionalData = formatTLV('08', cleanDesc);
    payload += formatTLV('62', additionalData);
  }

  const withCrcPrefix = `${payload}6304`;
  const crc = crc16CCITT(withCrcPrefix);
  return `${withCrcPrefix}${crc}`;
}

export async function generateVietQRDataUrl(
  params: VietQRPayloadParams,
  width = 240
): Promise<string> {
  const payload = buildVietQRPayload(params);
  if (!payload) return '';
  return QRCode.toDataURL(payload, {
    width,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}

export function getBankShortName(bin?: string): string {
  if (!bin) return '';
  const found = VIETNAM_BANKS.find((b) => b.bin === bin);
  return found ? found.shortName : bin;
}
