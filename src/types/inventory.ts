export const APP_VERSION = 'Dienmaypro_ai v1.0';

export type AssetType = 'hang_hoa' | 'hang_doi_tac' | 'tai_san';

export type ProductCondition = 'moi' | 'trung_bay' | 'cu';

export type ProductStockStatus = 'in_stock' | 'sold' | 'delivering' | 'warranty' | 'defective';

export const PRODUCT_STOCK_STATUS_OPTIONS: Array<{
  value: ProductStockStatus;
  label: string;
}> = [
  { value: 'in_stock', label: 'Còn hàng' },
  { value: 'sold', label: 'Đã bán' },
  { value: 'delivering', label: 'Đang giao' },
  { value: 'warranty', label: 'Hàng bảo hành' },
  { value: 'defective', label: 'Hàng lỗi' },
];

export function getProductStockStatusLabel(status?: ProductStockStatus, quantity?: number): string {
  const resolved = status || (typeof quantity === 'number' && quantity <= 0 ? 'sold' : 'in_stock');
  switch (resolved) {
    case 'sold':
      return 'Đã bán';
    case 'delivering':
      return 'Đang giao';
    case 'warranty':
      return 'Hàng bảo hành';
    case 'defective':
      return 'Hàng lỗi';
    case 'in_stock':
    default:
      return 'Còn hàng';
  }
}

export const PRODUCT_CONDITION_OPTIONS: Array<{
  value: ProductCondition;
  label: string;
  shortLabel: string;
}> = [
  { value: 'moi', label: 'Hàng mới 100%', shortLabel: 'Mới 100%' },
  { value: 'trung_bay', label: 'Hàng trưng bày', shortLabel: 'Trưng bày' },
  { value: 'cu', label: 'Hàng cũ / Đã sử dụng', shortLabel: 'Hàng cũ' },
];

export function getProductConditionLabel(condition?: ProductCondition): string {
  switch (condition) {
    case 'trung_bay':
      return 'Hàng trưng bày';
    case 'cu':
      return 'Hàng cũ';
    case 'moi':
    default:
      return 'Mới 100%';
  }
}

export interface SerialRecord {
  serial: string;
  status: 'in_stock' | 'sold';
  soldAt?: string;
  invoiceCode?: string;
  customerName?: string;
  customerPhone?: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface AssetRepairLog {
  id: string;
  date: string;
  note: string;
  cost: number;
}

export interface ProductItem {
  id: string;
  category: string;
  model: string;
  description: string;
  aiSources?: GroundingSource[];
  photos: string[]; // photos[0] is primary avatar photo (max 5)
  intendedPrice: number; // VND
  promoPrice?: number; // VND optional promotional price
  importPrice?: number; // VND optional
  importDate: string; // YYYY-MM-DD
  supplier: string; // Đơn vị nhập
  warrantyMonths: number;
  serials: SerialRecord[];
  quantity: number; // available stock count
  assetType: AssetType;
  partnerName?: string; // Tên đối tác chủ hàng khi assetType === 'hang_doi_tac'
  condition?: ProductCondition;
  inventoryStatus?: ProductStockStatus;
  repairLogs?: AssetRepairLog[];
  depreciationNote?: string;
  importBillCode?: string;
  importBillPhotos?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AccessoryPreset {
  id: string;
  category: string; // e.g., 'Tivi', 'Máy lạnh', 'Máy giặt', 'All'
  name: string;
  defaultPrice: number;
}

export interface PromoPreset {
  id: string;
  label: string;
  isDefault?: boolean;
}

export interface SaleInvoiceItem {
  productId?: string;
  name: string;
  category: string;
  model: string;
  quantity: number;
  unitPrice: number;
  serials: string[];
  warrantyMonths: number;
  condition?: ProductCondition;
  importDate?: string;
  supplier?: string;
  importPrice?: number;
  importBillCode?: string;
  importBillPhotos?: string[];
  isAccessory?: boolean;
}

export interface BrandWarrantyPolicy {
  id: string;
  brandName: string;
  hotline: string;
  defaultMonths: number;
  warrantyType: 'electronic' | 'address';
  warrantyAddress: string;
  rules: string;
  updatedAt: string;
}

export interface InstallerTechnician {
  id: string;
  name: string;
  phone: string;
  area?: string;
  specialty?: string;
  note?: string;
  isActive: boolean;
  isDefaultOnBill?: boolean;
  updatedAt: string;
}

export interface SupermarketPartnerStaff {
  id: string;
  supermarketName: string;
  branch: string;
  staffName: string;
  phone: string;
  position?: string;
  note?: string;
  isActive: boolean;
  updatedAt: string;
}

export type PaymentMethodType = 'cash' | 'transfer' | 'card';

export interface PaymentMethodSplit {
  method: PaymentMethodType;
  amount: number;
}

export interface InvoiceEditLog {
  editedAt: string;
  note: string;
  actorName?: string;
}

export interface SaleInvoice {
  id: string;
  invoiceCode: string;
  documentType?: 'invoice' | 'quote';
  quoteValidDays?: number;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryFee: number;
  installationFee?: number;
  discountAmount?: number;
  deliveryTime: string; // e.g. '2026-11-28T14:30'
  items: SaleInvoiceItem[];
  subtotal: number;
  totalAmount: number;
  paymentMethods?: PaymentMethodSplit[];
  paidAmount?: number;
  debtAmount?: number;
  status?: 'completed' | 'cancelled';
  cancelReason?: string;
  cancelledAt?: string;
  editHistory?: InvoiceEditLog[];
  // Manual revenue & profit verification fields (internal only)
  manualRevenueOverride?: number;
  actualShippingCost?: number;
  otherExpenseCost?: number;
  manualProfitCheck?: number;
  profitCheckNote?: string;
  profitVerified?: boolean;
  profitVerifiedAt?: string;
  warrantyNote: string;
  brandWarranties?: Array<{
    brandName: string;
    hotline: string;
    defaultMonths: number;
    warrantyType: 'electronic' | 'address';
    warrantyAddress: string;
    rules: string;
  }>;
  installerContacts?: Array<{
    name: string;
    phone: string;
    area?: string;
    specialty?: string;
    note?: string;
  }>;
  storeName: string;
  storePhone: string;
  storeAddress: string;
  storeLogo?: string;
  invoiceFooterNote?: string;
  paymentQr?: {
    mode: 'vietqr' | 'custom_image';
    bankBin?: string;
    bankName?: string;
    bankAccountNumber?: string;
    bankAccountName?: string;
    customQrImage?: string;
  };
}

export interface DealerQuoteSheet {
  name: string;
  headers: string[];
  rows: string[][];
}

export interface DealerQuoteFile {
  id: string;
  fileType?: 'excel' | 'image';
  fileName: string;
  supplierName: string;
  uploadedAt: string;
  sheets: DealerQuoteSheet[];
  images?: string[];
  note?: string;
}

export type StaffRole = 'owner' | 'manager' | 'sales' | 'warehouse';

export type AppThemeMode = 'dark' | 'light';

export type LicensePlanId = 'admin' | 'trial_7d' | '1_month' | '1_year' | 'lifetime';

export type LicenseFeatureScope =
  | 'all'
  | 'import'
  | 'sale'
  | 'inventory'
  | 'social'
  | 'quotes'
  | 'revenue'
  | 'google';

export interface DeviceActivationInfo {
  deviceId: string;
  deviceLabel?: string;
  activatedAt: string;
  expiresAt: string | null;
}

export interface LicenseActivationState {
  activated: boolean;
  role: 'admin' | 'customer';
  planId: LicensePlanId;
  planLabel: string;
  keyMask: string;
  keyId: string;
  holderName: string;
  deviceId?: string;
  activatedAt: string;
  expiresAt: string | null;
  allowedFeatures: LicenseFeatureScope[];
  signature?: string;
}

export interface IssuedLicenseRecord {
  id: string;
  key: string;
  holderName: string;
  holderPhone?: string;
  planId: Exclude<LicensePlanId, 'admin'>;
  planLabel: string;
  durationDays: number | null;
  maxDevices?: number;
  deviceActivations?: Record<string, DeviceActivationInfo>;
  allowedFeatures: LicenseFeatureScope[];
  status: 'unused' | 'active' | 'revoked' | 'expired';
  createdAt: string;
  activatedAt?: string;
  expiresAt?: string | null;
  note?: string;
}

export interface AppApkReleaseInfo {
  available: boolean;
  source: 'uploaded' | 'external' | 'none';
  fileName?: string;
  version?: string;
  notes?: string;
  sizeBytes?: number;
  uploadedAt?: string;
  downloadUrl?: string;
  externalUrl?: string;
  publicAppUrl?: string;
}

export interface SecuritySettings {
  lockEnabled: boolean;
  pinHash: string;
  biometricEnabled: boolean;
  biometricCredentialId?: string;
  storeName: string;
  ownerName: string;
  storePhone: string;
  storeAddress: string;
  storeLogo?: string;
  invoiceFooterNote?: string;
  qrPaymentEnabled?: boolean;
  qrMode?: 'vietqr' | 'custom_image';
  bankBin?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  customBankQrImage?: string;
  activeStaffName?: string;
  activeStaffRole?: StaffRole;
  hideCostPriceForStaff?: boolean;
  autoLockMinutes?: number;
  pinChangedFromDefault?: boolean;
  pinnedNavIds?: string[];
  themeMode?: AppThemeMode;
  license?: LicenseActivationState;
}

export interface StockAuditEntry {
  id: string;
  timestamp: string;
  actorName: string;
  action: 'import' | 'sale' | 'edit_invoice' | 'cancel_invoice' | 'edit_product' | 'delete_product' | 'stock_adjust';
  summary: string;
}

export interface CustomerOverrideRecord {
  key: string;
  customName?: string;
  customPhone?: string;
  customAddress?: string;
  note?: string;
  updatedAt: string;
}

export interface FacebookGroupLink {
  id: string;
  name: string;
  url: string;
  targetType: 'group' | 'page';
  selected: boolean;
  lastPostedAt?: string;
}

export interface FacebookOAuthUser {
  id: string;
  name: string;
  avatarUrl?: string;
}

export interface FacebookOAuthTarget {
  id: string;
  name: string;
  targetType: 'page' | 'group';
  category?: string;
  url: string;
  canPublishDirect: boolean;
}

export interface GoogleSyncRecord {
  key: string;
  driveFileId?: string;
  driveWebViewLink?: string;
  photosMediaItemId?: string;
  photosProductUrl?: string;
  syncedAt: string;
}

export interface GoogleSyncManifest {
  driveRootFolderId?: string;
  driveBackupsFolderId?: string;
  driveProductPhotosFolderId?: string;
  driveImportBillsFolderId?: string;
  driveDealerQuotesFolderId?: string;
  photosProductAlbumId?: string;
  photosProductAlbumUrl?: string;
  photosBillAlbumId?: string;
  photosBillAlbumUrl?: string;
  lastDataSyncAt?: string;
  lastPhotosSyncAt?: string;
  syncedItems: Record<string, GoogleSyncRecord>;
}

export interface GoogleSiteConfig {
  siteUrl: string;
  editUrl?: string;
  headline: string;
  introText: string;
  onlyInStock: boolean;
  showPrices: boolean;
  customSelection?: boolean;
  selectedProductIds?: string[];
  lastPublishedAt?: string;
  driveHtmlFileId?: string;
  driveHtmlWebViewLink?: string;
}

export interface PublicCatalogItem {
  id: string;
  category: string;
  model: string;
  description: string;
  photos: string[];
  intendedPrice: number;
  warrantyMonths: number;
  condition?: ProductCondition;
  quantity: number;
}

export interface PublicCatalogPayload {
  updatedAt: string;
  storeName: string;
  storePhone: string;
  storeAddress: string;
  storeLogo?: string;
  googleSiteUrl?: string;
  headline: string;
  introText: string;
  showPrices: boolean;
  items: PublicCatalogItem[];
}

export type ActiveTab = 'menu' | 'import' | 'sale' | 'inventory' | 'social' | 'quotes';

export type InventorySubTab =
  | 'hang_hoa'
  | 'hang_doi_tac'
  | 'tai_san'
  | 'doanh_thu'
  | 'bill_nhap'
  | 'khach_hang'
  | 'lich_su'
  | 'lich_su_kho'
  | 'doi_tac_sieu_thi'
  | 'bao_hanh_hang'
  | 'cong_tac_vien'
  | 'google_site'
  | 'dong_bo_google'
  | 'backup_chuyen_may'
  | 'quan_tri_key'
  | 'huong_dan'
  | 'cai_dat';

export interface SingleFileBackupStats {
  productCount: number;
  invoiceCount: number;
  customerQuoteCount: number;
  dealerQuoteCount: number;
  embeddedImageCount: number;
  productPhotoCount: number;
  importBillPhotoCount: number;
  quoteImageCount: number;
  hasStoreLogo: boolean;
  hasCustomQr: boolean;
}

export type BackupRestoreMode = 'replace' | 'merge';

export interface BackupInspectionSummary {
  formatVersion: number;
  isSingleBundle: boolean;
  isCompressed: boolean;
  fileName: string;
  fileSizeBytes: number;
  exportedAt?: string;
  appVersion?: string;
  storeName: string;
  productCount: number;
  invoiceCount: number;
  customerQuoteCount: number;
  dealerQuoteCount: number;
  embeddedImageCount: number;
  productPhotoCount: number;
  importBillPhotoCount: number;
  quoteImageCount: number;
  hasStoreLogo: boolean;
  hasCustomQr: boolean;
  hasSecurityLockData: boolean;
  rawPayload: Record<string, unknown>;
}

export const STORE_LOGO_PATH =
  '/assets/aistudio/Generate_a_new_image_matching_the_description_below._Use_the_attached_image_20261126_211518_0000_a1eab92e.png';

export const DEFAULT_INVOICE_FOOTER_NOTE =
  'Cám ơn quý khách đã mua hàng ũng hộ shop\nHẹn gặp lại!';

