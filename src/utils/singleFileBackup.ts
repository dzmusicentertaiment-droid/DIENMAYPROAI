import {
  applyRestoredBackupPayload,
  collectFullBackupSnapshot,
} from '../db/storage';
import {
  APP_VERSION,
  BackupInspectionSummary,
  BackupRestoreMode,
  DealerQuoteFile,
  ProductItem,
  SaleInvoice,
  SecuritySettings,
  SingleFileBackupStats,
  STORE_LOGO_PATH,
} from '../types/inventory';

const ASSET_REF_PREFIX = '@asset:';

export type SingleFileExportFormat = 'json' | 'dmpro';

export interface SingleFileExportProgress {
  current: number;
  total: number;
  label: string;
}

export interface SingleFileExportResult {
  blob: Blob;
  fileName: string;
  stats: SingleFileBackupStats;
  warningsCount: number;
}

export function isGzipCompressionSupported(): boolean {
  return (
    typeof CompressionStream !== 'undefined' &&
    typeof DecompressionStream !== 'undefined'
  );
}

export function formatBytesVN(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sanitizeFilenameSlug(input: string): string {
  const ascii = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return ascii || 'DienMay';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Không đọc được dữ liệu ảnh.'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Lỗi đọc blob ảnh.'));
    reader.readAsDataURL(blob);
  });
}

async function inlineImageToDataUrl(
  src: string,
  cache: Map<string, string>,
  onFail: () => void
): Promise<string> {
  const trimmed = (src || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:')) {
    return trimmed;
  }
  const cached = cache.get(trimmed);
  if (cached !== undefined) {
    return cached;
  }
  try {
    const resp = await fetch(trimmed);
    if (!resp.ok) {
      onFail();
      cache.set(trimmed, trimmed);
      return trimmed;
    }
    const blob = await resp.blob();
    if (!blob.type.startsWith('image/') && blob.size === 0) {
      onFail();
      cache.set(trimmed, trimmed);
      return trimmed;
    }
    const dataUrl = await blobToDataUrl(blob);
    cache.set(trimmed, dataUrl);
    return dataUrl;
  } catch {
    onFail();
    cache.set(trimmed, trimmed);
    return trimmed;
  }
}

interface AssetRegistry {
  valueToRef: Map<string, string>;
  assets: Record<string, string>;
  counter: number;
}

function registerAssetValue(value: string, registry: AssetRegistry): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return '';
  // Deduplicate embedded data URIs & long image URLs so repeated logos/QRs are stored only once
  if (trimmed.startsWith('data:') || trimmed.length > 96) {
    const existing = registry.valueToRef.get(trimmed);
    if (existing) return existing;
    registry.counter += 1;
    const key = `img_${registry.counter}`;
    const ref = `${ASSET_REF_PREFIX}${key}`;
    registry.assets[key] = trimmed;
    registry.valueToRef.set(trimmed, ref);
    return ref;
  }
  return trimmed;
}

export function estimateLiveBackupStats(
  products: ProductItem[],
  invoices: SaleInvoice[],
  customerQuotes: SaleInvoice[],
  quotes: DealerQuoteFile[],
  settings: SecuritySettings
): SingleFileBackupStats {
  let productPhotoCount = 0;
  let importBillPhotoCount = 0;
  let quoteImageCount = 0;
  const uniqueImages = new Set<string>();

  for (const p of products) {
    for (const src of p.photos || []) {
      if (src) {
        productPhotoCount += 1;
        uniqueImages.add(src);
      }
    }
    for (const src of p.importBillPhotos || []) {
      if (src) {
        importBillPhotoCount += 1;
        uniqueImages.add(src);
      }
    }
  }

  for (const q of quotes) {
    for (const src of q.images || []) {
      if (src) {
        quoteImageCount += 1;
        uniqueImages.add(src);
      }
    }
  }

  const allInvoices = [...invoices, ...customerQuotes];
  for (const inv of allInvoices) {
    if (inv.storeLogo) uniqueImages.add(inv.storeLogo);
    if (inv.paymentQr?.customQrImage) uniqueImages.add(inv.paymentQr.customQrImage);
    for (const item of inv.items || []) {
      for (const src of item.importBillPhotos || []) {
        if (src) uniqueImages.add(src);
      }
    }
  }

  const logoSrc = settings.storeLogo || STORE_LOGO_PATH;
  const hasStoreLogo = Boolean(logoSrc);
  if (logoSrc) uniqueImages.add(logoSrc);

  const hasCustomQr = Boolean(settings.customBankQrImage);
  if (settings.customBankQrImage) uniqueImages.add(settings.customBankQrImage);

  return {
    productCount: products.length,
    invoiceCount: invoices.length,
    customerQuoteCount: customerQuotes.length,
    dealerQuoteCount: quotes.length,
    embeddedImageCount: uniqueImages.size,
    productPhotoCount,
    importBillPhotoCount,
    quoteImageCount,
    hasStoreLogo,
    hasCustomQr,
  };
}

async function gzipString(text: string): Promise<Blob> {
  const inputBlob = new Blob([text], { type: 'application/json' });
  const cs = new CompressionStream('gzip');
  const compressedStream = inputBlob.stream().pipeThrough(cs);
  return new Response(compressedStream).blob();
}

async function gunzipToString(buffer: ArrayBuffer): Promise<string> {
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([buffer]).stream().pipeThrough(ds);
  return new Response(stream).text();
}

export async function createSingleFileBackupPackage(options: {
  format?: SingleFileExportFormat;
  onProgress?: (progress: SingleFileExportProgress) => void;
} = {}): Promise<SingleFileExportResult> {
  const format: SingleFileExportFormat = options.format || 'json';
  const onProgress = options.onProgress;

  onProgress?.({ current: 0, total: 1, label: 'Đang đọc cơ sở dữ liệu...' });
  const data = await collectFullBackupSnapshot();

  // Gather all unique image sources that may need fetching/inlining
  const allImageSources: string[] = [];
  const collectSrc = (src?: string) => {
    if (src && src.trim()) allImageSources.push(src.trim());
  };

  for (const p of data.products) {
    (p.photos || []).forEach(collectSrc);
    (p.importBillPhotos || []).forEach(collectSrc);
  }
  for (const q of data.quotes) {
    (q.images || []).forEach(collectSrc);
  }
  for (const inv of [...data.invoices, ...data.customerQuotes]) {
    collectSrc(inv.storeLogo);
    collectSrc(inv.paymentQr?.customQrImage);
    for (const item of inv.items || []) {
      (item.importBillPhotos || []).forEach(collectSrc);
    }
  }
  const resolvedLogoSrc = data.settings.storeLogo || STORE_LOGO_PATH;
  collectSrc(resolvedLogoSrc);
  collectSrc(data.settings.customBankQrImage);

  const uniqueSources = Array.from(new Set(allImageSources));
  const inlineCache = new Map<string, string>();
  let warningsCount = 0;

  for (let i = 0; i < uniqueSources.length; i++) {
    const src = uniqueSources[i];
    onProgress?.({
      current: i + 1,
      total: Math.max(uniqueSources.length, 1),
      label: `Đang đóng gói ảnh (${i + 1}/${uniqueSources.length})...`,
    });
    await inlineImageToDataUrl(src, inlineCache, () => {
      warningsCount += 1;
    });
  }

  const registry: AssetRegistry = {
    valueToRef: new Map(),
    assets: {},
    counter: 0,
  };

  const inlineAndRegister = async (src?: string): Promise<string | undefined> => {
    if (!src || !src.trim()) return undefined;
    const inlined = await inlineImageToDataUrl(src, inlineCache, () => {});
    if (!inlined) return undefined;
    return registerAssetValue(inlined, registry);
  };

  let productPhotoCount = 0;
  let importBillPhotoCount = 0;
  let quoteImageCount = 0;

  const packagedProducts: ProductItem[] = [];
  for (const p of data.products) {
    const photos: string[] = [];
    for (const src of p.photos || []) {
      const ref = await inlineAndRegister(src);
      if (ref) {
        photos.push(ref);
        productPhotoCount += 1;
      }
    }
    const importBillPhotos: string[] = [];
    for (const src of p.importBillPhotos || []) {
      const ref = await inlineAndRegister(src);
      if (ref) {
        importBillPhotos.push(ref);
        importBillPhotoCount += 1;
      }
    }
    packagedProducts.push({
      ...p,
      photos,
      ...(importBillPhotos.length > 0 ? { importBillPhotos } : { importBillPhotos: undefined }),
    });
  }

  const packageInvoiceList = async (list: SaleInvoice[]): Promise<SaleInvoice[]> => {
    const out: SaleInvoice[] = [];
    for (const inv of list) {
      const storeLogoRef = await inlineAndRegister(inv.storeLogo);
      const customQrRef = await inlineAndRegister(inv.paymentQr?.customQrImage);
      const items = [];
      for (const item of inv.items || []) {
        const itemBills: string[] = [];
        for (const src of item.importBillPhotos || []) {
          const ref = await inlineAndRegister(src);
          if (ref) itemBills.push(ref);
        }
        items.push({
          ...item,
          ...(itemBills.length > 0 ? { importBillPhotos: itemBills } : {}),
        });
      }
      out.push({
        ...inv,
        ...(storeLogoRef ? { storeLogo: storeLogoRef } : {}),
        ...(inv.paymentQr
          ? {
              paymentQr: {
                ...inv.paymentQr,
                ...(customQrRef ? { customQrImage: customQrRef } : {}),
              },
            }
          : {}),
        items,
      });
    }
    return out;
  };

  const packagedInvoices = await packageInvoiceList(data.invoices);
  const packagedCustomerQuotes = await packageInvoiceList(data.customerQuotes);

  const packagedQuotes: DealerQuoteFile[] = [];
  for (const q of data.quotes) {
    const images: string[] = [];
    for (const src of q.images || []) {
      const ref = await inlineAndRegister(src);
      if (ref) {
        images.push(ref);
        quoteImageCount += 1;
      }
    }
    packagedQuotes.push({
      ...q,
      ...(images.length > 0 ? { images } : {}),
    });
  }

  const packagedStoreLogo = await inlineAndRegister(resolvedLogoSrc);
  const packagedBankQr = await inlineAndRegister(data.settings.customBankQrImage);

  const stats: SingleFileBackupStats = {
    productCount: packagedProducts.length,
    invoiceCount: packagedInvoices.length,
    customerQuoteCount: packagedCustomerQuotes.length,
    dealerQuoteCount: packagedQuotes.length,
    embeddedImageCount: Object.keys(registry.assets).length,
    productPhotoCount,
    importBillPhotoCount,
    quoteImageCount,
    hasStoreLogo: Boolean(packagedStoreLogo),
    hasCustomQr: Boolean(packagedBankQr),
  };

  const payload = {
    format: 'dienmaypro-single-bundle',
    version: 4,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    stats,
    assets: registry.assets,
    products: packagedProducts,
    invoices: packagedInvoices,
    customerQuotes: packagedCustomerQuotes,
    quotes: packagedQuotes,
    categories: data.categories,
    suppliers: data.suppliers,
    brandWarranties: data.brandWarranties,
    installerTechnicians: data.installerTechnicians,
    supermarketPartners: data.supermarketPartners,
    accessoryPresets: data.accessoryPresets,
    promoPresets: data.promoPresets,
    auditLogs: data.auditLogs,
    customerOverrides: data.customerOverrides,
    facebookGroups: data.facebookGroups,
    googleSiteConfig: data.googleSiteConfig,
    googleSyncManifest: data.googleSyncManifest,
    storeProfile: {
      storeName: data.settings.storeName,
      ownerName: data.settings.ownerName,
      storePhone: data.settings.storePhone,
      storeAddress: data.settings.storeAddress,
      storeLogo: packagedStoreLogo,
      invoiceFooterNote: data.settings.invoiceFooterNote,
      qrPaymentEnabled: data.settings.qrPaymentEnabled,
      qrMode: data.settings.qrMode,
      bankBin: data.settings.bankBin,
      bankName: data.settings.bankName,
      bankAccountNumber: data.settings.bankAccountNumber,
      bankAccountName: data.settings.bankAccountName,
      customBankQrImage: packagedBankQr,
      pinnedNavIds: data.settings.pinnedNavIds,
      themeMode: data.settings.themeMode || 'dark',
    },
    securityConfig: {
      lockEnabled: data.settings.lockEnabled,
      pinHash: data.settings.pinHash,
      pinChangedFromDefault: data.settings.pinChangedFromDefault,
      autoLockMinutes: data.settings.autoLockMinutes,
      hideCostPriceForStaff: data.settings.hideCostPriceForStaff,
    },
  };

  onProgress?.({
    current: Math.max(uniqueSources.length, 1),
    total: Math.max(uniqueSources.length, 1),
    label: format === 'dmpro' ? 'Đang nén gói backup siêu gọn...' : 'Đang tạo 1 file backup duy nhất...',
  });

  const jsonText = JSON.stringify(payload);
  const storeSlug = sanitizeFilenameSlug(data.settings.storeName || 'DienMaySieuRe');
  const now = new Date();
  const datePart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}`;

  if (format === 'dmpro' && isGzipCompressionSupported()) {
    const compressedBlob = await gzipString(jsonText);
    return {
      blob: compressedBlob,
      fileName: `${storeSlug}_ChuyenMay_${datePart}.dmpro`,
      stats,
      warningsCount,
    };
  }

  return {
    blob: new Blob([jsonText], { type: 'application/json;charset=utf-8' }),
    fileName: `${storeSlug}_ChuyenMay_${datePart}.json`,
    stats,
    warningsCount,
  };
}

export async function inspectBackupFile(file: File): Promise<BackupInspectionSummary> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;

  let text: string;
  if (isGzip) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error(
        'Trình duyệt trên máy này chưa hỗ trợ giải nén file .dmpro. Vui lòng xuất file chuẩn (.json) từ máy cũ.'
      );
    }
    text = await gunzipToString(buffer);
  } else {
    text = new TextDecoder('utf-8').decode(bytes);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('File được chọn không đúng định dạng sao lưu của ứng dụng.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Cấu trúc dữ liệu bên trong file sao lưu không hợp lệ.');
  }

  const hasValidKeys =
    Array.isArray(parsed.products) ||
    Array.isArray(parsed.invoices) ||
    Array.isArray(parsed.quotes) ||
    Array.isArray(parsed.categories) ||
    Boolean(parsed.storeProfile && typeof parsed.storeProfile === 'object');

  if (!hasValidKeys) {
    throw new Error('Không tìm thấy dữ liệu kho hàng hoặc cửa hàng trong file này.');
  }

  const products = Array.isArray(parsed.products) ? (parsed.products as ProductItem[]) : [];
  const invoices = Array.isArray(parsed.invoices) ? (parsed.invoices as SaleInvoice[]) : [];
  const customerQuotes = Array.isArray(parsed.customerQuotes)
    ? (parsed.customerQuotes as SaleInvoice[])
    : [];
  const quotes = Array.isArray(parsed.quotes) ? (parsed.quotes as DealerQuoteFile[]) : [];
  const storeProfile =
    parsed.storeProfile && typeof parsed.storeProfile === 'object'
      ? (parsed.storeProfile as Record<string, unknown>)
      : {};
  const assetsMap =
    parsed.assets && typeof parsed.assets === 'object' && !Array.isArray(parsed.assets)
      ? (parsed.assets as Record<string, string>)
      : null;

  let productPhotoCount = 0;
  let importBillPhotoCount = 0;
  let quoteImageCount = 0;
  const uniqueImages = new Set<string>();

  for (const p of products) {
    for (const s of p.photos || []) {
      if (s) {
        productPhotoCount += 1;
        uniqueImages.add(s);
      }
    }
    for (const s of p.importBillPhotos || []) {
      if (s) {
        importBillPhotoCount += 1;
        uniqueImages.add(s);
      }
    }
  }
  for (const q of quotes) {
    for (const s of q.images || []) {
      if (s) {
        quoteImageCount += 1;
        uniqueImages.add(s);
      }
    }
  }

  const hasStoreLogo = typeof storeProfile.storeLogo === 'string' && storeProfile.storeLogo.length > 0;
  const hasCustomQr =
    typeof storeProfile.customBankQrImage === 'string' &&
    storeProfile.customBankQrImage.length > 0;

  if (hasStoreLogo) uniqueImages.add(storeProfile.storeLogo as string);
  if (hasCustomQr) uniqueImages.add(storeProfile.customBankQrImage as string);

  const embeddedImageCount = assetsMap
    ? Object.keys(assetsMap).length
    : uniqueImages.size;

  return {
    formatVersion: typeof parsed.version === 'number' ? parsed.version : 1,
    isSingleBundle: parsed.format === 'dienmaypro-single-bundle',
    isCompressed: isGzip,
    fileName: file.name,
    fileSizeBytes: file.size,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : undefined,
    appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : undefined,
    storeName:
      typeof storeProfile.storeName === 'string' && storeProfile.storeName.trim()
        ? storeProfile.storeName
        : 'Cửa hàng điện máy',
    productCount: products.length,
    invoiceCount: invoices.length,
    customerQuoteCount: customerQuotes.length,
    dealerQuoteCount: quotes.length,
    embeddedImageCount,
    productPhotoCount,
    importBillPhotoCount,
    quoteImageCount,
    hasStoreLogo,
    hasCustomQr,
    hasSecurityLockData: Boolean(
      parsed.securityConfig && typeof parsed.securityConfig === 'object'
    ),
    rawPayload: parsed,
  };
}

export async function restoreInspectedBackup(
  inspection: BackupInspectionSummary,
  options: {
    mode: BackupRestoreMode;
    restoreSecurityLock: boolean;
  }
) {
  return applyRestoredBackupPayload(inspection.rawPayload, options);
}
