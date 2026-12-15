import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Building2,
  Camera,
  Check,
  ChevronRight,
  ClipboardList,
  Cloud,
  Database,
  Download,
  Edit3,
  Eye,
  FileArchive,
  FileText,
  Fingerprint,
  Globe,
  History,
  ImagePlus,
  KeyRound,
  LayoutGrid,
  Loader2,
  Lock,
  Moon,
  Package,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  compressImageFile,
  DEFAULT_ACCESSORY_PRESETS,
} from '../db/storage';
import {
  createSingleFileBackupPackage,
  formatBytesVN,
  inspectBackupFile,
  restoreInspectedBackup,
} from '../utils/singleFileBackup';
import {
  AccessoryPreset,
  ActiveTab,
  APP_VERSION,
  AssetRepairLog,
  AssetType,
  BrandWarrantyPolicy,
  DealerQuoteFile,
  DEFAULT_INVOICE_FOOTER_NOTE,
  getProductConditionLabel,
  getProductStockStatusLabel,
  InstallerTechnician,
  InventorySubTab,
  LicenseFeatureScope,
  PRODUCT_CONDITION_OPTIONS,
  PRODUCT_STOCK_STATUS_OPTIONS,
  ProductCondition,
  ProductItem,
  ProductStockStatus,
  SaleInvoice,
  SaleInvoiceItem,
  SecuritySettings,
  SerialRecord,
  StaffRole,
  StockAuditEntry,
  STORE_LOGO_PATH,
  SupermarketPartnerStaff,
} from '../types/inventory';
import { BrandWarrantyManager } from './BrandWarrantyManager';
import { CategoryActionResult, CategoryManagerPanel } from './CategoryManagerPanel';
import { EditInvoiceModal } from './EditInvoiceModal';
import { GoogleSiteManagerView } from './GoogleSiteManagerView';
import { GoogleSyncView } from './GoogleSyncView';
import { InstallerTechniciansManager } from './InstallerTechniciansManager';
import { LicenseAdminConsole } from './LicenseAdminConsole';
import { RevenueManagerView } from './RevenueManagerView';
import { SingleFileBackupView } from './SingleFileBackupView';
import { SupermarketPartnersManager } from './SupermarketPartnersManager';
import { UserGuideView } from './UserGuideView';
import { getRemainingDaysCeil } from '../utils/deviceId';
import { registerBiometricCredential, hashPin, isPlatformBiometricAvailable } from '../utils/biometric';
import {
  addMonthsToDateVN,
  formatDateTimeVN,
  formatDateVN,
  formatNumberInput,
  formatSignedNumberInput,
  formatVND,
  generateId,
  getDaysUntilISO,
  getTodayISO,
  getWarrantyExpiryISO,
  normalizeVietnameseText,
  parseSignedVNDInput,
  parseVNDInput,
} from '../utils/format';
import { VIETNAM_BANKS, generateVietQRDataUrl, getBankShortName } from '../utils/vietqr';
import { CustomerDatabaseView } from './CustomerDatabaseView';
import { InvoiceDraftModal } from './InvoiceDraftModal';

interface InventoryManagerViewProps {
  products: ProductItem[];
  invoices: SaleInvoice[];
  customerQuotes?: SaleInvoice[];
  quotes: DealerQuoteFile[];
  categories: string[];
  brandWarranties: BrandWarrantyPolicy[];
  installerTechnicians: InstallerTechnician[];
  supermarketPartners?: SupermarketPartnerStaff[];
  accessoryPresets?: AccessoryPreset[];
  auditLogs?: StockAuditEntry[];
  hideCostPrice?: boolean;
  settings: SecuritySettings;
  initialSubTab?: InventorySubTab;
  onSaveProduct: (product: ProductItem) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
  onSaveCategories: (cats: string[]) => Promise<void>;
  onAddCategory?: (name: string) => Promise<CategoryActionResult>;
  onRenameCategory?: (oldName: string, newName: string) => Promise<CategoryActionResult>;
  onDeleteCategory?: (catName: string, moveToCategory?: string) => Promise<CategoryActionResult>;
  onSaveBrandWarranties: (list: BrandWarrantyPolicy[]) => Promise<void>;
  onSaveInstallerTechnicians: (list: InstallerTechnician[]) => Promise<void>;
  onSaveSupermarketPartners?: (list: SupermarketPartnerStaff[]) => Promise<void>;
  onSaveInvoiceMeta?: (updated: SaleInvoice, editNote?: string) => Promise<void>;
  onUpdateInvoiceAndReconcile?: (
    oldInvoice: SaleInvoice,
    updated: SaleInvoice,
    editNote?: string
  ) => Promise<void>;
  onCancelInvoice?: (invoice: SaleInvoice, reason: string) => Promise<void>;
  onUpdateSettings: (settings: SecuritySettings) => Promise<void>;
  onReloadDatabase: () => Promise<void>;
  onGoToImport: () => void;
  onOpenMenuHub?: () => void;
  onOpenLicenseManager?: () => void;
  adminToken?: string | null;
  onSetAdminToken?: (token: string | null) => void;
  onNavigateGlobal?: (tab: ActiveTab, subTab?: InventorySubTab) => void;
  onCreateSaleForCustomer?: (customer: { name: string; phone: string; address: string }) => void;
}

export const InventoryManagerView: React.FC<InventoryManagerViewProps> = ({
  products,
  invoices,
  customerQuotes = [],
  quotes,
  categories,
  brandWarranties,
  installerTechnicians,
  supermarketPartners = [],
  accessoryPresets = DEFAULT_ACCESSORY_PRESETS,
  auditLogs = [],
  hideCostPrice = false,
  settings,
  initialSubTab = 'hang_hoa',
  onSaveProduct,
  onDeleteProduct,
  onSaveCategories,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onSaveBrandWarranties,
  onSaveInstallerTechnicians,
  onSaveSupermarketPartners,
  onSaveInvoiceMeta,
  onUpdateInvoiceAndReconcile,
  onCancelInvoice,
  onUpdateSettings,
  onReloadDatabase,
  onGoToImport,
  onOpenMenuHub,
  onOpenLicenseManager,
  adminToken = null,
  onSetAdminToken,
  onNavigateGlobal,
  onCreateSaleForCustomer,
}) => {
  const [subTab, setSubTab] = useState<InventorySubTab>(initialSubTab);
  const [showIconGrid, setShowIconGrid] = useState(false);
  const [selectedCat, setSelectedCat] = useState<string>('Tất cả');
  const [selectedCondition, setSelectedCondition] = useState<'all' | ProductCondition>('all');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | ProductStockStatus>('all');
  const [partnerFilter, setPartnerFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'price_desc' | 'price_asc' | 'cost_desc'>('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [billFilterMode, setBillFilterMode] = useState<'with_bill' | 'all' | 'missing_bill'>('with_bill');
  const [auditSearchQuery, setAuditSearchQuery] = useState('');
  const [showExpiringWarranties, setShowExpiringWarranties] = useState(true);
  const subTabsScrollRef = useRef<HTMLDivElement | null>(null);

  // Barcode camera scanner for Inventory search
  const [searchScannerOpen, setSearchScannerOpen] = useState(false);
  const [searchScannerHint, setSearchScannerHint] = useState('');
  const searchVideoRef = useRef<HTMLVideoElement | null>(null);
  const searchStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // Edit product modal state
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [editPriceInput, setEditPriceInput] = useState('');
  const [editPromoPriceInput, setEditPromoPriceInput] = useState('');
  const [editImportPriceInput, setEditImportPriceInput] = useState('');
  const [newSerialInput, setNewSerialInput] = useState('');
  const [serialDupError, setSerialDupError] = useState('');
  const [repairDate, setRepairDate] = useState(getTodayISO());
  const [repairNote, setRepairNote] = useState('');
  const [repairCostInput, setRepairCostInput] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [aiRefreshing, setAiRefreshing] = useState(false);
  const [aiRefreshError, setAiRefreshError] = useState('');
  const editPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const editBillCameraRef = useRef<HTMLInputElement | null>(null);
  const editBillGalleryRef = useRef<HTMLInputElement | null>(null);

  const [billViewer, setBillViewer] = useState<{
    title: string;
    billCode?: string;
    supplier?: string;
    importDate?: string;
    importPrice?: number;
    photos: string[];
    activeIndex: number;
    product?: ProductItem;
  } | null>(null);

  const [previewInvoice, setPreviewInvoice] = useState<SaleInvoice | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<SaleInvoice | null>(null);
  const [quickProfitInvoiceId, setQuickProfitInvoiceId] = useState<string | null>(null);
  const [quickProfitInput, setQuickProfitInput] = useState('');
  const [quickProfitNoteInput, setQuickProfitNoteInput] = useState('');
  const [savingQuickProfit, setSavingQuickProfit] = useState(false);

  // Store Contact & Security settings state
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [storeName, setStoreName] = useState(settings.storeName);
  const [ownerName, setOwnerName] = useState(settings.ownerName || '');
  const [storePhone, setStorePhone] = useState(settings.storePhone);
  const [storeAddress, setStoreAddress] = useState(settings.storeAddress);
  const [storeLogo, setStoreLogo] = useState(settings.storeLogo || '');
  const [invoiceFooterNote, setInvoiceFooterNote] = useState(
    settings.invoiceFooterNote ?? DEFAULT_INVOICE_FOOTER_NOTE
  );
  const [qrPaymentEnabled, setQrPaymentEnabled] = useState(settings.qrPaymentEnabled !== false);
  const [qrMode, setQrMode] = useState<'vietqr' | 'custom_image'>(settings.qrMode || 'vietqr');
  const [bankBin, setBankBin] = useState(settings.bankBin || '970422');
  const [bankAccountNumber, setBankAccountNumber] = useState(settings.bankAccountNumber || '');
  const [bankAccountName, setBankAccountName] = useState(settings.bankAccountName || '');
  const [customBankQrImage, setCustomBankQrImage] = useState(settings.customBankQrImage || '');
  const [qrPreviewUrl, setQrPreviewUrl] = useState('');
  const [activeStaffName, setActiveStaffName] = useState(settings.activeStaffName || 'Chủ cửa hàng');
  const [activeStaffRole, setActiveStaffRole] = useState<StaffRole>(settings.activeStaffRole || 'owner');
  const [hideCostPriceForStaff, setHideCostPriceForStaff] = useState(Boolean(settings.hideCostPriceForStaff));
  const [autoLockMinutes, setAutoLockMinutes] = useState<number>(settings.autoLockMinutes || 0);
  const [newPin, setNewPin] = useState('');
  const [settingsMsg, setSettingsMsg] = useState('');
  const backupImportRef = useRef<HTMLInputElement | null>(null);
  const qrUploadInputRef = useRef<HTMLInputElement | null>(null);
  const logoUploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setStoreName(settings.storeName);
    setOwnerName(settings.ownerName || '');
    setStorePhone(settings.storePhone);
    setStoreAddress(settings.storeAddress);
    setStoreLogo(settings.storeLogo || '');
    setInvoiceFooterNote(settings.invoiceFooterNote ?? DEFAULT_INVOICE_FOOTER_NOTE);
    setQrPaymentEnabled(settings.qrPaymentEnabled !== false);
    setQrMode(settings.qrMode || 'vietqr');
    setBankBin(settings.bankBin || '970422');
    setBankAccountNumber(settings.bankAccountNumber || '');
    setBankAccountName(settings.bankAccountName || '');
    setCustomBankQrImage(settings.customBankQrImage || '');
    setActiveStaffName(settings.activeStaffName || 'Chủ cửa hàng');
    setActiveStaffRole(settings.activeStaffRole || 'owner');
    setHideCostPriceForStaff(Boolean(settings.hideCostPriceForStaff));
    setAutoLockMinutes(settings.autoLockMinutes || 0);
  }, [settings]);

  useEffect(() => {
    let cancelled = false;
    if (qrMode === 'vietqr' && bankBin && bankAccountNumber.trim()) {
      generateVietQRDataUrl(
        {
          bankBin,
          accountNumber: bankAccountNumber.trim(),
          description: 'DIEN MAY SIEU RE',
        },
        180
      )
        .then((url) => {
          if (!cancelled) setQrPreviewUrl(url);
        })
        .catch(() => {
          if (!cancelled) setQrPreviewUrl('');
        });
    } else {
      setQrPreviewUrl('');
    }
    return () => {
      cancelled = true;
    };
  }, [qrMode, bankBin, bankAccountNumber]);

  const stopSearchScanner = () => {
    if (searchStreamRef.current) {
      searchStreamRef.current.getTracks().forEach((t) => t.stop());
      searchStreamRef.current = null;
    }
    setSearchScannerOpen(false);
  };

  const startSearchBarcodeScanner = async () => {
    setSearchScannerOpen(true);
    setSearchScannerHint('Đưa mã vạch Serial/IMEI hoặc QR vào khung camera...');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      searchStreamRef.current = stream;
      if (searchVideoRef.current) {
        searchVideoRef.current.srcObject = stream;
        await searchVideoRef.current.play();
      }
      const win = window as unknown as {
        BarcodeDetector?: new (opts?: { formats: string[] }) => {
          detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
        };
      };
      if (win.BarcodeDetector) {
        const detector = new win.BarcodeDetector({
          formats: ['code_128', 'code_39', 'ean_13', 'qr_code', 'data_matrix'],
        });
        const tick = async () => {
          if (!searchVideoRef.current || !searchStreamRef.current) return;
          try {
            const codes = await detector.detect(searchVideoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              setSearchQuery(codes[0].rawValue.trim().toUpperCase());
              stopSearchScanner();
              return;
            }
          } catch {
            // ignore
          }
          if (searchStreamRef.current) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      } else {
        setSearchScannerHint('Trình duyệt chưa hỗ trợ quét tự động — hãy gõ mã vào ô tìm kiếm.');
      }
    } catch {
      setSearchScannerHint('Không mở được camera. Vui lòng cấp quyền camera hoặc gõ mã trực tiếp.');
    }
  };

  const partnerNamesList = useMemo(() => {
    const set = new Set<string>();
    products
      .filter((p) => p.assetType === 'hang_doi_tac')
      .forEach((p) => {
        const name = (p.partnerName || p.supplier || '').trim();
        if (name) set.add(name);
      });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const qNorm = normalizeVietnameseText(searchQuery.trim());
    const filtered = products.filter((p) => {
      if (subTab === 'hang_hoa' && p.assetType !== 'hang_hoa') return false;
      if (subTab === 'hang_doi_tac' && p.assetType !== 'hang_doi_tac') return false;
      if (subTab === 'tai_san' && p.assetType !== 'tai_san') return false;
      if (
        subTab === 'hang_doi_tac' &&
        partnerFilter !== 'all' &&
        (p.partnerName || p.supplier || '').trim() !== partnerFilter
      ) {
        return false;
      }
      if (selectedCat !== 'Tất cả' && p.category !== selectedCat) return false;
      const itemCondition: ProductCondition = p.condition || 'moi';
      if (selectedCondition !== 'all' && itemCondition !== selectedCondition) return false;
      const resolvedStatus: ProductStockStatus =
        p.inventoryStatus || (p.quantity <= 0 ? 'sold' : 'in_stock');
      if (stockStatusFilter !== 'all' && resolvedStatus !== stockStatusFilter) return false;
      if (!qNorm) return true;
      const inSerial = p.serials.some((s) => normalizeVietnameseText(s.serial).includes(qNorm));
      const condLabel = getProductConditionLabel(p.condition);
      const statusLabel = getProductStockStatusLabel(p.inventoryStatus, p.quantity);
      const haystack = normalizeVietnameseText(
        `${p.model} ${p.category} ${p.supplier} ${p.partnerName || ''} ${p.importBillCode || ''} ${condLabel} ${statusLabel}`
      );
      return haystack.includes(qNorm) || inSerial;
    });

    return filtered.slice().sort((a, b) => {
      if (sortBy === 'oldest') return a.importDate.localeCompare(b.importDate);
      if (sortBy === 'price_desc') return b.intendedPrice - a.intendedPrice;
      if (sortBy === 'price_asc') return a.intendedPrice - b.intendedPrice;
      if (sortBy === 'cost_desc') return (b.importPrice || 0) - (a.importPrice || 0);
      return b.importDate.localeCompare(a.importDate) || b.createdAt.localeCompare(a.createdAt);
    });
  }, [
    products,
    subTab,
    partnerFilter,
    selectedCat,
    selectedCondition,
    stockStatusFilter,
    sortBy,
    searchQuery,
  ]);

  const summary = useMemo(() => {
    const goods = products.filter((p) => p.assetType === 'hang_hoa');
    const partnerGoods = products.filter((p) => p.assetType === 'hang_doi_tac');
    const assets = products.filter((p) => p.assetType === 'tai_san');
    const totalUnits = goods.reduce((s, p) => s + p.quantity, 0);
    const totalStockValue = goods.reduce((s, p) => s + p.intendedPrice * p.quantity, 0);
    const partnerUnits = partnerGoods.reduce((s, p) => s + p.quantity, 0);
    const partnerStockValue = partnerGoods.reduce((s, p) => s + p.intendedPrice * p.quantity, 0);
    return {
      modelCount: goods.length,
      totalUnits,
      totalStockValue,
      partnerModelCount: partnerGoods.length,
      partnerUnits,
      partnerStockValue,
      assetCount: assets.reduce((s, p) => s + p.quantity, 0),
    };
  }, [products]);

  const resolveProductForItem = (item: SaleInvoiceItem): ProductItem | undefined => {
    if (item.productId) {
      const byId = products.find((p) => p.id === item.productId);
      if (byId) return byId;
    }
    if (item.serials.length > 0) {
      return products.find((p) =>
        item.serials.some((ser) =>
          p.serials.some((ps) => ps.serial.toUpperCase() === ser.toUpperCase())
        )
      );
    }
    return undefined;
  };

  const resolveImportInfo = (item: SaleInvoiceItem) => {
    const matchedProduct = resolveProductForItem(item);
    const resolvedPhotos =
      item.importBillPhotos && item.importBillPhotos.length > 0
        ? item.importBillPhotos
        : matchedProduct?.importBillPhotos || [];
    return {
      importDate: item.importDate || matchedProduct?.importDate || '',
      supplier: item.supplier || matchedProduct?.supplier || '',
      importPrice: item.importPrice ?? matchedProduct?.importPrice,
      condition: item.condition || matchedProduct?.condition,
      importBillCode: item.importBillCode || matchedProduct?.importBillCode || '',
      importBillPhotos: resolvedPhotos,
      matchedProduct,
    };
  };

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter((inv) => {
      const itemHit = inv.items.some((it) => {
        const info = resolveImportInfo(it);
        return (
          it.name.toLowerCase().includes(q) ||
          it.model.toLowerCase().includes(q) ||
          it.serials.some((s) => s.toLowerCase().includes(q)) ||
          info.supplier.toLowerCase().includes(q) ||
          info.importBillCode.toLowerCase().includes(q) ||
          info.importDate.toLowerCase().includes(q) ||
          (info.importDate ? formatDateVN(info.importDate).toLowerCase().includes(q) : false)
        );
      });
      return (
        inv.invoiceCode.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerPhone.toLowerCase().includes(q) ||
        inv.deliveryAddress.toLowerCase().includes(q) ||
        itemHit
      );
    });
  }, [invoices, products, searchQuery]);

  const serialTraceResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];

    interface SerialTraceEntry {
      key: string;
      serial: string;
      status: 'in_stock' | 'sold';
      productName: string;
      condition?: ProductCondition;
      importDate: string;
      supplier: string;
      importPrice?: number;
      importBillCode?: string;
      importBillPhotos: string[];
      soldAt?: string;
      invoiceCode?: string;
      customerName?: string;
      customerPhone?: string;
      warrantyMonths: number;
      matchedProduct?: ProductItem;
      matchedInvoice?: SaleInvoice;
    }

    const entries: SerialTraceEntry[] = [];
    const seenSerials = new Set<string>();

    for (const p of products) {
      for (const s of p.serials) {
        const upper = s.serial.toUpperCase();
        const matchedInvoice =
          s.status === 'sold'
            ? invoices.find(
                (inv) =>
                  (s.invoiceCode && inv.invoiceCode === s.invoiceCode) ||
                  inv.items.some((it) =>
                    it.serials.some((ser) => ser.toUpperCase() === upper)
                  )
              )
            : undefined;
        const soldInvoiceItem = matchedInvoice?.items.find((it) =>
          it.serials.some((ser) => ser.toUpperCase() === upper)
        );

        const matchesQuery =
          s.serial.toLowerCase().includes(q) ||
          p.model.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.supplier.toLowerCase().includes(q) ||
          (p.importBillCode && p.importBillCode.toLowerCase().includes(q)) ||
          p.importDate.toLowerCase().includes(q) ||
          formatDateVN(p.importDate).toLowerCase().includes(q) ||
          (s.invoiceCode && s.invoiceCode.toLowerCase().includes(q)) ||
          (s.customerName && s.customerName.toLowerCase().includes(q)) ||
          (s.customerPhone && s.customerPhone.toLowerCase().includes(q));

        if (!matchesQuery) continue;
        seenSerials.add(upper);

        entries.push({
          key: `prod-${p.id}-${upper}`,
          serial: s.serial,
          status: s.status,
          productName: `${p.category} ${p.model}`.trim(),
          condition: p.condition,
          importDate: p.importDate,
          supplier: p.supplier,
          importPrice: p.importPrice,
          importBillCode: p.importBillCode,
          importBillPhotos: p.importBillPhotos || [],
          soldAt: s.soldAt || matchedInvoice?.createdAt,
          invoiceCode: s.invoiceCode || matchedInvoice?.invoiceCode,
          customerName: s.customerName || matchedInvoice?.customerName,
          customerPhone: s.customerPhone || matchedInvoice?.customerPhone,
          warrantyMonths: soldInvoiceItem?.warrantyMonths ?? p.warrantyMonths,
          matchedProduct: p,
          matchedInvoice,
        });
      }
    }

    // Also trace serials recorded in invoices whose ProductItem may have been deleted
    for (const inv of invoices) {
      if (inv.documentType === 'quote') continue;
      for (const item of inv.items) {
        if (item.isAccessory) continue;
        const info = resolveImportInfo(item);
        for (const ser of item.serials) {
          const upper = ser.toUpperCase();
          if (seenSerials.has(upper)) continue;

          const matchesQuery =
            ser.toLowerCase().includes(q) ||
            inv.invoiceCode.toLowerCase().includes(q) ||
            inv.customerName.toLowerCase().includes(q) ||
            inv.customerPhone.toLowerCase().includes(q) ||
            item.name.toLowerCase().includes(q) ||
            info.supplier.toLowerCase().includes(q) ||
            info.importBillCode.toLowerCase().includes(q) ||
            info.importDate.toLowerCase().includes(q) ||
            (info.importDate ? formatDateVN(info.importDate).toLowerCase().includes(q) : false);

          if (!matchesQuery) continue;
          seenSerials.add(upper);

          entries.push({
            key: `inv-${inv.id}-${upper}`,
            serial: ser,
            status: 'sold',
            productName: item.name,
            condition: info.condition,
            importDate: info.importDate,
            supplier: info.supplier,
            importPrice: info.importPrice,
            importBillCode: info.importBillCode,
            importBillPhotos: info.importBillPhotos,
            soldAt: inv.createdAt,
            invoiceCode: inv.invoiceCode,
            customerName: inv.customerName,
            customerPhone: inv.customerPhone,
            warrantyMonths: item.warrantyMonths,
            matchedProduct: info.matchedProduct,
            matchedInvoice: inv,
          });
        }
      }
    }

    return entries
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'sold' ? -1 : 1;
        return (b.soldAt || b.importDate).localeCompare(a.soldAt || a.importDate);
      })
      .slice(0, 30);
  }, [products, invoices, searchQuery]);

  const billRecords = useMemo(() => {
    interface ImportBillRecord {
      key: string;
      productName: string;
      category: string;
      importDate: string;
      supplier: string;
      importPrice?: number;
      billCode: string;
      billPhotos: string[];
      serials: string[];
      quantity: number;
      condition?: ProductCondition;
      product?: ProductItem;
      invoiceCode?: string;
    }

    const list: ImportBillRecord[] = products.map((p) => ({
      key: `prod-bill-${p.id}`,
      productName: `${p.category} ${p.model}`.trim(),
      category: p.category,
      importDate: p.importDate,
      supplier: p.supplier,
      importPrice: p.importPrice,
      billCode: p.importBillCode || '',
      billPhotos: p.importBillPhotos || [],
      serials: p.serials.map((s) => s.serial),
      quantity: p.quantity,
      condition: p.condition,
      product: p,
    }));

    // Include bill snapshots from invoices if the original ProductItem was deleted
    const existingProductIds = new Set(products.map((p) => p.id));
    for (const inv of invoices) {
      if (inv.documentType === 'quote') continue;
      for (let i = 0; i < inv.items.length; i++) {
        const it = inv.items[i];
        if (it.isAccessory) continue;
        if (it.productId && existingProductIds.has(it.productId)) continue;
        const hasBill = Boolean(
          it.importBillCode || (it.importBillPhotos && it.importBillPhotos.length > 0)
        );
        if (!hasBill) continue;
        list.push({
          key: `inv-bill-${inv.id}-${i}`,
          productName: it.name,
          category: it.category,
          importDate: it.importDate || inv.createdAt.split('T')[0],
          supplier: it.supplier || '',
          importPrice: it.importPrice,
          billCode: it.importBillCode || '',
          billPhotos: it.importBillPhotos || [],
          serials: it.serials,
          quantity: it.quantity,
          condition: it.condition,
          invoiceCode: inv.invoiceCode,
        });
      }
    }

    return list.sort((a, b) => b.importDate.localeCompare(a.importDate));
  }, [products, invoices]);

  const filteredBillRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return billRecords.filter((rec) => {
      const hasBill = rec.billPhotos.length > 0 || Boolean(rec.billCode);
      if (billFilterMode === 'with_bill' && !hasBill) return false;
      if (billFilterMode === 'missing_bill' && hasBill) return false;
      if (!q) return true;
      return (
        rec.billCode.toLowerCase().includes(q) ||
        rec.supplier.toLowerCase().includes(q) ||
        rec.productName.toLowerCase().includes(q) ||
        rec.importDate.toLowerCase().includes(q) ||
        formatDateVN(rec.importDate).toLowerCase().includes(q) ||
        rec.serials.some((s) => s.toLowerCase().includes(q)) ||
        (rec.invoiceCode ? rec.invoiceCode.toLowerCase().includes(q) : false)
      );
    });
  }, [billRecords, billFilterMode, searchQuery]);

  const openEditModal = (product: ProductItem) => {
    setEditingProduct({
      ...product,
      photos: [...product.photos],
      importBillPhotos: product.importBillPhotos ? [...product.importBillPhotos] : [],
      serials: product.serials.map((s) => ({ ...s })),
      repairLogs: product.repairLogs ? product.repairLogs.map((r) => ({ ...r })) : [],
    });
    setEditPriceInput(formatNumberInput(String(product.intendedPrice)));
    setEditPromoPriceInput(
      product.promoPrice ? formatNumberInput(String(product.promoPrice)) : ''
    );
    setEditImportPriceInput(
      product.importPrice ? formatNumberInput(String(product.importPrice)) : ''
    );
    setConfirmDeleteId(null);
    setNewSerialInput('');
    setSerialDupError('');
    setRepairDate(getTodayISO());
    setRepairNote('');
    setRepairCostInput('');
    setAiRefreshError('');
  };

  const handleSaveEditedProduct = async () => {
    if (!editingProduct) return;
    const cleanBillPhotos = (editingProduct.importBillPhotos || []).filter(Boolean);
    const parsedPromo = parseVNDInput(editPromoPriceInput);
    const parsedImport = hideCostPrice
      ? editingProduct.importPrice
      : parseVNDInput(editImportPriceInput) || undefined;
    const updated: ProductItem = {
      ...editingProduct,
      intendedPrice: parseVNDInput(editPriceInput) || editingProduct.intendedPrice,
      promoPrice: parsedPromo > 0 ? parsedPromo : undefined,
      importPrice: parsedImport,
      importBillCode: editingProduct.importBillCode?.trim() || undefined,
      importBillPhotos: cleanBillPhotos.length > 0 ? cleanBillPhotos : undefined,
      depreciationNote: editingProduct.depreciationNote?.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };
    await onSaveProduct(updated);
    setEditingProduct(null);
  };

  const handleAddEditPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !editingProduct) return;
    const compressed = await Promise.all(
      files.slice(0, 5 - editingProduct.photos.length).map((f) => compressImageFile(f))
    );
    setEditingProduct({
      ...editingProduct,
      photos: [...editingProduct.photos, ...compressed].slice(0, 5),
    });
    e.target.value = '';
  };

  const handleAddEditBillPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !editingProduct) return;
    const existing = editingProduct.importBillPhotos || [];
    const compressed = await Promise.all(
      files.slice(0, 4 - existing.length).map((f) => compressImageFile(f, 1400, 0.82))
    );
    setEditingProduct({
      ...editingProduct,
      importBillPhotos: [...existing, ...compressed].slice(0, 4),
    });
    e.target.value = '';
  };

  const handleRefreshAISpecs = async () => {
    if (!editingProduct || !editingProduct.model.trim()) return;
    setAiRefreshing(true);
    setAiRefreshError('');
    try {
      const res = await fetch('/api/ai/lookup-model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: editingProduct.model,
          category: editingProduct.category,
        }),
      });
      const data = await res.json();
      if (res.ok && data.description) {
        setEditingProduct({
          ...editingProduct,
          description: data.description,
          aiSources: data.sources,
        });
      } else {
        setAiRefreshError(data.error || 'Không tra cứu được thông số AI.');
      }
    } catch {
      setAiRefreshError('Không kết nối được máy chủ AI.');
    } finally {
      setAiRefreshing(false);
    }
  };

  const handleAddSerialToEdit = () => {
    if (!editingProduct) return;
    const clean = newSerialInput.trim().toUpperCase();
    if (!clean) return;
    if (editingProduct.serials.some((s) => s.serial.toUpperCase() === clean)) {
      setSerialDupError(`Serial ${clean} đã có trong máy này.`);
      setNewSerialInput('');
      return;
    }
    const dupOther = products.find(
      (p) =>
        p.id !== editingProduct.id &&
        p.serials.some((s) => s.serial.toUpperCase() === clean)
    );
    if (dupOther) {
      setSerialDupError(
        `Cảnh báo trùng: Serial ${clean} đã tồn tại ở "${dupOther.category} ${dupOther.model}".`
      );
      return;
    }
    setSerialDupError('');
    const nextSerials: SerialRecord[] = [
      ...editingProduct.serials,
      { serial: clean, status: 'in_stock' },
    ];
    const inStockCount = nextSerials.filter((s) => s.status === 'in_stock').length;
    setEditingProduct({
      ...editingProduct,
      serials: nextSerials,
      quantity: Math.max(editingProduct.quantity, inStockCount),
    });
    setNewSerialInput('');
  };

  const handleAddRepairLog = () => {
    if (!editingProduct || !repairNote.trim()) return;
    const nextLog: AssetRepairLog = {
      id: generateId('rep'),
      date: repairDate || getTodayISO(),
      note: repairNote.trim(),
      cost: parseVNDInput(repairCostInput),
    };
    setEditingProduct({
      ...editingProduct,
      repairLogs: [nextLog, ...(editingProduct.repairLogs || [])],
    });
    setRepairNote('');
    setRepairCostInput('');
  };

  const fallbackAddCategory = async (name: string): Promise<CategoryActionResult> => {
    const clean = name.trim();
    if (!clean) return { ok: false, error: 'Vui lòng nhập tên danh mục mới.' };
    if (categories.some((c) => c.trim().toLowerCase() === clean.toLowerCase())) {
      return { ok: false, error: `Danh mục "${clean}" đã tồn tại.` };
    }
    await onSaveCategories([...categories, clean]);
    return { ok: true };
  };

  const fallbackRenameCategory = async (
    oldName: string,
    newName: string
  ): Promise<CategoryActionResult> => {
    const cleanNew = newName.trim();
    if (!cleanNew) return { ok: false, error: 'Tên danh mục mới không được để trống.' };
    if (
      categories.some(
        (c) => c !== oldName && c.trim().toLowerCase() === cleanNew.toLowerCase()
      )
    ) {
      return { ok: false, error: `Đã có danh mục khác mang tên "${cleanNew}".` };
    }
    await onSaveCategories(categories.map((c) => (c === oldName ? cleanNew : c)));
    let updatedCount = 0;
    for (const p of products) {
      if (p.category === oldName) {
        await onSaveProduct({ ...p, category: cleanNew, updatedAt: new Date().toISOString() });
        updatedCount += 1;
      }
    }
    return { ok: true, updatedCount };
  };

  const fallbackDeleteCategory = async (
    cat: string,
    moveToCategory?: string
  ): Promise<CategoryActionResult> => {
    if (categories.length <= 1) {
      return { ok: false, error: 'Phải giữ lại ít nhất 1 danh mục hàng hóa.' };
    }
    const inUse = products.filter((p) => p.category === cat);
    if (inUse.length > 0) {
      if (!moveToCategory || moveToCategory === cat) {
        return {
          ok: false,
          error: `Không thể xóa danh mục "${cat}" vì đang có ${inUse.length} sản phẩm thuộc mục này. Hãy chọn danh mục đích để chuyển sản phẩm sang trước.`,
        };
      }
      for (const p of inUse) {
        await onSaveProduct({ ...p, category: moveToCategory, updatedAt: new Date().toISOString() });
      }
    }
    await onSaveCategories(categories.filter((c) => c !== cat));
    return { ok: true, movedCount: inUse.length };
  };

  const resolvedAddCategory = onAddCategory || fallbackAddCategory;
  const resolvedRenameCategory = onRenameCategory || fallbackRenameCategory;
  const resolvedDeleteCategory = onDeleteCategory || fallbackDeleteCategory;

  const handleSaveStoreAndPin = async () => {
    setSettingsMsg('');
    let nextPinHash = settings.pinHash;
    let pinChangedFromDefault = settings.pinChangedFromDefault;
    if (newPin.trim()) {
      if (!/^\d{6}$/.test(newPin.trim())) {
        setSettingsMsg('Mã PIN mới phải gồm đúng 6 chữ số.');
        return;
      }
      nextPinHash = await hashPin(newPin.trim());
      pinChangedFromDefault = true;
    }
    await onUpdateSettings({
      ...settings,
      storeName: storeName.trim() || 'Điện máy siêu rẽ',
      ownerName: ownerName.trim(),
      storePhone: storePhone.trim() || settings.storePhone,
      storeAddress: storeAddress.trim() || settings.storeAddress,
      storeLogo: storeLogo.trim() || undefined,
      invoiceFooterNote: invoiceFooterNote.trim() || DEFAULT_INVOICE_FOOTER_NOTE,
      qrPaymentEnabled,
      qrMode,
      bankBin,
      bankName: getBankShortName(bankBin),
      bankAccountNumber: bankAccountNumber.trim(),
      bankAccountName: bankAccountName.trim().toUpperCase(),
      customBankQrImage,
      pinHash: nextPinHash,
      pinChangedFromDefault,
      activeStaffName: activeStaffName.trim() || 'Chủ cửa hàng',
      activeStaffRole,
      hideCostPriceForStaff,
      autoLockMinutes,
    });
    setNewPin('');
    setSettingsMsg('Đã lưu logo, tên cửa hàng, lời cảm ơn bill & bảo mật.');
  };

  const handleUploadStoreLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 420, 0.88);
      setStoreLogo(compressed);
      setSettingsMsg('Đã chọn ảnh Logo mới. Hãy bấm "Lưu Thông Tin Cửa Hàng & Bảo Mật" bên dưới để áp dụng.');
    } catch {
      setSettingsMsg('Không thể đọc file ảnh Logo đã chọn.');
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadCustomQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 720, 0.85);
      setCustomBankQrImage(compressed);
      setQrMode('custom_image');
      setSettingsMsg('Đã tải ảnh mã QR. Hãy bấm "Lưu Thông Tin..." bên dưới để áp dụng khi in bill.');
    } catch {
      setSettingsMsg('Không thể đọc file ảnh QR đã chọn.');
    } finally {
      e.target.value = '';
    }
  };

  const handleEnableBiometric = async () => {
    setSettingsMsg('');
    const avail = await isPlatformBiometricAvailable();
    if (!avail) {
      setSettingsMsg(
        'Trình duyệt hiện chưa hỗ trợ cảm biến hệ thống (hoặc đang ở khung nhúng). Khi cài đặt PWA lên Xiaomi 17 Pro Max, bạn có thể kích hoạt trực tiếp tại đây.'
      );
      return;
    }
    const res = await registerBiometricCredential(settings.storeName);
    if (res.ok && res.credentialId) {
      await onUpdateSettings({
        ...settings,
        biometricEnabled: true,
        biometricCredentialId: res.credentialId,
      });
      setSettingsMsg('Đã liên kết thành công vân tay / khuôn mặt hệ thống.');
    } else {
      setSettingsMsg(res.error || 'Chưa kích hoạt được sinh trắc học.');
    }
  };

  const handleExportBackup = async () => {
    try {
      const result = await createSingleFileBackupPackage({ format: 'json' });
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.fileName;
      a.click();
      URL.revokeObjectURL(url);
      setSettingsMsg(
        `Đã tải 1 file backup "${result.fileName}" (${formatBytesVN(
          result.blob.size
        )}, gồm sẵn ${result.stats.embeddedImageCount} ảnh).`
      );
    } catch {
      setSettingsMsg('Không tạo được file backup. Vui lòng thử lại.');
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const inspection = await inspectBackupFile(file);
      const res = await restoreInspectedBackup(inspection, {
        mode: 'replace',
        restoreSecurityLock: false,
      });
      await onReloadDatabase();
      setSettingsMsg(
        `Đã khôi phục thành công: ${res.productsCount} sản phẩm, ${res.invoicesCount} hóa đơn và toàn bộ ảnh.`
      );
    } catch (err) {
      setSettingsMsg(
        err instanceof Error ? err.message : 'File sao lưu không hợp lệ.'
      );
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Sub-navigation Bar + Visual Icon Grid Switcher */}
      {(() => {
        const subTabsMeta: Array<{
          id: InventorySubTab;
          label: string;
          shortLabel: string;
          scope?: LicenseFeatureScope;
          icon: React.ComponentType<{ className?: string }>;
          iconBoxClass: string;
        }> = [
          { id: 'hang_hoa', label: 'Hàng hóa cửa hàng', shortLabel: 'Hàng hóa', scope: 'inventory', icon: Package, iconBoxClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30' },
          { id: 'hang_doi_tac', label: `Hàng đối tác (${summary.partnerUnits})`, shortLabel: `Đối tác (${summary.partnerUnits})`, scope: 'inventory', icon: Users, iconBoxClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30' },
          { id: 'tai_san', label: 'Tài sản cửa hàng', shortLabel: 'Tài sản', scope: 'inventory', icon: Database, iconBoxClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-400 border-violet-500/30' },
          { id: 'doanh_thu', label: 'Doanh thu & Lời tay', shortLabel: 'Doanh thu', scope: 'revenue', icon: TrendingUp, iconBoxClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
          { id: 'bill_nhap', label: 'Bill nhập hàng', shortLabel: 'Bill nhập', scope: 'inventory', icon: FileText, iconBoxClass: 'bg-amber-50 dark:bg-yellow-500/15 text-amber-700 dark:text-yellow-300 border-amber-300 dark:border-yellow-500/30' },
          { id: 'khach_hang', label: 'Khách hàng đã mua', shortLabel: 'Khách hàng', scope: 'revenue', icon: Users, iconBoxClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30' },
          { id: 'lich_su', label: 'Đơn hàng & Bảo hành', shortLabel: 'Đơn hàng', scope: 'sale', icon: History, iconBoxClass: 'bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30' },
          { id: 'lich_su_kho', label: 'Lịch sử kho', shortLabel: 'Lịch sử kho', scope: 'inventory', icon: ClipboardList, iconBoxClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30' },
          { id: 'doi_tac_sieu_thi', label: 'Đối tác siêu thị', shortLabel: 'Siêu thị', scope: 'inventory', icon: Building2, iconBoxClass: 'bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30' },
          { id: 'bao_hanh_hang', label: 'Bảo hành hãng', shortLabel: 'BH Hãng', scope: 'inventory', icon: Award, iconBoxClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30' },
          { id: 'cong_tac_vien', label: 'Thợ lắp đặt CTV', shortLabel: 'Thợ CTV', scope: 'inventory', icon: Wrench, iconBoxClass: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30' },
          { id: 'google_site', label: 'Google Site', shortLabel: 'Google Site', scope: 'google', icon: Globe, iconBoxClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-400 border-teal-500/30' },
          { id: 'dong_bo_google', label: 'Google Drive & Photos', shortLabel: 'Đồng bộ', scope: 'google', icon: Cloud, iconBoxClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30' },
          { id: 'backup_chuyen_may', label: 'Backup 1 file chuyển máy', shortLabel: 'Backup 1 file', icon: FileArchive, iconBoxClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
          { id: 'quan_tri_key', label: 'Quản trị Key & Bán App', shortLabel: 'Quản trị Key', icon: KeyRound, iconBoxClass: 'bg-amber-500/20 dark:bg-[#FACC15]/15 text-amber-700 dark:text-[#FACC15] border-amber-500/45 dark:border-[#FACC15]/40' },
          { id: 'huong_dan', label: 'Hướng dẫn app', shortLabel: 'Hướng dẫn', icon: BookOpen, iconBoxClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
          { id: 'cai_dat', label: 'Cửa hàng & Bảo mật', shortLabel: 'Cài đặt', icon: ShieldCheck, iconBoxClass: 'bg-[#FACC15]/20 dark:bg-[#FACC15]/15 text-amber-700 dark:text-[#FACC15] border-amber-500/40 dark:border-[#FACC15]/30' },
        ];

        const isTabAllowed = (scope?: LicenseFeatureScope): boolean => {
          const lic = settings.license;
          if (!lic?.activated) return false;
          if (lic.role === 'admin' || lic.allowedFeatures.includes('all') || !scope) return true;
          return lic.allowedFeatures.includes(scope);
        };

        const handleSelectSubTab = (tabId: InventorySubTab, scope?: LicenseFeatureScope) => {
          if (!isTabAllowed(scope)) {
            onOpenLicenseManager?.();
            return;
          }
          setSubTab(tabId);
          setShowIconGrid(false);
        };

        return (
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              {onOpenMenuHub && (
                <button
                  type="button"
                  onClick={onOpenMenuHub}
                  className="min-h-[44px] mb-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-3 text-xs font-bold text-zinc-800 dark:text-zinc-200 hover:text-amber-700 dark:hover:text-[#FACC15] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                  title="Về Kho chức năng (Menu Icon)"
                >
                  <LayoutGrid className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                  <span>Menu</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowIconGrid((v) => !v)}
                className={`min-h-[44px] mb-1 rounded-xl border px-3 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                  showIconGrid
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-white dark:bg-[#141418] text-amber-700 dark:text-[#FACC15] border-amber-500/60 dark:border-[#FACC15]/50 hover:border-[#FACC15]'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
                <span>{showIconGrid ? 'Đóng lưới Icon' : 'Chọn mục (Icon)'}</span>
              </button>
              <div
                ref={subTabsScrollRef}
                className="flex-1 flex items-center gap-1.5 overflow-x-auto pb-1"
              >
                {subTabsMeta.map((tab) => {
                  const Icon = tab.icon;
                  const active = subTab === tab.id;
                  const allowed = isTabAllowed(tab.scope);
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectSubTab(tab.id, tab.scope)}
                      className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold border transition whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                          : allowed
                          ? 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                          : 'bg-white/75 dark:bg-[#141418]/60 text-zinc-500 border-zinc-200/70 dark:border-zinc-800/70'
                      }`}
                    >
                      {!allowed ? <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" /> : <Icon className="w-4 h-4" />}
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => subTabsScrollRef.current?.scrollBy({ left: 180, behavior: 'smooth' })}
                aria-label="Cuộn xem thêm mục quản lý"
                title="Xem thêm mục bên phải"
                className="min-h-[44px] w-9 mb-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] hover:border-[#FACC15] text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {showIconGrid && (
              <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3 sm:p-4 grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-2">
                {subTabsMeta.map((tab) => {
                  const Icon = tab.icon;
                  const active = subTab === tab.id;
                  const allowed = isTabAllowed(tab.scope);
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectSubTab(tab.id, tab.scope)}
                      className={`rounded-xl border p-2.5 flex flex-col items-center justify-center text-center gap-1.5 min-h-[84px] transition ${
                        active
                          ? 'bg-[#FACC15]/20 dark:bg-[#FACC15]/15 border-[#FACC15] text-amber-700 dark:text-[#FACC15]'
                          : allowed
                          ? 'bg-zinc-50 dark:bg-[#1C1C22] border-zinc-200 dark:border-zinc-800 hover:border-[#FACC15]/60 text-zinc-800 dark:text-zinc-200'
                          : 'bg-zinc-100/75 dark:bg-[#1C1C22]/60 border-zinc-200/70 dark:border-zinc-800/70 opacity-65 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <div className={`relative w-10 h-10 rounded-xl border flex items-center justify-center ${tab.iconBoxClass}`}>
                        <Icon className="w-5 h-5" />
                        {!allowed && (
                          <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 flex items-center justify-center text-amber-700 dark:text-[#FACC15]">
                            <Lock className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-bold leading-tight line-clamp-2">
                        {tab.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Summary Strip */}
      {(subTab === 'hang_hoa' || subTab === 'hang_doi_tac' || subTab === 'tai_san') && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setSubTab('hang_hoa')}
            className={`text-left rounded-2xl bg-white dark:bg-[#141418] border p-3.5 sm:p-4 transition ${
              subTab === 'hang_hoa' ? 'border-[#FACC15]' : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-700'
            }`}
          >
            <div className="text-xs text-zinc-600 dark:text-zinc-400">Kho cửa hàng hiện còn</div>
            <div className="text-xl font-extrabold text-zinc-900 dark:text-white mt-1 tabular-nums">
              {summary.totalUnits} cái · {summary.modelCount} mã
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-0.5">
              Chỉ tính hàng của cửa hàng
            </div>
          </button>
          <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
            <div className="text-xs text-zinc-600 dark:text-zinc-400">Giá trị tồn kho cửa hàng</div>
            <div className="text-lg sm:text-xl font-extrabold text-amber-700 dark:text-[#FACC15] mt-1 tabular-nums truncate">
              {formatVND(summary.totalStockValue)}
            </div>
            <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
              Không gồm hàng đối tác
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('hang_doi_tac')}
            className={`text-left rounded-2xl bg-white dark:bg-[#141418] border p-3.5 sm:p-4 transition ${
              subTab === 'hang_doi_tac' ? 'border-[#FACC15]' : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-700'
            }`}
          >
            <div className="text-xs text-zinc-600 dark:text-zinc-400">Hàng hóa của đối tác</div>
            <div className="text-xl font-extrabold text-sky-700 dark:text-sky-300 mt-1 tabular-nums">
              {summary.partnerUnits} cái · {summary.partnerModelCount} mã
            </div>
            <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-nums truncate">
              Giá trị: {formatVND(summary.partnerStockValue)}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('tai_san')}
            className={`text-left rounded-2xl bg-white dark:bg-[#141418] border p-3.5 sm:p-4 transition ${
              subTab === 'tai_san' ? 'border-[#FACC15]' : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-700'
            }`}
          >
            <div className="text-xs text-zinc-600 dark:text-zinc-400">Tài sản cửa hàng</div>
            <div className="text-xl font-extrabold text-zinc-900 dark:text-white mt-1 tabular-nums">
              {summary.assetCount} món
            </div>
            <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
              Thiết bị dùng nội bộ
            </div>
          </button>
        </div>
      )}

      {/* Search & Category Filter */}
      {(subTab === 'hang_hoa' || subTab === 'hang_doi_tac' || subTab === 'tai_san') && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex-1 flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo Model, số Serial/IMEI hoặc Đơn vị nhập..."
                  className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 pl-10 pr-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={startSearchBarcodeScanner}
                title="Quét barcode/QR/Serial bằng camera"
                aria-label="Quét barcode/QR/Serial bằng camera"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-3 flex items-center justify-center text-amber-700 dark:text-[#FACC15] shrink-0"
              >
                <QrCode className="w-5 h-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={onGoToImport}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FACC15] px-4 py-2 text-xs font-extrabold text-zinc-950 hover:bg-yellow-300 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nhập hàng mới</span>
            </button>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {['Tất cả', ...categories].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCat(cat)}
                  className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs font-bold border transition whitespace-nowrap shrink-0 ${
                    selectedCat === cat
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                      : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                  }`}
                >
                  {cat}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowCategoryModal(true)}
                className="min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-bold border border-dashed border-amber-500/70 dark:border-[#FACC15]/60 bg-white dark:bg-[#141418] hover:bg-[#FACC15]/10 text-amber-700 dark:text-[#FACC15] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                title="Thêm, sửa tên hoặc xóa danh mục hàng hóa"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Sửa danh mục</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {subTab === 'hang_doi_tac' && partnerNamesList.length > 0 && (
                <select
                  value={partnerFilter}
                  onChange={(e) => setPartnerFilter(e.target.value)}
                  aria-label="Lọc theo đối tác"
                  className="min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-3 py-1.5 text-xs font-bold text-sky-700 dark:text-sky-300 focus:border-[#FACC15] focus:outline-none"
                >
                  <option value="all">Tất cả đối tác ({partnerNamesList.length})</option>
                  {partnerNamesList.map((name) => (
                    <option key={name} value={name}>
                      Đối tác: {name}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={stockStatusFilter}
                onChange={(e) => setStockStatusFilter(e.target.value as 'all' | ProductStockStatus)}
                aria-label="Lọc theo trạng thái kho"
                className="min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-3 py-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200 focus:border-[#FACC15] focus:outline-none"
              >
                <option value="all">Trạng thái: Tất cả</option>
                {PRODUCT_STOCK_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                value={selectedCondition}
                onChange={(e) => setSelectedCondition(e.target.value as 'all' | ProductCondition)}
                aria-label="Lọc theo tình trạng hàng"
                className="min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-3 py-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200 focus:border-[#FACC15] focus:outline-none"
              >
                <option value="all">Tất cả tình trạng</option>
                {PRODUCT_CONDITION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Sắp xếp sản phẩm"
                className="min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-3 py-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200 focus:border-[#FACC15] focus:outline-none"
              >
                <option value="newest">Sắp xếp: Nhập mới nhất</option>
                <option value="oldest">Sắp xếp: Nhập cũ nhất</option>
                <option value="price_desc">Giá bán: Cao → Thấp</option>
                <option value="price_asc">Giá bán: Thấp → Cao</option>
                {!hideCostPrice && <option value="cost_desc">Giá nhập: Cao → Thấp</option>}
              </select>
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center">
              <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                Chưa có mục nào khớp với bộ lọc hiện tại.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredProducts.map((p) => {
                const inStockSerialCount = p.serials.filter((s) => s.status === 'in_stock').length;
                const stockStatus = p.inventoryStatus || (p.quantity <= 0 ? 'sold' : 'in_stock');
                return (
                  <div
                    key={p.id}
                    className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="flex gap-3">
                      <div className="w-20 h-20 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 overflow-hidden shrink-0">
                        {p.photos[0] ? (
                          <img
                            src={p.photos[0]}
                            alt={p.model}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-zinc-500">
                            <Package className="w-6 h-6 text-zinc-400 dark:text-zinc-600" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                          {p.category} ·{' '}
                          <span
                            className={
                              p.condition === 'trung_bay'
                                ? 'text-amber-700 dark:text-amber-300 font-semibold'
                                : p.condition === 'cu'
                                ? 'text-sky-700 dark:text-sky-300 font-semibold'
                                : 'text-emerald-700 dark:text-emerald-300 font-semibold'
                            }
                          >
                            {getProductConditionLabel(p.condition)}
                          </span>{' '}
                          ·{' '}
                          <span
                            className={
                              stockStatus === 'in_stock'
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : stockStatus === 'defective'
                                ? 'text-red-600 dark:text-red-400 font-semibold'
                                : 'text-amber-700 dark:text-amber-300 font-semibold'
                            }
                          >
                            {getProductStockStatusLabel(p.inventoryStatus, p.quantity)}
                          </span>{' '}
                          · BH {p.warrantyMonths}T
                        </div>
                        <h3 className="text-sm font-bold text-zinc-900 dark:text-white line-clamp-2 mt-0.5">
                          {p.model}
                        </h3>
                        {p.assetType === 'hang_doi_tac' && (
                          <div className="text-[11px] font-bold text-sky-700 dark:text-sky-300 truncate mt-0.5">
                            Đối tác chủ hàng: {p.partnerName || p.supplier}
                          </div>
                        )}
                        <div className="flex flex-wrap items-baseline gap-2 mt-1 tabular-nums">
                          <span className="text-sm font-extrabold text-amber-700 dark:text-[#FACC15]">
                            {formatVND(p.intendedPrice)}
                          </span>
                          {p.promoPrice && p.promoPrice > 0 && (
                            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                              KM: {formatVND(p.promoPrice)}
                            </span>
                          )}
                          {!hideCostPrice && p.importPrice && p.importPrice > 0 && (
                            <span className="text-[11px] text-zinc-600 dark:text-zinc-400">
                              Vốn: {formatVND(p.importPrice)}
                            </span>
                          )}
                        </div>
                        {p.assetType === 'tai_san' && (p.repairLogs?.length || p.depreciationNote) && (
                          <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate mt-0.5">
                            {p.repairLogs?.length ? `Sửa chữa: ${p.repairLogs.length} lần` : ''}
                            {p.repairLogs?.length && p.depreciationNote ? ' · ' : ''}
                            {p.depreciationNote || ''}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs">
                      <div className="text-zinc-600 dark:text-zinc-400 truncate tabular-nums">
                        Tồn: <strong className={p.quantity > 0 ? 'text-amber-700 dark:text-[#FACC15]' : 'text-red-600 dark:text-red-400'}>{p.quantity}</strong> ·{' '}
                        {inStockSerialCount} Serial · Nhập: {formatDateVN(p.importDate)}
                        {p.importBillCode ? ` · Bill ${p.importBillCode}` : ''}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {p.importBillPhotos && p.importBillPhotos.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setBillViewer({
                                title: `${p.category} ${p.model}`.trim(),
                                billCode: p.importBillCode,
                                supplier: p.supplier,
                                importDate: p.importDate,
                                importPrice: p.importPrice,
                                photos: p.importBillPhotos || [],
                                activeIndex: 0,
                                product: p,
                              })
                            }
                            className="min-h-[38px] inline-flex items-center gap-1 rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] px-2.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-[#FACC15]"
                            title="Xem ảnh bill nhập hàng"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Bill</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="min-h-[38px] inline-flex items-center gap-1 rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] px-3 py-1.5 text-xs font-semibold text-zinc-900 dark:text-white"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                          <span>Chi tiết / Sửa</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Import Bill Archive & Lookup */}
      {subTab === 'bill_nhap' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tra bill nhập theo Mã bill, Nhà cung cấp, Model, Ngày nhập hoặc Serial/IMEI..."
                className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 pl-10 pr-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={onGoToImport}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FACC15] px-4 py-2 text-xs font-extrabold text-zinc-950 hover:bg-yellow-300 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nhập hàng &amp; chụp bill mới</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              {
                id: 'with_bill',
                label: `Đã có bill nhập (${billRecords.filter((r) => r.billPhotos.length > 0 || r.billCode).length})`,
              },
              { id: 'all', label: `Tất cả lô nhập (${billRecords.length})` },
              {
                id: 'missing_bill',
                label: `Chưa chụp bill (${billRecords.filter((r) => r.billPhotos.length === 0 && !r.billCode).length})`,
              },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setBillFilterMode(f.id as typeof billFilterMode)}
                className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs font-bold border transition whitespace-nowrap ${
                  billFilterMode === f.id
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredBillRecords.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center space-y-2">
              <FileText className="w-8 h-8 text-zinc-400 dark:text-zinc-600 mx-auto" />
              <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
                {billFilterMode === 'with_bill'
                  ? 'Chưa có bill nhập hàng nào được chụp'
                  : 'Không tìm thấy lô nhập khớp với từ khóa'}
              </p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Khi nhập hàng ở mục Nhập kho (hoặc trong Chi tiết sản phẩm), hãy chụp ảnh bill nhà cung cấp để lưu lại đối chiếu.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredBillRecords.map((rec) => (
                <div
                  key={rec.key}
                  className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 flex gap-3.5 justify-between"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (rec.billPhotos.length > 0) {
                        setBillViewer({
                          title: rec.productName,
                          billCode: rec.billCode,
                          supplier: rec.supplier,
                          importDate: rec.importDate,
                          importPrice: rec.importPrice,
                          photos: rec.billPhotos,
                          activeIndex: 0,
                          product: rec.product,
                        });
                      } else if (rec.product) {
                        openEditModal(rec.product);
                      }
                    }}
                    className="w-20 h-28 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] overflow-hidden shrink-0 flex flex-col items-center justify-center text-zinc-500"
                  >
                    {rec.billPhotos[0] ? (
                      <img
                        src={rec.billPhotos[0]}
                        alt={`Bill nhập ${rec.productName}`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <>
                        <Camera className="w-5 h-5 mb-1 text-zinc-500" />
                        <span className="text-[10px] font-semibold px-1 text-center">
                          Chưa có ảnh
                        </span>
                      </>
                    )}
                  </button>

                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs tabular-nums">
                        <span className="font-mono font-extrabold text-amber-700 dark:text-[#FACC15]">
                          {rec.billCode || 'Chưa ghi mã bill'}
                        </span>
                        <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">·</span>
                        <span className="text-zinc-700 dark:text-zinc-300 font-semibold">
                          Ngày nhập: {formatDateVN(rec.importDate)}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-zinc-900 dark:text-white line-clamp-2">
                        {rec.productName}
                      </div>
                      <div className="text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                        NCC: <span className="text-zinc-800 dark:text-zinc-200">{rec.supplier || '—'}</span>
                        {!hideCostPrice && typeof rec.importPrice === 'number' && rec.importPrice > 0
                          ? ` · Giá nhập: ${formatVND(rec.importPrice)}`
                          : ''}
                        {rec.condition ? ` · ${getProductConditionLabel(rec.condition)}` : ''}
                      </div>
                      {rec.serials.length > 0 && (
                        <div className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 truncate">
                          Serial: {rec.serials.join(', ')}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {rec.billPhotos.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setBillViewer({
                              title: rec.productName,
                              billCode: rec.billCode,
                              supplier: rec.supplier,
                              importDate: rec.importDate,
                              importPrice: rec.importPrice,
                              photos: rec.billPhotos,
                              activeIndex: 0,
                              product: rec.product,
                            })
                          }
                          className="min-h-[38px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3 py-1.5 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Xem bill ({rec.billPhotos.length} ảnh)</span>
                        </button>
                      )}
                      {rec.product && (
                        <button
                          type="button"
                          onClick={() => openEditModal(rec.product!)}
                          className="min-h-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1.5"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                          <span>{rec.billPhotos.length > 0 ? 'Sửa SP / Bill' : 'Chụp bổ sung bill'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Revenue & Manual Profit Verification */}
      {subTab === 'doanh_thu' && (
        <RevenueManagerView
          invoices={invoices}
          products={products}
          settings={settings}
          hideCostPrice={hideCostPrice}
          onUpdateInvoice={async (updated, note) => {
            if (onSaveInvoiceMeta) {
              await onSaveInvoiceMeta(updated, note);
            }
          }}
          onOpenEditInvoice={(inv) => setEditingInvoice(inv)}
        />
      )}

      {/* Sales History & Warranty Lookup */}
      {subTab === 'lich_su' && (() => {
        const expiringAlerts: Array<{
          invoice: SaleInvoice;
          itemName: string;
          serials: string[];
          expiryIso: string;
          daysLeft: number;
        }> = [];
        for (const inv of invoices) {
          if (inv.documentType === 'quote' || inv.status === 'cancelled') continue;
          const saleDate = inv.createdAt.split('T')[0];
          for (const it of inv.items) {
            if (it.isAccessory || it.warrantyMonths <= 0) continue;
            const expiryIso = getWarrantyExpiryISO(saleDate, it.warrantyMonths);
            const daysLeft = getDaysUntilISO(expiryIso);
            if (daysLeft >= 0 && daysLeft <= 30) {
              expiringAlerts.push({
                invoice: inv,
                itemName: it.name,
                serials: it.serials,
                expiryIso,
                daysLeft,
              });
            }
          }
        }
        expiringAlerts.sort((a, b) => a.daysLeft - b.daysLeft);

        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tra cứu Serial/IMEI, Mã hóa đơn, SĐT, Tên khách hoặc Nguồn nhập..."
                  className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 pl-10 pr-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>
              {!hideCostPrice && (
                <button
                  type="button"
                  onClick={() => setSubTab('doanh_thu')}
                  className="min-h-[44px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2 text-xs font-extrabold text-zinc-950 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <TrendingUp className="w-4 h-4" />
                  <span>Xem Doanh thu Tuần / Tháng / Năm</span>
                </button>
              )}
            </div>

            {expiringAlerts.length > 0 && (
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-700/60 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Cảnh báo {expiringAlerts.length} sản phẩm sắp hết hạn bảo hành (trong 30 ngày tới)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowExpiringWarranties((v) => !v)}
                    className="text-[11px] font-bold text-amber-800 dark:text-amber-200 hover:underline"
                  >
                    {showExpiringWarranties ? 'Thu gọn' : 'Mở xem'}
                  </button>
                </div>
                {showExpiringWarranties && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                    {expiringAlerts.slice(0, 6).map((al, i) => (
                      <div
                        key={`${al.invoice.id}-exp-${i}`}
                        className="rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-zinc-900 dark:text-white truncate">{al.itemName}</div>
                          <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate tabular-nums">
                            {al.invoice.customerName}
                            {al.invoice.customerPhone ? ` (${al.invoice.customerPhone})` : ''} · Hết BH{' '}
                            <strong className="text-amber-700 dark:text-amber-300">{formatDateVN(al.expiryIso)}</strong> (còn{' '}
                            {al.daysLeft} ngày)
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewInvoice(al.invoice)}
                          className="min-h-[34px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-2.5 text-[11px] font-bold text-amber-700 dark:text-[#FACC15] shrink-0"
                        >
                          Xem đơn
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Direct Serial / IMEI Origin & Sale Trace */}
            {serialTraceResults.length > 0 && (
              <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-amber-700 dark:text-[#FACC15]">
                    Truy xuất Serial / IMEI ({serialTraceResults.length} kết quả)
                  </h3>
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">
                    Hiển thị ngày nhập kho &amp; hóa đơn đã xuất bán
                  </span>
                </div>
                <div className="space-y-2.5">
                  {serialTraceResults.map((entry) => {
                    const soldDate = entry.soldAt ? entry.soldAt.split('T')[0] : '';
                    return (
                      <div
                        key={entry.key}
                        className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span className="font-mono font-extrabold text-amber-700 dark:text-[#FACC15] tabular-nums">
                              {entry.serial}
                            </span>
                            <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">·</span>
                            <span
                              className={`font-bold ${
                                entry.status === 'sold' ? 'text-emerald-700 dark:text-emerald-300' : 'text-sky-700 dark:text-sky-300'
                              }`}
                            >
                              {entry.status === 'sold' ? 'Đã xuất bán' : 'Còn trong kho'}
                            </span>
                            <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">·</span>
                            <span className="font-semibold text-zinc-900 dark:text-white">{entry.productName}</span>
                            {entry.condition && (
                              <>
                                <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">·</span>
                                <span className="text-zinc-700 dark:text-zinc-300">
                                  {getProductConditionLabel(entry.condition)}
                                </span>
                              </>
                            )}
                          </div>

                          <div className="text-xs text-zinc-700 dark:text-zinc-300 tabular-nums">
                            <span className="text-zinc-600 dark:text-zinc-400">Nguồn nhập:</span>{' '}
                            <strong className="text-zinc-900 dark:text-white">
                              {entry.importDate
                                ? `Ngày ${formatDateVN(entry.importDate)}`
                                : 'Chưa ghi nhận ngày nhập'}
                            </strong>
                            {entry.supplier ? ` · NCC: ${entry.supplier}` : ''}
                            {entry.importBillCode ? ` · Bill nhập: ${entry.importBillCode}` : ''}
                            {!hideCostPrice &&
                            typeof entry.importPrice === 'number' &&
                            entry.importPrice > 0
                              ? ` · Giá nhập: ${formatVND(entry.importPrice)}`
                              : ''}
                          </div>

                          {entry.status === 'sold' ? (
                            <div className="text-xs text-zinc-700 dark:text-zinc-300 tabular-nums">
                              <span className="text-zinc-600 dark:text-zinc-400">Xuất bán:</span>{' '}
                              {soldDate ? `Ngày ${formatDateVN(soldDate)}` : 'Đã bán'}
                              {entry.invoiceCode ? ` · Đơn ${entry.invoiceCode}` : ''}
                              {entry.customerName ? ` · Khách: ${entry.customerName}` : ''}
                              {entry.customerPhone ? ` (${entry.customerPhone})` : ''}
                              {soldDate && entry.warrantyMonths > 0
                                ? ` · BH đến ${addMonthsToDateVN(soldDate, entry.warrantyMonths)}`
                                : ''}
                            </div>
                          ) : (
                            <div className="text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                              Hiện còn trong kho (tồn {entry.matchedProduct?.quantity ?? 0} chiếc)
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {entry.importBillPhotos.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setBillViewer({
                                  title: entry.productName,
                                  billCode: entry.importBillCode,
                                  supplier: entry.supplier,
                                  importDate: entry.importDate,
                                  importPrice: entry.importPrice,
                                  photos: entry.importBillPhotos,
                                  activeIndex: 0,
                                  product: entry.matchedProduct,
                                })
                              }
                              className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-[#FACC15] inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Xem bill nhập</span>
                            </button>
                          )}
                          {entry.matchedInvoice && (
                            <button
                              type="button"
                              onClick={() => setPreviewInvoice(entry.matchedInvoice!)}
                              className="min-h-[40px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3 py-1.5 text-xs font-extrabold text-zinc-950 whitespace-nowrap"
                            >
                              Xem / In hóa đơn
                            </button>
                          )}
                          {entry.matchedProduct && (
                            <button
                              type="button"
                              onClick={() => openEditModal(entry.matchedProduct!)}
                              className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white whitespace-nowrap"
                            >
                              Chi tiết SP
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {filteredInvoices.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center text-sm text-zinc-600 dark:text-zinc-400">
                {invoices.length === 0
                  ? 'Chưa có hóa đơn bán hàng nào được lưu.'
                  : 'Không tìm thấy hóa đơn khớp với từ khóa tra cứu.'}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredInvoices.map((inv) => {
                  const saleDate = inv.createdAt.split('T')[0];
                  const mainItems = inv.items.filter((i) => !i.isAccessory);
                  const mainItem = mainItems[0];
                  const firstMatchedProduct = mainItems
                    .map((it) => resolveImportInfo(it).matchedProduct)
                    .find((p): p is ProductItem => Boolean(p));
                  const isCancelled = inv.status === 'cancelled';

                  return (
                    <div
                      key={inv.id}
                      className={`rounded-2xl bg-white dark:bg-[#141418] border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isCancelled ? 'border-red-200 dark:border-red-900/60 opacity-80' : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs text-zinc-600 dark:text-zinc-400 font-mono tabular-nums">
                          {inv.invoiceCode} · Ngày bán: {formatDateVN(saleDate)}
                          {isCancelled && (
                            <span className="text-red-600 dark:text-red-400 font-sans font-bold">
                              {' '}· ĐÃ HỦY{inv.cancelReason ? ` (${inv.cancelReason})` : ''}
                            </span>
                          )}
                          {inv.editHistory && inv.editHistory.length > 0 && (
                            <span className="text-sky-700 dark:text-sky-300 font-sans">
                              {' '}· Đã sửa {inv.editHistory.length} lần
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-zinc-900 dark:text-white">
                          {inv.customerName} {inv.customerPhone ? `· ${inv.customerPhone}` : ''}
                        </div>
                        <div className="text-xs text-zinc-700 dark:text-zinc-300">
                          {inv.items.map((it) => `${it.name} (×${it.quantity})`).join(' + ')}
                        </div>
                        {typeof inv.debtAmount === 'number' && inv.debtAmount > 0 && !isCancelled && (
                          <div className="text-xs font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                            Đã thu: {formatVND(inv.paidAmount || 0)} · Còn nợ:{' '}
                            {formatVND(inv.debtAmount)}
                          </div>
                        )}
                        {mainItem && mainItem.serials.length > 0 && (
                          <div className="text-xs font-mono text-amber-700 dark:text-[#FACC15]">
                            Serial: {mainItem.serials.join(', ')} · Hạn BH đến{' '}
                            {addMonthsToDateVN(saleDate, mainItem.warrantyMonths)}
                          </div>
                        )}
                        {mainItems.map((it, idx) => {
                          const info = resolveImportInfo(it);
                          if (
                            !info.importDate &&
                            !info.supplier &&
                            !info.importPrice &&
                            !info.importBillCode
                          ) {
                            return null;
                          }
                          return (
                            <div
                              key={`${inv.id}-imp-${idx}`}
                              className="text-xs text-zinc-600 dark:text-zinc-400 tabular-nums"
                            >
                              Nguồn nhập{mainItems.length > 1 ? ` (${it.name})` : ''}:{' '}
                              <span className="text-zinc-800 dark:text-zinc-200 font-semibold">
                                {info.importDate
                                  ? `Nhập ngày ${formatDateVN(info.importDate)}`
                                  : 'Chưa rõ ngày nhập'}
                              </span>
                              {info.supplier ? ` · NCC: ${info.supplier}` : ''}
                              {info.importBillCode ? ` · Bill nhập: ${info.importBillCode}` : ''}
                              {info.condition ? ` · ${getProductConditionLabel(info.condition)}` : ''}
                              {!hideCostPrice &&
                              typeof info.importPrice === 'number' &&
                              info.importPrice > 0
                                ? ` · Giá nhập: ${formatVND(info.importPrice)}`
                                : ''}
                            </div>
                          );
                        })}

                        {!hideCostPrice && !isCancelled && inv.documentType !== 'quote' && (
                          <div className="pt-1 space-y-1.5">
                            <div className="text-xs tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
                              {typeof inv.manualProfitCheck === 'number' ? (
                                <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                                  Lãi hóa đơn: {formatVND(inv.manualProfitCheck)}
                                  {inv.profitCheckNote ? ` (${inv.profitCheckNote})` : ''}
                                </span>
                              ) : (
                                <span className="text-amber-700 dark:text-amber-300 font-semibold">
                                  Chưa điền lãi từ hóa đơn
                                </span>
                              )}
                            </div>

                            {quickProfitInvoiceId === inv.id && onSaveInvoiceMeta && (
                              <div className="rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-2.5 flex flex-col sm:flex-row gap-2">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={quickProfitInput}
                                  onChange={(e) =>
                                    setQuickProfitInput(formatSignedNumberInput(e.target.value))
                                  }
                                  placeholder="Nhập tiền lãi (VNĐ)..."
                                  className="w-full sm:w-40 min-h-[36px] rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs font-extrabold text-amber-700 dark:text-[#FACC15] tabular-nums focus:border-[#FACC15] focus:outline-none"
                                />
                                <input
                                  type="text"
                                  value={quickProfitNoteInput}
                                  onChange={(e) => setQuickProfitNoteInput(e.target.value)}
                                  placeholder="Ghi chú lãi (trừ ship, giảm giá)..."
                                  className="flex-1 min-h-[36px] rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                                />
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={savingQuickProfit}
                                    onClick={async () => {
                                      const parsed = parseSignedVNDInput(quickProfitInput);
                                      if (parsed === null) return;
                                      setSavingQuickProfit(true);
                                      try {
                                        const updated: SaleInvoice = {
                                          ...inv,
                                          manualProfitCheck: parsed,
                                          profitCheckNote: quickProfitNoteInput.trim() || undefined,
                                          profitVerified: true,
                                          profitVerifiedAt: new Date().toISOString(),
                                        };
                                        await onSaveInvoiceMeta(
                                          updated,
                                          `Điền lãi hóa đơn: ${formatVND(parsed)}`
                                        );
                                        setQuickProfitInvoiceId(null);
                                      } finally {
                                        setSavingQuickProfit(false);
                                      }
                                    }}
                                    className="min-h-[36px] rounded-lg bg-[#FACC15] hover:bg-yellow-300 px-3 text-xs font-extrabold text-zinc-950 whitespace-nowrap disabled:opacity-60"
                                  >
                                    {savingQuickProfit ? 'Lưu...' : 'Lưu lãi'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setQuickProfitInvoiceId(null)}
                                    className="min-h-[36px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] px-2.5 text-xs text-zinc-700 dark:text-zinc-300"
                                  >
                                    Đóng
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                        <div
                          className={`text-base font-extrabold tabular-nums ${
                            isCancelled ? 'line-through text-zinc-500' : 'text-amber-700 dark:text-[#FACC15]'
                          }`}
                        >
                          {formatVND(inv.totalAmount)}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {(() => {
                            const billItemInfo = mainItems
                              .map((it) => ({ item: it, info: resolveImportInfo(it) }))
                              .find((x) => x.info.importBillPhotos.length > 0);
                            if (!billItemInfo) return null;
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  setBillViewer({
                                    title: billItemInfo.item.name,
                                    billCode: billItemInfo.info.importBillCode,
                                    supplier: billItemInfo.info.supplier,
                                    importDate: billItemInfo.info.importDate,
                                    importPrice: billItemInfo.info.importPrice,
                                    photos: billItemInfo.info.importBillPhotos,
                                    activeIndex: 0,
                                    product: billItemInfo.info.matchedProduct,
                                  })
                                }
                                className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-2 text-xs font-bold text-amber-700 dark:text-[#FACC15] inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>Xem bill nhập</span>
                              </button>
                            );
                          })()}
                          {firstMatchedProduct && (
                            <button
                              type="button"
                              onClick={() => openEditModal(firstMatchedProduct)}
                              className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-2 text-xs font-bold text-zinc-900 dark:text-white whitespace-nowrap"
                            >
                              Xem SP gốc
                            </button>
                          )}
                          {!hideCostPrice && !isCancelled && inv.documentType !== 'quote' && onSaveInvoiceMeta && (
                            <button
                              type="button"
                              onClick={() => {
                                if (quickProfitInvoiceId === inv.id) {
                                  setQuickProfitInvoiceId(null);
                                  return;
                                }
                                setQuickProfitInvoiceId(inv.id);
                                setQuickProfitInput(
                                  typeof inv.manualProfitCheck === 'number'
                                    ? formatSignedNumberInput(String(Math.round(inv.manualProfitCheck)))
                                    : ''
                                );
                                setQuickProfitNoteInput(inv.profitCheckNote || '');
                              }}
                              className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap"
                            >
                              {typeof inv.manualProfitCheck === 'number' ? 'Sửa lãi' : 'Điền lãi'}
                            </button>
                          )}
                          {!isCancelled && (
                            <button
                              type="button"
                              onClick={() => setEditingInvoice(inv)}
                              className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-2 text-xs font-bold text-amber-700 dark:text-[#FACC15] inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Sửa đơn</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(inv)}
                            className="min-h-[40px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3.5 py-2 text-xs font-extrabold text-zinc-950 whitespace-nowrap"
                          >
                            Xem / In lại PDF
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Stock Audit & Operation Logs */}
      {subTab === 'lich_su_kho' && (() => {
        const qNorm = normalizeVietnameseText(auditSearchQuery.trim());
        const filteredLogs = auditLogs.filter((log) => {
          if (!qNorm) return true;
          return normalizeVietnameseText(`${log.actorName} ${log.action} ${log.summary}`).includes(qNorm);
        });
        const actionLabel = (action: StockAuditEntry['action']) => {
          switch (action) {
            case 'import':
              return 'Nhập kho';
            case 'sale':
              return 'Xuất bán';
            case 'edit_invoice':
              return 'Sửa hóa đơn';
            case 'cancel_invoice':
              return 'Hủy hóa đơn';
            case 'edit_product':
              return 'Sửa sản phẩm / giá';
            case 'delete_product':
              return 'Xóa sản phẩm';
            default:
              return 'Điều chỉnh kho';
          }
        };
        return (
          <div className="space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={auditSearchQuery}
                onChange={(e) => setAuditSearchQuery(e.target.value)}
                placeholder="Tìm lịch sử theo người thao tác, mã đơn, model hoặc hành động..."
                className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 pl-10 pr-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
            </div>
            {filteredLogs.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center text-sm text-zinc-600 dark:text-zinc-400">
                Chưa có lịch sử nhập / xuất / sửa kho nào được ghi nhận.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-bold text-amber-700 dark:text-[#FACC15]">
                        {actionLabel(log.action)} · <span className="text-zinc-900 dark:text-white">{log.actorName}</span>
                      </div>
                      <div className="text-xs text-zinc-700 dark:text-zinc-300">{log.summary}</div>
                    </div>
                    <div className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 tabular-nums shrink-0">
                      {formatDateTimeVN(log.timestamp)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Supermarket Partner Staff Directory */}
      {subTab === 'doi_tac_sieu_thi' && (
        <SupermarketPartnersManager
          partners={supermarketPartners}
          onSavePartners={onSaveSupermarketPartners || (async () => {})}
        />
      )}

      {/* User Guide & App Version */}
      {subTab === 'huong_dan' && (
        <UserGuideView
          onNavigate={
            onNavigateGlobal ||
            ((_, sub) => {
              if (sub) setSubTab(sub);
            })
          }
        />
      )}

      {/* Customer Database */}
      {subTab === 'khach_hang' && (
        <CustomerDatabaseView
          invoices={invoices}
          products={products}
          onPreviewInvoice={setPreviewInvoice}
          onEditInvoice={setEditingInvoice}
          onSelectCustomerForSale={onCreateSaleForCustomer}
        />
      )}

      {/* Brand Warranty Policies */}
      {subTab === 'bao_hanh_hang' && (
        <BrandWarrantyManager
          brandWarranties={brandWarranties}
          onSaveBrandWarranties={onSaveBrandWarranties}
        />
      )}

      {/* Installation Collaborator Technicians */}
      {subTab === 'cong_tac_vien' && (
        <InstallerTechniciansManager
          technicians={installerTechnicians}
          onSaveTechnicians={onSaveInstallerTechnicians}
        />
      )}

      {/* Google Site Manager */}
      {subTab === 'google_site' && (
        <GoogleSiteManagerView
          products={products}
          categories={categories}
          settings={settings}
          onGoToGoogleSync={() => setSubTab('dong_bo_google')}
        />
      )}

      {/* Google Drive & Google Photos Cloud Sync */}
      {subTab === 'dong_bo_google' && (
        <GoogleSyncView
          products={products}
          invoices={invoices}
          quotes={quotes}
          onReloadDatabase={onReloadDatabase}
          onOpenSingleFileBackup={() => setSubTab('backup_chuyen_may')}
        />
      )}

      {/* Single-File Backup & Device Migration */}
      {subTab === 'backup_chuyen_may' && (
        <SingleFileBackupView
          products={products}
          invoices={invoices}
          customerQuotes={customerQuotes}
          quotes={quotes}
          settings={settings}
          onReloadDatabase={onReloadDatabase}
          onOpenGoogleSync={() =>
            onNavigateGlobal
              ? onNavigateGlobal('inventory', 'dong_bo_google')
              : setSubTab('dong_bo_google')
          }
        />
      )}

      {/* Dedicated Admin Key Portal & Device Licensing */}
      {subTab === 'quan_tri_key' && (
        <LicenseAdminConsole
          settings={settings}
          adminToken={adminToken}
          onSetAdminToken={(token) => onSetAdminToken?.(token)}
          onUpdateLicense={async (nextLicense) => {
            await onUpdateSettings({
              ...settings,
              license: nextLicense,
            });
          }}
        />
      )}

      {/* Store Contact, Owner Info, Security & Backup */}
      {subTab === 'cai_dat' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Store Info & Owner Contact */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
            <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
              <Store className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
              Thông tin cửa hàng &amp; Liên hệ chủ cửa hàng
            </h2>

            <div className="space-y-3">
              {/* Store Logo Upload & Preview */}
              <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3.5 flex flex-col sm:flex-row sm:items-center gap-3.5">
                <div className="w-20 h-20 rounded-full bg-black p-0.5 border-2 border-[#FACC15] overflow-hidden shrink-0 mx-auto sm:mx-0">
                  <img
                    src={storeLogo || STORE_LOGO_PATH}
                    alt={`Logo ${storeName || 'cửa hàng'}`}
                    className="w-full h-full object-cover rounded-full"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
                  <div>
                    <div className="text-xs font-bold text-zinc-900 dark:text-white">
                      Logo cửa hàng (Màn hình đăng nhập, trên cùng &amp; bill in)
                    </div>
                    <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
                      Chọn ảnh vuông hoặc tròn của shop để thay thế logo mặc định khi mở khóa &amp; in hóa đơn
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <button
                      type="button"
                      onClick={() => logoUploadInputRef.current?.click()}
                      className="min-h-[40px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3.5 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Đổi Logo cửa hàng</span>
                    </button>
                    {storeLogo && (
                      <button
                        type="button"
                        onClick={() => {
                          setStoreLogo('');
                          setSettingsMsg('Đã chọn về Logo mặc định. Bấm "Lưu Thông Tin..." để áp dụng.');
                        }}
                        className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-red-500 hover:text-red-600 dark:hover:text-red-300 px-3 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                      >
                        Dùng Logo mặc định
                      </button>
                    )}
                    <input
                      ref={logoUploadInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleUploadStoreLogo}
                      className="hidden"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Tên cửa hàng (hiển thị trên cùng, màn hình đăng nhập &amp; hóa đơn)
                </label>
                <input
                  type="text"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="VD: Điện Máy Long shop"
                  className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm font-semibold text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Thông tin chủ cửa hàng (Tên / Chức danh)
                </label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Chủ cửa hàng Điện máy siêu rẽ"
                  className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Hotline / Zalo liên hệ
                </label>
                <input
                  type="tel"
                  value={storePhone}
                  onChange={(e) => setStorePhone(e.target.value)}
                  placeholder="09.33333.253 - 09.33333.493"
                  className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white tabular-nums focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Địa chỉ kho hàng / cửa hàng
                </label>
                <input
                  type="text"
                  value={storeAddress}
                  onChange={(e) => setStoreAddress(e.target.value)}
                  placeholder="334 Phú Định P.Phú Định HCM"
                  className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Lời cảm ơn cuối hóa đơn khi in bill
                  </label>
                  {invoiceFooterNote !== DEFAULT_INVOICE_FOOTER_NOTE && (
                    <button
                      type="button"
                      onClick={() => setInvoiceFooterNote(DEFAULT_INVOICE_FOOTER_NOTE)}
                      className="text-[11px] font-semibold text-amber-700 dark:text-[#FACC15] hover:underline"
                    >
                      Khôi phục mẫu mặc định
                    </button>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={invoiceFooterNote}
                  onChange={(e) => setInvoiceFooterNote(e.target.value)}
                  placeholder={DEFAULT_INVOICE_FOOTER_NOTE}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>
            </div>

              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                    <span>QR Chuyển khoản cuối bill khi in</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQrPaymentEnabled((v) => !v)}
                    className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold transition ${
                      qrPaymentEnabled
                        ? 'bg-[#FACC15] text-zinc-950'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {qrPaymentEnabled ? 'Đang bật' : 'Đang tắt'}
                  </button>
                </div>

                {qrPaymentEnabled && (
                  <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-3">
                    <div className="grid grid-cols-2 gap-1.5 bg-white dark:bg-[#141418] p-1 rounded-xl border border-zinc-200 dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => setQrMode('vietqr')}
                        className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                          qrMode === 'vietqr'
                            ? 'bg-[#FACC15] text-zinc-950'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        VietQR Tự Động (Theo tiền bill)
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrMode('custom_image')}
                        className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                          qrMode === 'custom_image'
                            ? 'bg-[#FACC15] text-zinc-950'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        Tải Ảnh QR Có Sẵn
                      </button>
                    </div>

                    {qrMode === 'vietqr' ? (
                      <div className="space-y-2.5">
                        <div>
                          <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                            Ngân hàng thụ hưởng
                          </label>
                          <select
                            value={bankBin}
                            onChange={(e) => setBankBin(e.target.value)}
                            className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                          >
                            {VIETNAM_BANKS.map((bank) => (
                              <option key={bank.bin} value={bank.bin}>
                                {bank.shortName} — {bank.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                              Số tài khoản
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={bankAccountNumber}
                              onChange={(e) => setBankAccountNumber(e.target.value)}
                              placeholder="VD: 0933333253"
                              className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm font-mono font-bold text-amber-700 dark:text-[#FACC15] focus:border-[#FACC15] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                              Tên chủ tài khoản
                            </label>
                            <input
                              type="text"
                              value={bankAccountName}
                              onChange={(e) => setBankAccountName(e.target.value.toUpperCase())}
                              placeholder="VD: NGUYEN VAN A"
                              className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs font-bold uppercase text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                            />
                          </div>
                        </div>

                        {qrPreviewUrl && (
                          <div className="flex items-center gap-3 rounded-xl bg-white p-2.5 text-slate-900">
                            <img
                              src={qrPreviewUrl}
                              alt="Xem trước VietQR"
                              className="w-16 h-16 shrink-0 border border-slate-200 rounded"
                            />
                            <div className="min-w-0 text-xs">
                              <div className="font-bold">VietQR · {getBankShortName(bankBin)}</div>
                              <div className="font-mono font-bold text-slate-800">{bankAccountNumber}</div>
                              {bankAccountName && <div className="truncate font-semibold">{bankAccountName}</div>}
                              <div className="text-[11px] text-slate-500">
                                Tự động điền đúng số tiền &amp; mã đơn khi in bill
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => qrUploadInputRef.current?.click()}
                            className="min-h-[42px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-3.5 py-2 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-2"
                          >
                            <Upload className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                            <span>{customBankQrImage ? 'Đổi ảnh mã QR khác' : 'Chọn ảnh mã QR từ máy'}</span>
                          </button>
                          {customBankQrImage && (
                            <button
                              type="button"
                              onClick={() => setCustomBankQrImage('')}
                              className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline"
                            >
                              Xóa ảnh
                            </button>
                          )}
                          <input
                            ref={qrUploadInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleUploadCustomQr}
                            className="hidden"
                          />
                        </div>
                        {customBankQrImage && (
                          <div className="flex items-center gap-3 rounded-xl bg-white p-2.5 text-slate-900">
                            <img
                              src={customBankQrImage}
                              alt="Ảnh QR chuyển khoản"
                              className="w-20 h-20 object-contain rounded border border-slate-200 bg-white"
                            />
                            <div className="text-xs text-slate-700">
                              Ảnh QR này sẽ được chèn gọn gàng ở cuối hóa đơn khi xuất PDF hoặc in WiFi.
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="text-sm font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                  <span>Bảo mật vân tay, Phân quyền &amp; Mã PIN</span>
                </div>

                {!settings.pinChangedFromDefault && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/70 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                    Cảnh báo bảo mật: App đang dùng mã PIN mặc định (<strong className="font-mono">123456</strong>). Hãy nhập mã PIN mới 6 số bên dưới để đổi ngay.
                  </div>
                )}

                <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                        Tên nhân viên / Người đang thao tác
                      </label>
                      <input
                        type="text"
                        value={activeStaffName}
                        onChange={(e) => setActiveStaffName(e.target.value)}
                        placeholder="VD: Chủ cửa hàng hoặc Nhân viên A"
                        className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                        Vai trò hiện tại
                      </label>
                      <select
                        value={activeStaffRole}
                        onChange={(e) => setActiveStaffRole(e.target.value as StaffRole)}
                        className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                      >
                        <option value="owner">Chủ cửa hàng (Toàn quyền)</option>
                        <option value="manager">Quản lý kho &amp; bán hàng</option>
                        <option value="sales">Nhân viên bán hàng</option>
                        <option value="warehouse">Nhân viên nhập kho &amp; Serial</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div>
                      <div className="text-xs font-bold text-zinc-900 dark:text-white">Ẩn giá vốn với nhân viên</div>
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                        Khi bật, tài khoản Bán hàng / Kho không thấy giá nhập vốn
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHideCostPriceForStaff((v) => !v)}
                      className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold transition shrink-0 ${
                        hideCostPriceForStaff
                          ? 'bg-[#FACC15] text-zinc-950'
                          : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {hideCostPriceForStaff ? 'Đang ẩn giá vốn' : 'Đang hiện'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Tự khóa app khi không thao tác
                    </label>
                    <select
                      value={autoLockMinutes}
                      onChange={(e) => setAutoLockMinutes(Number(e.target.value))}
                      className="min-h-[38px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-1 text-xs font-bold text-zinc-900 dark:text-white"
                    >
                      <option value={0}>Không tự khóa</option>
                      <option value={1}>Sau 1 phút</option>
                      <option value={5}>Sau 5 phút</option>
                      <option value={15}>Sau 15 phút</option>
                      <option value={30}>Sau 30 phút</option>
                    </select>
                  </div>
                </div>

                <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-zinc-900 dark:text-white">Khóa app khi mở lại</div>
                    <div className="text-xs text-zinc-600 dark:text-zinc-400">
                      Yêu cầu vân tay / khuôn mặt hoặc PIN khi vào ứng dụng
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, lockEnabled: !settings.lockEnabled })
                    }
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                      settings.lockEnabled
                        ? 'bg-[#FACC15] text-zinc-950'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {settings.lockEnabled ? 'Đang bật' : 'Đang tắt'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleEnableBiometric}
                  className="w-full min-h-[48px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-4 py-2.5 text-sm font-semibold text-zinc-900 dark:text-white flex items-center justify-center gap-2"
                >
                  <Fingerprint className="w-5 h-5 text-amber-700 dark:text-[#FACC15]" />
                  <span>
                    {settings.biometricEnabled
                      ? 'Đã bật Vân tay / Khuôn mặt (Nhấn để cài lại)'
                      : 'Đăng ký Vân tay / Khuôn mặt Xiaomi 17 Pro Max'}
                  </span>
                </button>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Đổi mã PIN 6 số (để trống nếu giữ nguyên)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="Nhập 6 chữ số mới"
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white tabular-nums focus:border-[#FACC15] focus:outline-none"
                  />
                </div>

                {settingsMsg && (
                  <div className="rounded-xl bg-amber-50 dark:bg-yellow-500/10 border border-amber-300 dark:border-yellow-500/30 px-3.5 py-2 text-xs font-medium text-amber-700 dark:text-yellow-300">
                    {settingsMsg}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSaveStoreAndPin}
                  className="w-full min-h-[48px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-zinc-950 text-sm font-extrabold"
                >
                  Lưu Thông Tin Cửa Hàng &amp; Bảo Mật
                </button>
              </div>
            </section>

          {/* Theme, Categories & Backup */}
          <div className="space-y-5">
            <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                  {settings.themeMode === 'light' ? (
                    <Sun className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
                  ) : (
                    <Moon className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
                  )}
                  <span>Giao diện hiển thị (Sáng / Tối)</span>
                </h2>
                <span className="text-[11px] font-semibold text-amber-700 dark:text-[#FACC15]">
                  {settings.themeMode === 'light' ? 'Đang dùng: Sáng' : 'Đang dùng: Tối'}
                </span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Chọn chế độ Sáng dễ nhìn ngoài trời nắng hoặc chế độ Tối dịu mắt khi làm việc ban đêm. Thay đổi được áp dụng và lưu tự động ngay lập tức.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, themeMode: 'light' })}
                  className={`min-h-[52px] rounded-xl border px-3.5 py-2.5 flex items-center justify-center gap-2 text-xs font-extrabold transition ${
                    settings.themeMode === 'light'
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15] shadow-sm'
                      : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15]'
                  }`}
                >
                  <Sun className="w-4 h-4" />
                  <span>Giao diện Sáng</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, themeMode: 'dark' })}
                  className={`min-h-[52px] rounded-xl border px-3.5 py-2.5 flex items-center justify-center gap-2 text-xs font-extrabold transition ${
                    settings.themeMode !== 'light'
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15] shadow-sm'
                      : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15]'
                  }`}
                >
                  <Moon className="w-4 h-4" />
                  <span>Giao diện Tối</span>
                </button>
              </div>
            </section>

            <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">Quản lý danh mục hàng hóa</h2>
              <CategoryManagerPanel
                categories={categories}
                products={products}
                onAddCategory={resolvedAddCategory}
                onRenameCategory={resolvedRenameCategory}
                onDeleteCategory={resolvedDeleteCategory}
                onCategoryRenamed={(oldName, newName) => {
                  if (selectedCat === oldName) setSelectedCat(newName);
                }}
                onCategoryDeleted={(deletedName, movedTo) => {
                  if (selectedCat === deletedName) setSelectedCat(movedTo || 'Tất cả');
                }}
              />
            </section>

            <section className="rounded-2xl bg-white dark:bg-[#141418] border border-amber-500/50 dark:border-[#FACC15]/40 p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-amber-700 dark:text-[#FACC15] flex items-center gap-2">
                  <KeyRound className="w-4 h-4" />
                  <span>Key bản quyền &amp; Bán App</span>
                </h2>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {settings.license?.planLabel || 'Đã kích hoạt'}
                  {(() => {
                    const daysLeft = getRemainingDaysCeil(settings.license?.expiresAt);
                    return daysLeft !== null ? ` · Còn ${daysLeft} ngày` : '';
                  })()}
                </span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Quản lý mã máy (Device ID), nâng cấp lên Key Full, hoặc mở{' '}
                <strong>Trang Quản Trị Key Admin</strong> (nhập Key Admin mặc định{' '}
                <code className="font-mono text-amber-700 dark:text-[#FACC15]">20041987</code> kể cả khi app đang chạy Key dùng thử 7 ngày).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSubTab('quan_tri_key')}
                  className="min-h-[46px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2 text-xs font-extrabold text-zinc-950 inline-flex items-center justify-center gap-2"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Mở Trang Quản Trị Key</span>
                </button>
                {onOpenLicenseManager && (
                  <button
                    type="button"
                    onClick={onOpenLicenseManager}
                    className="min-h-[46px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-4 py-2 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center justify-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                    <span>Mở nhanh cửa sổ Key</span>
                  </button>
                )}
              </div>
            </section>

            <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                  <FileArchive className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Backup 1 File Chuyển Máy &amp; Khôi phục</span>
                </h2>
                <span className="text-xs font-mono font-bold text-amber-700 dark:text-[#FACC15]">{APP_VERSION}</span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Đóng gói toàn bộ kho hàng, <strong>100% ảnh sản phẩm, ảnh bill, bảng giá, logo, QR</strong> và hóa đơn vào đúng 1 file duy nhất để chuyển sang máy mới mà không cần chép ảnh riêng.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('backup_chuyen_may')}
                className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 text-xs font-extrabold inline-flex items-center justify-center gap-2 transition"
              >
                <FileArchive className="w-4 h-4" />
                <span>Mở Backup 1 file chuyển máy (Gửi Zalo / Xem chi tiết ảnh)</span>
              </button>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="min-h-[46px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-4 py-2 text-xs font-semibold text-zinc-900 dark:text-white inline-flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                  <span>Tải nhanh 1 file (.json)</span>
                </button>
                <button
                  type="button"
                  onClick={() => backupImportRef.current?.click()}
                  className="min-h-[46px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-4 py-2 text-xs font-semibold text-zinc-900 dark:text-white inline-flex items-center justify-center gap-2"
                >
                  <Upload className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                  <span>Khôi phục từ file (.json / .dmpro)</span>
                </button>
                <input
                  ref={backupImportRef}
                  type="file"
                  accept=".json,.dmpro,application/json,application/octet-stream,*/*"
                  onChange={handleImportBackup}
                  className="hidden"
                />
              </div>
              <button
                type="button"
                onClick={() => setSubTab('dong_bo_google')}
                className="w-full min-h-[46px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2 text-xs font-extrabold text-zinc-950 inline-flex items-center justify-center gap-2"
              >
                <Cloud className="w-4 h-4" />
                <span>Đồng bộ Google Drive &amp; Google Photos</span>
              </button>
            </section>
          </div>
        </div>
      )}

      {/* Edit Product Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
          <div className="w-full max-w-2xl max-h-[92vh] bg-white dark:bg-[#141418] rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white truncate">
                Chỉnh sửa: {editingProduct.model}
              </h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Hình ảnh ({editingProduct.photos.length}/5) · Ảnh #1 là đại diện
                  </span>
                  {editingProduct.photos.length < 5 && (
                    <button
                      type="button"
                      onClick={() => editPhotoInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-[#FACC15]"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Thêm ảnh
                    </button>
                  )}
                  <input
                    ref={editPhotoInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleAddEditPhoto}
                    className="hidden"
                  />
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {editingProduct.photos.map((photo, idx) => (
                    <div
                      key={idx}
                      className="relative aspect-square rounded-xl overflow-hidden border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900"
                    >
                      <img src={photo} alt="" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setEditingProduct({
                            ...editingProduct,
                            photos: editingProduct.photos.filter((_, i) => i !== idx),
                          })
                        }
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center"
                      >
                        <X className="w-3 h-3" />
                      </button>
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...editingProduct.photos];
                            const picked = next.splice(idx, 1)[0];
                            next.unshift(picked);
                            setEditingProduct({ ...editingProduct, photos: next });
                          }}
                          className="absolute bottom-1 left-1 right-1 rounded bg-black/75 text-[9px] text-[#FACC15] py-0.5 text-center"
                        >
                          Làm #1
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Chủng loại
                  </label>
                  <select
                    value={editingProduct.category}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, category: e.target.value })
                    }
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Phân loại tài sản &amp; nguồn kho
                  </label>
                  <select
                    value={editingProduct.assetType}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        assetType: e.target.value as AssetType,
                      })
                    }
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white"
                  >
                    <option value="hang_hoa">Hàng hóa của cửa hàng</option>
                    <option value="hang_doi_tac">Hàng hóa của đối tác (tách riêng kho)</option>
                    <option value="tai_san">Tài sản cửa hàng</option>
                  </select>
                </div>
              </div>

              {editingProduct.assetType === 'hang_doi_tac' && (
                <div>
                  <label className="block text-xs font-semibold text-sky-700 dark:text-sky-300 mb-1">
                    Tên đối tác / Chủ hàng
                  </label>
                  <input
                    type="text"
                    value={editingProduct.partnerName || ''}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, partnerName: e.target.value })
                    }
                    placeholder="Nhập tên đối tác sở hữu mặt hàng này..."
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-sky-200 dark:border-sky-700/60 px-3 py-2 text-sm text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Tình trạng hàng
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {PRODUCT_CONDITION_OPTIONS.map((opt) => {
                    const active = (editingProduct.condition || 'moi') === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setEditingProduct({ ...editingProduct, condition: opt.value })
                        }
                        className={`min-h-[42px] rounded-xl px-2.5 py-1.5 text-xs font-bold border transition whitespace-nowrap ${
                          active
                            ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                            : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                        }`}
                      >
                        {opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Tên / Mã Model
                </label>
                <input
                  type="text"
                  value={editingProduct.model}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, model: e.target.value })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm font-semibold text-zinc-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Giá bán dự định
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editPriceInput}
                    onChange={(e) => setEditPriceInput(formatNumberInput(e.target.value))}
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm font-bold text-amber-700 dark:text-[#FACC15] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Giá khuyến mãi
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editPromoPriceInput}
                    onChange={(e) => setEditPromoPriceInput(formatNumberInput(e.target.value))}
                    placeholder="Tùy chọn"
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm font-bold text-emerald-700 dark:text-emerald-300 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Số lượng tồn
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editingProduct.quantity}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        quantity: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm font-bold text-zinc-900 dark:text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Bảo hành (tháng)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editingProduct.warrantyMonths}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        warrantyMonths: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm font-bold text-zinc-900 dark:text-white tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Trạng thái kho
                  </label>
                  <select
                    value={
                      editingProduct.inventoryStatus ||
                      (editingProduct.quantity <= 0 ? 'sold' : 'in_stock')
                    }
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        inventoryStatus: e.target.value as ProductStockStatus,
                      })
                    }
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white"
                  >
                    {PRODUCT_STOCK_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                {!hideCostPrice && (
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Giá nhập vốn (nội bộ)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={editImportPriceInput}
                      onChange={(e) => setEditImportPriceInput(formatNumberInput(e.target.value))}
                      placeholder="Không bắt buộc"
                      className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm font-semibold text-zinc-900 dark:text-white tabular-nums"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Đơn vị nhập
                  </label>
                  <input
                    type="text"
                    value={editingProduct.supplier}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, supplier: e.target.value })
                    }
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Ngày nhập
                  </label>
                  <input
                    type="date"
                    value={editingProduct.importDate}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, importDate: e.target.value })
                    }
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white tabular-nums"
                  />
                </div>
              </div>

              {editingProduct.assetType === 'tai_san' && (
                <div className="rounded-xl bg-zinc-100/80 dark:bg-[#1C1C22]/70 border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-3">
                  <div className="text-xs font-bold text-amber-700 dark:text-[#FACC15]">
                    Theo dõi khấu hao &amp; Lịch sử sửa chữa tài sản
                  </div>
                  <input
                    type="text"
                    value={editingProduct.depreciationNote || ''}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, depreciationNote: e.target.value })
                    }
                    placeholder="Ghi chú khấu hao / tình trạng sử dụng hiện tại..."
                    className="w-full min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-900 dark:text-white"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="date"
                      value={repairDate}
                      onChange={(e) => setRepairDate(e.target.value)}
                      className="min-h-[38px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2.5 text-xs text-zinc-900 dark:text-white tabular-nums"
                    />
                    <input
                      type="text"
                      value={repairNote}
                      onChange={(e) => setRepairNote(e.target.value)}
                      placeholder="Nội dung sửa chữa / bảo trì"
                      className="sm:col-span-2 min-h-[38px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2.5 text-xs text-zinc-900 dark:text-white"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={repairCostInput}
                        onChange={(e) => setRepairCostInput(formatNumberInput(e.target.value))}
                        placeholder="Chi phí"
                        className="flex-1 min-w-0 min-h-[38px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2.5 text-xs text-zinc-900 dark:text-white tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={handleAddRepairLog}
                        className="min-h-[38px] rounded-xl bg-[#FACC15] px-2.5 text-xs font-extrabold text-zinc-950 shrink-0"
                      >
                        Thêm
                      </button>
                    </div>
                  </div>
                  {(editingProduct.repairLogs || []).length > 0 && (
                    <div className="space-y-1.5 max-h-32 overflow-y-auto">
                      {(editingProduct.repairLogs || []).map((rep) => (
                        <div
                          key={rep.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-mono text-zinc-600 dark:text-zinc-400">{formatDateVN(rep.date)}</span>{' '}
                            · <span className="text-zinc-900 dark:text-white">{rep.note}</span>
                            {rep.cost > 0 && (
                              <span className="text-amber-700 dark:text-[#FACC15] tabular-nums">
                                {' '}· {formatVND(rep.cost)}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingProduct({
                                ...editingProduct,
                                repairLogs: (editingProduct.repairLogs || []).filter(
                                  (r) => r.id !== rep.id
                                ),
                              })
                            }
                            className="text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 p-1 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Import Bill inside Edit Modal */}
              <div className="rounded-xl bg-zinc-100/80 dark:bg-[#1C1C22]/70 border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                    <span>Bill nhập hàng ({(editingProduct.importBillPhotos || []).length}/4 ảnh)</span>
                  </span>
                  <div className="flex items-center gap-2">
                    {(editingProduct.importBillPhotos || []).length < 4 && (
                      <>
                        <button
                          type="button"
                          onClick={() => editBillCameraRef.current?.click()}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-[#FACC15] hover:underline"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>Chụp bill</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => editBillGalleryRef.current?.click()}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>Chọn ảnh</span>
                        </button>
                      </>
                    )}
                  </div>
                  <input
                    ref={editBillCameraRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleAddEditBillPhotos}
                    className="hidden"
                  />
                  <input
                    ref={editBillGalleryRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleAddEditBillPhotos}
                    className="hidden"
                  />
                </div>

                <div>
                  <input
                    type="text"
                    value={editingProduct.importBillCode || ''}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, importBillCode: e.target.value })
                    }
                    placeholder="Số bill / Mã phiếu nhập (VD: PN-281126)..."
                    className="w-full min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500"
                  />
                </div>

                {(editingProduct.importBillPhotos || []).length > 0 && (
                  <div className="grid grid-cols-4 gap-2">
                    {(editingProduct.importBillPhotos || []).map((photo, idx) => (
                      <div
                        key={idx}
                        className="relative aspect-[3/4] rounded-xl overflow-hidden border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900"
                      >
                        <img
                          src={photo}
                          alt={`Bill nhập ${idx + 1}`}
                          onClick={() =>
                            setBillViewer({
                              title: `${editingProduct.category} ${editingProduct.model}`.trim(),
                              billCode: editingProduct.importBillCode,
                              supplier: editingProduct.supplier,
                              importDate: editingProduct.importDate,
                              importPrice: editingProduct.importPrice,
                              photos: editingProduct.importBillPhotos || [],
                              activeIndex: idx,
                            })
                          }
                          className="w-full h-full object-cover cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setEditingProduct({
                              ...editingProduct,
                              importBillPhotos: (editingProduct.importBillPhotos || []).filter(
                                (_, i) => i !== idx
                              ),
                            })
                          }
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center hover:bg-red-600"
                          aria-label={`Xóa ảnh bill ${idx + 1}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Mô tả &amp; Thông số kỹ thuật
                  </label>
                  <button
                    type="button"
                    onClick={handleRefreshAISpecs}
                    disabled={aiRefreshing}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-[#FACC15] hover:underline"
                  >
                    {aiRefreshing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>Cập nhật AI Google</span>
                  </button>
                </div>
                {aiRefreshError && (
                  <div className="mb-2 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-200">
                    {aiRefreshError}
                  </div>
                )}
                <textarea
                  rows={4}
                  value={editingProduct.description}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, description: e.target.value })
                  }
                  className="w-full rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 leading-relaxed"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Danh sách Serial / IMEI ({editingProduct.serials.length})
                  </label>
                  <span className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                    Lô nhập ngày {formatDateVN(editingProduct.importDate)} · NCC:{' '}
                    {editingProduct.supplier || '—'}
                  </span>
                </div>
                <div className="flex gap-2 mb-2">
                  <input
                    type="text"
                    value={newSerialInput}
                    onChange={(e) => {
                      setNewSerialInput(e.target.value);
                      if (serialDupError) setSerialDupError('');
                    }}
                    placeholder="Thêm Serial/IMEI mới..."
                    className="flex-1 min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-mono uppercase text-zinc-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddSerialToEdit}
                    className="min-h-[40px] rounded-xl bg-[#FACC15] px-3 text-xs font-extrabold text-zinc-950"
                  >
                    Thêm
                  </button>
                </div>
                {serialDupError && (
                  <div className="mb-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/70 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                    {serialDupError}
                  </div>
                )}
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {editingProduct.serials.map((s, idx) => {
                    const matchedInv =
                      s.status === 'sold'
                        ? invoices.find(
                            (inv) =>
                              (s.invoiceCode && inv.invoiceCode === s.invoiceCode) ||
                              inv.items.some((it) =>
                                it.serials.some(
                                  (ser) => ser.toUpperCase() === s.serial.toUpperCase()
                                )
                              )
                          )
                        : undefined;
                    const soldDateStr = s.soldAt
                      ? formatDateVN(s.soldAt.split('T')[0])
                      : matchedInv
                      ? formatDateVN(matchedInv.createdAt.split('T')[0])
                      : '';
                    return (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-amber-700 dark:text-[#FACC15]">{s.serial}</div>
                          <div className="text-zinc-600 dark:text-zinc-400 tabular-nums mt-0.5">
                            {s.status === 'sold'
                              ? `Đã bán (${s.invoiceCode || matchedInv?.invoiceCode || '—'})${
                                  soldDateStr ? ` · ${soldDateStr}` : ''
                                }${s.customerName ? ` · ${s.customerName}` : ''}${
                                  s.customerPhone ? ` (${s.customerPhone})` : ''
                                }`
                              : 'Còn trong kho'}
                          </div>
                        </div>
                        {s.status === 'sold' && matchedInv && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProduct(null);
                              setPreviewInvoice(matchedInv);
                            }}
                            className="min-h-[34px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-[#FACC15] shrink-0"
                          >
                            Xem đơn
                          </button>
                        )}
                        {s.status === 'in_stock' && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingProduct({
                                ...editingProduct,
                                serials: editingProduct.serials.filter((_, i) => i !== idx),
                              })
                            }
                            className="text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 p-1 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-[#09090B] flex items-center justify-between gap-2 shrink-0">
              {confirmDeleteId === editingProduct.id ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteProduct(editingProduct.id);
                      setEditingProduct(null);
                    }}
                    className="min-h-[44px] rounded-xl bg-red-600 px-3.5 text-xs font-bold text-white"
                  >
                    Xác nhận xóa
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] px-3 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(editingProduct.id)}
                  className="min-h-[44px] rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/60 inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Xóa SP</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSaveEditedProduct}
                className="min-h-[44px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-5 text-sm font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Lưu Thay Đổi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {previewInvoice && (
        <InvoiceDraftModal
          invoice={previewInvoice}
          ownerName={settings.ownerName}
          settings={settings}
          installerTechnicians={installerTechnicians}
          hideCostPrice={hideCostPrice}
          onUpdateSettings={onUpdateSettings}
          isAlreadySaved
          onSaveProfit={
            onSaveInvoiceMeta
              ? async (profit, note) => {
                  const updated: SaleInvoice = {
                    ...previewInvoice,
                    manualProfitCheck: profit,
                    profitCheckNote: note || previewInvoice.profitCheckNote,
                    profitVerified: true,
                    profitVerifiedAt: new Date().toISOString(),
                  };
                  setPreviewInvoice(updated);
                  await onSaveInvoiceMeta(
                    updated,
                    `Điền lãi hóa đơn: ${formatVND(profit)}${note ? ` (${note})` : ''}`
                  );
                }
              : undefined
          }
          onEditInvoice={
            previewInvoice.status !== 'cancelled'
              ? () => {
                  const target = previewInvoice;
                  setPreviewInvoice(null);
                  setEditingInvoice(target);
                }
              : undefined
          }
          onClose={() => setPreviewInvoice(null)}
        />
      )}

      {editingInvoice && (
        <EditInvoiceModal
          invoice={editingInvoice}
          products={products}
          accessoryPresets={accessoryPresets}
          hideCostPrice={hideCostPrice}
          onSaveUpdatedInvoice={async (updated, editNote) => {
            if (onUpdateInvoiceAndReconcile) {
              await onUpdateInvoiceAndReconcile(editingInvoice, updated, editNote);
            } else if (onSaveInvoiceMeta) {
              await onSaveInvoiceMeta(updated, editNote);
            }
            setEditingInvoice(null);
          }}
          onCancelInvoice={async (inv, reason) => {
            if (onCancelInvoice) {
              await onCancelInvoice(inv, reason);
            }
            setEditingInvoice(null);
          }}
          onSaveAndPreviewPdf={(updated) => setPreviewInvoice(updated)}
          onClose={() => setEditingInvoice(null)}
        />
      )}

      {searchScannerOpen && (
        <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#141418] border border-zinc-800 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 text-white">
              <span className="text-sm font-semibold">Quét mã vạch Serial / QR tìm kho</span>
              <button
                type="button"
                onClick={stopSearchScanner}
                className="p-2 rounded-lg text-zinc-300 hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="relative aspect-[4/3] bg-black">
              <video ref={searchVideoRef} playsInline muted className="w-full h-full object-cover" />
              <div className="absolute inset-8 border-2 border-[#FACC15]/80 rounded-xl pointer-events-none" />
            </div>
            <div className="p-4 text-xs text-zinc-300 text-center">{searchScannerHint}</div>
          </div>
        </div>
      )}

      {billViewer && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex flex-col p-4"
          onClick={() => setBillViewer(null)}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-800 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-[#FACC15] truncate">
                Bill nhập hàng {billViewer.billCode ? `· ${billViewer.billCode}` : ''}
              </div>
              <div className="text-xs text-zinc-300 truncate tabular-nums">
                {billViewer.title}
                {billViewer.importDate ? ` · Nhập ngày ${formatDateVN(billViewer.importDate)}` : ''}
                {billViewer.supplier ? ` · NCC: ${billViewer.supplier}` : ''}
                {!hideCostPrice &&
                typeof billViewer.importPrice === 'number' &&
                billViewer.importPrice > 0
                  ? ` · Giá nhập: ${formatVND(billViewer.importPrice)}`
                  : ''}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {billViewer.product && (
                <button
                  type="button"
                  onClick={() => {
                    const target = billViewer.product!;
                    setBillViewer(null);
                    openEditModal(target);
                  }}
                  className="min-h-[40px] rounded-xl border border-zinc-700 bg-[#1C1C22] hover:border-[#FACC15] px-3 text-xs font-bold text-white"
                >
                  Chi tiết SP
                </button>
              )}
              <a
                href={billViewer.photos[billViewer.activeIndex]}
                download={`BillNhap_${billViewer.billCode || billViewer.importDate || 'anh'}_${billViewer.activeIndex + 1}.jpg`}
                className="min-h-[40px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải ảnh</span>
              </a>
              <button
                type="button"
                onClick={() => setBillViewer(null)}
                className="min-h-[40px] rounded-xl bg-zinc-800 hover:bg-zinc-700 px-3 text-xs font-bold text-white inline-flex items-center gap-1"
              >
                <X className="w-4 h-4" />
                <span>Đóng</span>
              </button>
            </div>
          </div>

          <div
            className="flex-1 min-h-0 flex items-center justify-center py-3 overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={billViewer.photos[billViewer.activeIndex]}
              alt={`Ảnh bill nhập trang ${billViewer.activeIndex + 1}`}
              className="max-w-full max-h-full object-contain rounded-xl border border-zinc-800"
            />
          </div>

          {billViewer.photos.length > 1 && (
            <div
              className="pt-2 flex items-center justify-center gap-2 overflow-x-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {billViewer.photos.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setBillViewer({ ...billViewer, activeIndex: idx })}
                  className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-bold border transition ${
                    billViewer.activeIndex === idx
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                      : 'bg-[#1C1C22] text-zinc-300 border-zinc-700 hover:border-zinc-500'
                  }`}
                >
                  Trang {idx + 1}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {showCategoryModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowCategoryModal(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200 dark:border-zinc-800">
              <div>
                <h3 className="text-base font-extrabold text-amber-700 dark:text-[#FACC15]">
                  Quản lý danh mục hàng hóa
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                  Thêm mới, sửa tên (rename) hoặc xóa danh mục không ảnh hưởng các mục khác
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCategoryModal(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 flex items-center justify-center"
                aria-label="Đóng quản lý danh mục"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <CategoryManagerPanel
              categories={categories}
              products={products}
              onAddCategory={resolvedAddCategory}
              onRenameCategory={resolvedRenameCategory}
              onDeleteCategory={resolvedDeleteCategory}
              onCategoryRenamed={(oldName, newName) => {
                if (selectedCat === oldName) setSelectedCat(newName);
              }}
              onCategoryDeleted={(deletedName, movedTo) => {
                if (selectedCat === deletedName) setSelectedCat(movedTo || 'Tất cả');
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
