import React, { useCallback, useEffect, useState } from 'react';
import {
  Boxes,
  Cloud,
  Edit3,
  FileSpreadsheet,
  Globe,
  KeyRound,
  LayoutGrid,
  Lock,
  Megaphone,
  Moon,
  PackagePlus,
  Receipt,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { BiometricLockScreen } from './components/BiometricLockScreen';
import { DealerQuotesView } from './components/DealerQuotesView';
import { FunctionFinderModal } from './components/FunctionFinderModal';
import { ImportStockView } from './components/ImportStockView';
import { InventoryManagerView } from './components/InventoryManagerView';
import { LicenseActivationScreen } from './components/LicenseActivationScreen';
import { LicenseManagerModal } from './components/LicenseManagerModal';
import { MenuHubView } from './components/MenuHubView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PublicCatalogView } from './components/PublicCatalogView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SalesPOSView } from './components/SalesPOSView';
import { SocialMarketingView } from './components/SocialMarketingView';
import { getOrCreateDeviceId, getRemainingDaysCeil } from './utils/deviceId';
import { resolvePinnedMenuEntries } from './utils/menuCatalog';
import {
  appendStockAuditLog,
  initializeDatabase,
  removeProduct,
  removeQuoteFile,
  saveAccessoryPresets,
  saveBrandWarranties,
  saveCategories,
  saveCustomerQuotes,
  saveInstallerTechnicians,
  saveInvoice,
  saveProduct,
  saveQuoteFile,
  saveSecuritySettings,
  saveSupermarketPartners,
  saveSuppliers,
} from './db/storage';
import {
  AccessoryPreset,
  ActiveTab,
  APP_VERSION,
  BrandWarrantyPolicy,
  DealerQuoteFile,
  InstallerTechnician,
  InventorySubTab,
  LicenseActivationState,
  LicenseFeatureScope,
  ProductItem,
  SaleInvoice,
  SecuritySettings,
  StockAuditEntry,
  STORE_LOGO_PATH,
  SupermarketPartnerStaff,
} from './types/inventory';

export default function App() {
  const isPublicCatalogMode =
    typeof window !== 'undefined' &&
    (new URLSearchParams(window.location.search).get('catalog') === '1' ||
      window.location.pathname === '/catalog');

  const [loading, setLoading] = useState(!isPublicCatalogMode);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('menu');
  const [inventorySubTab, setInventorySubTab] = useState<InventorySubTab>('hang_hoa');
  const [showFunctionFinder, setShowFunctionFinder] = useState(false);
  const [showLicenseModal, setShowLicenseModal] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [licenseLockReason, setLicenseLockReason] = useState('');
  const [licenseExpiredLock, setLicenseExpiredLock] = useState(false);
  const [prefillCustomer, setPrefillCustomer] = useState<{
    name: string;
    phone: string;
    address: string;
    nonce: number;
  } | null>(null);

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [invoices, setInvoices] = useState<SaleInvoice[]>([]);
  const [customerQuotes, setCustomerQuotes] = useState<SaleInvoice[]>([]);
  const [quotes, setQuotes] = useState<DealerQuoteFile[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [suppliers, setSuppliers] = useState<string[]>([]);
  const [brandWarranties, setBrandWarranties] = useState<BrandWarrantyPolicy[]>([]);
  const [installerTechnicians, setInstallerTechnicians] = useState<InstallerTechnician[]>([]);
  const [supermarketPartners, setSupermarketPartners] = useState<SupermarketPartnerStaff[]>([]);
  const [accessoryPresets, setAccessoryPresets] = useState<AccessoryPreset[]>([]);
  const [auditLogs, setAuditLogs] = useState<StockAuditEntry[]>([]);
  const [settings, setSettings] = useState<SecuritySettings | null>(null);

  const loadDatabase = useCallback(async () => {
    const data = await initializeDatabase();
    setProducts(data.products);
    setInvoices(data.invoices);
    setCustomerQuotes(data.customerQuotes);
    setQuotes(data.quotes);
    setCategories(data.categories);
    setSuppliers(data.suppliers);
    setBrandWarranties(data.brandWarranties);
    setInstallerTechnicians(data.installerTechnicians);
    setSupermarketPartners(data.supermarketPartners);
    setAccessoryPresets(data.accessoryPresets);
    setAuditLogs(data.auditLogs);
    setSettings(data.settings);
    if (!data.settings.lockEnabled) {
      setIsUnlocked(true);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!isPublicCatalogMode) {
      loadDatabase();
    }
  }, [loadDatabase, isPublicCatalogMode]);

  // Auto-lock on idle when configured
  useEffect(() => {
    if (isPublicCatalogMode || !settings?.lockEnabled || !isUnlocked) return;
    const mins = settings.autoLockMinutes || 0;
    if (mins <= 0) return;
    let timer: number | undefined;
    const resetTimer = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setIsUnlocked(false);
      }, mins * 60 * 1000);
    };
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      if (timer) window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [isPublicCatalogMode, settings?.lockEnabled, settings?.autoLockMinutes, isUnlocked]);

  useEffect(() => {
    if (isPublicCatalogMode || !settings) return;
    document.title = `${settings.storeName || 'Điện máy siêu rẽ'} — Quản lý kho & bán hàng`;
  }, [isPublicCatalogMode, settings]);

  useEffect(() => {
    if (isPublicCatalogMode || !settings) return;
    const mode = settings.themeMode === 'light' ? 'light' : 'dark';
    const isDark = mode === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#09090B' : '#FFFFFF');
    }
    try {
      localStorage.setItem('dmpro_theme_mode', mode);
    } catch {
      // ignore storage errors
    }
  }, [isPublicCatalogMode, settings?.themeMode]);

  // Verify stored license with server on load, focus, and every 60s when activated
  useEffect(() => {
    if (isPublicCatalogMode || !settings?.license?.activated) return;
    const currentLicense = settings.license;
    const deviceId = currentLicense.deviceId || getOrCreateDeviceId();

    const triggerExpiredOrInvalidLock = (reasonMsg: string, expiredFlag = true) => {
      setLicenseExpiredLock(expiredFlag);
      setLicenseLockReason(reasonMsg);
      setAdminToken(null);
      setShowLicenseModal(false);
      const nextSettings: SecuritySettings = { ...settings, license: undefined };
      setSettings(nextSettings);
      saveSecuritySettings(nextSettings);
    };

    const runVerification = () => {
      if (
        currentLicense.expiresAt &&
        new Date(currentLicense.expiresAt).getTime() < Date.now()
      ) {
        const msg =
          currentLicense.planId === 'trial_7d'
            ? 'Key dùng thử 7 ngày đã hết hạn sử dụng. Vui lòng liên hệ mua Key Full để tiếp tục vào hệ thống!'
            : 'Key bản quyền App đã hết hạn sử dụng. Vui lòng liên hệ gia hạn hoặc nhập Key Full mới!';
        triggerExpiredOrInvalidLock(msg, true);
        return;
      }

      fetch('/api/license/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        },
        body: JSON.stringify({
          keyId: currentLicense.keyId,
          signature: currentLicense.signature,
          deviceId,
        }),
      })
        .then((r) => r.json())
        .then(
          (data: {
            valid?: boolean;
            expired?: boolean;
            errorCode?: string;
            reason?: string;
            license?: LicenseActivationState;
          }) => {
            if (cancelled) return;
            if (data.valid === false) {
              triggerExpiredOrInvalidLock(
                data.reason ||
                  'Key bản quyền không còn hợp lệ hoặc đã bị khóa. Vui lòng liên hệ hỗ trợ hoặc nhập lại Key.',
                Boolean(data.expired || data.errorCode === 'TRIAL_EXPIRED' || data.errorCode === 'LICENSE_EXPIRED')
              );
            } else if (data.valid && data.license) {
              const nextSettings: SecuritySettings = { ...settings, license: data.license };
              setSettings(nextSettings);
              saveSecuritySettings(nextSettings);
            }
          }
        )
        .catch(() => {
          // Offline fallback: local timestamp check above already enforces expiration offline
        });
    };

    let cancelled = false;
    runVerification();

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        runVerification();
      }
    };
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    const intervalId = window.setInterval(runVerification, 60 * 1000);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.clearInterval(intervalId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPublicCatalogMode, settings?.license?.keyId, settings?.license?.activated, settings?.license?.expiresAt]);

  if (isPublicCatalogMode) {
    return <PublicCatalogView />;
  }

  const actorName = settings?.activeStaffName || settings?.ownerName || 'Chủ cửa hàng';
  const hideCostPrice = Boolean(
    settings?.hideCostPriceForStaff &&
      settings?.activeStaffRole &&
      settings.activeStaffRole !== 'owner' &&
      settings.activeStaffRole !== 'manager'
  );

  const recordAudit = async (action: StockAuditEntry['action'], summary: string) => {
    const nextLogs = await appendStockAuditLog({
      actorName,
      action,
      summary,
    });
    setAuditLogs(nextLogs);
  };

  const handleAddProduct = async (
    product: ProductItem,
    newSupplier?: string,
    newCategory?: string
  ) => {
    await saveProduct(product);
    setProducts((prev) => [product, ...prev]);

    if (newSupplier && !suppliers.includes(newSupplier)) {
      const nextSuppliers = [newSupplier, ...suppliers];
      setSuppliers(nextSuppliers);
      await saveSuppliers(nextSuppliers);
    }
    if (
      newCategory &&
      !categories.some((c) => c.trim().toLowerCase() === newCategory.trim().toLowerCase())
    ) {
      const nextCats = [...categories, newCategory.trim()];
      setCategories(nextCats);
      await saveCategories(nextCats);
    }

    await recordAudit(
      'import',
      `${
        product.assetType === 'hang_doi_tac'
          ? `[Hàng đối tác: ${product.partnerName || product.supplier}] Nhập`
          : product.assetType === 'tai_san'
          ? '[Tài sản] Nhập'
          : 'Nhập kho'
      } ${product.quantity}× ${product.category} ${product.model}${
        product.serials.length ? ` (Serial: ${product.serials.map((s) => s.serial).join(', ')})` : ''
      }`
    );
  };

  const handleSaveEditedProduct = async (updated: ProductItem) => {
    await saveProduct(updated);
    setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    await recordAudit(
      'edit_product',
      `Cập nhật ${updated.category} ${updated.model} (Tồn: ${updated.quantity})`
    );
  };

  const handleDeleteProduct = async (id: string) => {
    const target = products.find((p) => p.id === id);
    await removeProduct(id);
    setProducts((prev) => prev.filter((p) => p.id !== id));
    if (target) {
      await recordAudit('delete_product', `Xóa sản phẩm ${target.category} ${target.model}`);
    }
  };

  const handleCompleteSale = async (invoice: SaleInvoice) => {
    const enrichedItems = invoice.items.map((item) => {
      if (item.isAccessory) return item;
      const matchedProduct =
        (item.productId ? products.find((p) => p.id === item.productId) : undefined) ||
        (item.serials.length > 0
          ? products.find((p) =>
              item.serials.some((ser) =>
                p.serials.some((ps) => ps.serial.toUpperCase() === ser.toUpperCase())
              )
            )
          : undefined);
      if (!matchedProduct) return item;
      return {
        ...item,
        productId: item.productId || matchedProduct.id,
        condition: item.condition || matchedProduct.condition,
        importDate: item.importDate || matchedProduct.importDate,
        supplier: item.supplier || matchedProduct.supplier,
        importPrice: item.importPrice ?? matchedProduct.importPrice,
        importBillCode: item.importBillCode || matchedProduct.importBillCode,
        importBillPhotos:
          item.importBillPhotos && item.importBillPhotos.length > 0
            ? item.importBillPhotos
            : matchedProduct.importBillPhotos,
      };
    });

    const enrichedInvoice: SaleInvoice = {
      ...invoice,
      items: enrichedItems,
    };

    await saveInvoice(enrichedInvoice);
    setInvoices((prev) => [enrichedInvoice, ...prev]);

    const updatedProducts = [...products];
    for (const item of enrichedInvoice.items) {
      if (!item.productId) continue;
      const idx = updatedProducts.findIndex((p) => p.id === item.productId);
      if (idx === -1) continue;

      const prod = updatedProducts[idx];
      const soldSerialSet = new Set(item.serials);
      const nextSerials = prod.serials.map((s) =>
        soldSerialSet.has(s.serial)
          ? {
              ...s,
              status: 'sold' as const,
              soldAt: enrichedInvoice.createdAt,
              invoiceCode: enrichedInvoice.invoiceCode,
              customerName: enrichedInvoice.customerName,
              customerPhone: enrichedInvoice.customerPhone,
            }
          : s
      );

      for (const s of item.serials) {
        if (!nextSerials.some((existing) => existing.serial === s)) {
          nextSerials.push({
            serial: s,
            status: 'sold',
            soldAt: enrichedInvoice.createdAt,
            invoiceCode: enrichedInvoice.invoiceCode,
            customerName: enrichedInvoice.customerName,
            customerPhone: enrichedInvoice.customerPhone,
          });
        }
      }

      const nextProd: ProductItem = {
        ...prod,
        quantity: Math.max(0, prod.quantity - item.quantity),
        serials: nextSerials,
        updatedAt: new Date().toISOString(),
      };
      updatedProducts[idx] = nextProd;
      await saveProduct(nextProd);
    }
    setProducts(updatedProducts);

    await recordAudit(
      'sale',
      `Xuất bán đơn ${enrichedInvoice.invoiceCode} cho ${enrichedInvoice.customerName} (${enrichedInvoice.totalAmount.toLocaleString('vi-VN')} ₫)`
    );
  };

  const handleSaveInvoiceMeta = async (updated: SaleInvoice, editNote?: string) => {
    await saveInvoice(updated);
    setInvoices((prev) => prev.map((inv) => (inv.id === updated.id ? updated : inv)));
    if (editNote) {
      await recordAudit('edit_invoice', `Cập nhật đơn ${updated.invoiceCode}: ${editNote}`);
    }
  };

  const handleUpdateInvoiceAndReconcile = async (
    oldInvoice: SaleInvoice,
    updatedInvoice: SaleInvoice,
    editNote?: string
  ) => {
    const workingProducts = products.map((p) => ({
      ...p,
      serials: p.serials.map((s) => ({ ...s })),
    }));
    const touchedIds = new Set<string>();

    // 1. Restore stock & serials from old invoice if it wasn't cancelled
    if (oldInvoice.status !== 'cancelled') {
      for (const oldItem of oldInvoice.items) {
        if (oldItem.isAccessory || !oldItem.productId) continue;
        const pIdx = workingProducts.findIndex((p) => p.id === oldItem.productId);
        if (pIdx === -1) continue;
        const prod = workingProducts[pIdx];
        const restoreSet = new Set(oldItem.serials.map((s) => s.toUpperCase()));
        prod.serials = prod.serials.map((s) =>
          restoreSet.has(s.serial.toUpperCase())
            ? { serial: s.serial, status: 'in_stock' }
            : s
        );
        prod.quantity = prod.quantity + oldItem.quantity;
        prod.updatedAt = new Date().toISOString();
        touchedIds.add(prod.id);
      }
    }

    // 2. Deduct stock & mark serials sold for updated invoice if not cancelled
    if (updatedInvoice.status !== 'cancelled') {
      for (const newItem of updatedInvoice.items) {
        if (newItem.isAccessory || !newItem.productId) continue;
        const pIdx = workingProducts.findIndex((p) => p.id === newItem.productId);
        if (pIdx === -1) continue;
        const prod = workingProducts[pIdx];
        const sellSet = new Set(newItem.serials.map((s) => s.toUpperCase()));
        prod.serials = prod.serials.map((s) =>
          sellSet.has(s.serial.toUpperCase())
            ? {
                ...s,
                status: 'sold',
                soldAt: updatedInvoice.createdAt,
                invoiceCode: updatedInvoice.invoiceCode,
                customerName: updatedInvoice.customerName,
                customerPhone: updatedInvoice.customerPhone,
              }
            : s
        );
        for (const ser of newItem.serials) {
          if (!prod.serials.some((ps) => ps.serial.toUpperCase() === ser.toUpperCase())) {
            prod.serials.push({
              serial: ser,
              status: 'sold',
              soldAt: updatedInvoice.createdAt,
              invoiceCode: updatedInvoice.invoiceCode,
              customerName: updatedInvoice.customerName,
              customerPhone: updatedInvoice.customerPhone,
            });
          }
        }
        prod.quantity = Math.max(0, prod.quantity - newItem.quantity);
        prod.updatedAt = new Date().toISOString();
        touchedIds.add(prod.id);
      }
    }

    for (const pid of touchedIds) {
      const prod = workingProducts.find((p) => p.id === pid);
      if (prod) await saveProduct(prod);
    }
    setProducts(workingProducts);

    const historyEntry = {
      editedAt: new Date().toISOString(),
      note: editNote || 'Cập nhật nội dung hóa đơn',
      actorName,
    };
    const finalInvoice: SaleInvoice = {
      ...updatedInvoice,
      editHistory: [historyEntry, ...(updatedInvoice.editHistory || [])],
    };
    await saveInvoice(finalInvoice);
    setInvoices((prev) => prev.map((inv) => (inv.id === finalInvoice.id ? finalInvoice : inv)));
    await recordAudit(
      'edit_invoice',
      `Sửa đơn ${finalInvoice.invoiceCode} (${finalInvoice.customerName}): ${historyEntry.note}`
    );
  };

  const handleCancelInvoice = async (invoice: SaleInvoice, reason: string) => {
    const workingProducts = products.map((p) => ({
      ...p,
      serials: p.serials.map((s) => ({ ...s })),
    }));
    const touchedIds = new Set<string>();

    if (invoice.status !== 'cancelled') {
      for (const item of invoice.items) {
        if (item.isAccessory || !item.productId) continue;
        const pIdx = workingProducts.findIndex((p) => p.id === item.productId);
        if (pIdx === -1) continue;
        const prod = workingProducts[pIdx];
        const restoreSet = new Set(item.serials.map((s) => s.toUpperCase()));
        prod.serials = prod.serials.map((s) =>
          restoreSet.has(s.serial.toUpperCase())
            ? { serial: s.serial, status: 'in_stock' }
            : s
        );
        prod.quantity = prod.quantity + item.quantity;
        prod.updatedAt = new Date().toISOString();
        touchedIds.add(prod.id);
      }
    }

    for (const pid of touchedIds) {
      const prod = workingProducts.find((p) => p.id === pid);
      if (prod) await saveProduct(prod);
    }
    setProducts(workingProducts);

    const cancelledInvoice: SaleInvoice = {
      ...invoice,
      status: 'cancelled',
      cancelReason: reason,
      cancelledAt: new Date().toISOString(),
      editHistory: [
        {
          editedAt: new Date().toISOString(),
          note: `Hủy đơn: ${reason}`,
          actorName,
        },
        ...(invoice.editHistory || []),
      ],
    };
    await saveInvoice(cancelledInvoice);
    setInvoices((prev) =>
      prev.map((inv) => (inv.id === cancelledInvoice.id ? cancelledInvoice : inv))
    );
    await recordAudit(
      'cancel_invoice',
      `Hủy đơn ${cancelledInvoice.invoiceCode} (${cancelledInvoice.customerName}) — Lý do: ${reason}`
    );
  };

  const handleSaveCustomerQuote = async (quote: SaleInvoice) => {
    const next = [quote, ...customerQuotes.filter((q) => q.id !== quote.id)];
    setCustomerQuotes(next);
    await saveCustomerQuotes(next);
  };

  const handleDeleteCustomerQuote = async (id: string) => {
    const next = customerQuotes.filter((q) => q.id !== id);
    setCustomerQuotes(next);
    await saveCustomerQuotes(next);
  };

  const handleSaveQuote = async (quote: DealerQuoteFile) => {
    await saveQuoteFile(quote);
    setQuotes((prev) => {
      const exists = prev.some((q) => q.id === quote.id);
      if (exists) {
        return prev.map((q) => (q.id === quote.id ? quote : q));
      }
      return [quote, ...prev];
    });
  };

  const handleDeleteQuote = async (id: string) => {
    await removeQuoteFile(id);
    setQuotes((prev) => prev.filter((q) => q.id !== id));
  };

  const handleSaveCategories = async (cats: string[]) => {
    setCategories(cats);
    await saveCategories(cats);
  };

  const handleAddCategory = async (
    rawName: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const clean = rawName.trim();
    if (!clean) {
      return { ok: false, error: 'Vui lòng nhập tên danh mục mới.' };
    }
    const existing = categories.find(
      (c) => c.trim().toLowerCase() === clean.toLowerCase()
    );
    if (existing) {
      return { ok: false, error: `Danh mục "${existing}" đã tồn tại.` };
    }
    const nextCats = [...categories, clean];
    setCategories(nextCats);
    await saveCategories(nextCats);
    await recordAudit('edit_product', `Thêm danh mục hàng mới: "${clean}"`);
    return { ok: true };
  };

  const handleRenameCategory = async (
    oldName: string,
    rawNewName: string
  ): Promise<{ ok: boolean; error?: string; updatedCount?: number }> => {
    const cleanNew = rawNewName.trim();
    if (!cleanNew) {
      return { ok: false, error: 'Tên danh mục mới không được để trống.' };
    }
    if (cleanNew === oldName) {
      return { ok: true, updatedCount: 0 };
    }
    const duplicate = categories.find(
      (c) => c !== oldName && c.trim().toLowerCase() === cleanNew.toLowerCase()
    );
    if (duplicate) {
      return { ok: false, error: `Đã có danh mục khác mang tên "${duplicate}".` };
    }

    const nextCats = categories.some((c) => c === oldName)
      ? categories.map((c) => (c === oldName ? cleanNew : c))
      : [...categories, cleanNew];
    setCategories(nextCats);
    await saveCategories(nextCats);

    const now = new Date().toISOString();
    const affectedProducts: ProductItem[] = [];
    const nextProducts = products.map((p) => {
      if (p.category === oldName) {
        const updated = { ...p, category: cleanNew, updatedAt: now };
        affectedProducts.push(updated);
        return updated;
      }
      return p;
    });
    for (const updatedProd of affectedProducts) {
      await saveProduct(updatedProd);
    }
    if (affectedProducts.length > 0) {
      setProducts(nextProducts);
    }

    if (accessoryPresets.some((ap) => ap.category === oldName)) {
      const nextPresets = accessoryPresets.map((ap) =>
        ap.category === oldName ? { ...ap, category: cleanNew } : ap
      );
      setAccessoryPresets(nextPresets);
      await saveAccessoryPresets(nextPresets);
    }

    await recordAudit(
      'edit_product',
      `Đổi tên danh mục "${oldName}" → "${cleanNew}" (${affectedProducts.length} sản phẩm được cập nhật)`
    );
    return { ok: true, updatedCount: affectedProducts.length };
  };

  const handleDeleteCategory = async (
    catName: string,
    moveToCategory?: string
  ): Promise<{ ok: boolean; error?: string; movedCount?: number }> => {
    if (categories.length <= 1) {
      return { ok: false, error: 'Phải giữ lại ít nhất 1 danh mục hàng hóa.' };
    }
    const affectedCount = products.filter((p) => p.category === catName).length;
    if (affectedCount > 0) {
      if (
        !moveToCategory ||
        moveToCategory === catName ||
        !categories.includes(moveToCategory)
      ) {
        return {
          ok: false,
          error: `Danh mục "${catName}" đang có ${affectedCount} sản phẩm. Hãy chọn danh mục đích để chuyển sản phẩm sang trước khi xóa.`,
        };
      }
      const now = new Date().toISOString();
      const movedProducts: ProductItem[] = [];
      const nextProducts = products.map((p) => {
        if (p.category === catName) {
          const updated = { ...p, category: moveToCategory, updatedAt: now };
          movedProducts.push(updated);
          return updated;
        }
        return p;
      });
      for (const moved of movedProducts) {
        await saveProduct(moved);
      }
      setProducts(nextProducts);

      if (accessoryPresets.some((ap) => ap.category === catName)) {
        const nextPresets = accessoryPresets.map((ap) =>
          ap.category === catName ? { ...ap, category: moveToCategory } : ap
        );
        setAccessoryPresets(nextPresets);
        await saveAccessoryPresets(nextPresets);
      }
    }

    const nextCats = categories.filter((c) => c !== catName);
    setCategories(nextCats);
    await saveCategories(nextCats);
    await recordAudit(
      'edit_product',
      affectedCount > 0
        ? `Xóa danh mục "${catName}" (đã chuyển ${affectedCount} sản phẩm sang "${moveToCategory}")`
        : `Xóa danh mục "${catName}"`
    );
    return { ok: true, movedCount: affectedCount };
  };

  const handleSaveBrandWarranties = async (list: BrandWarrantyPolicy[]) => {
    setBrandWarranties(list);
    await saveBrandWarranties(list);
  };

  const handleSaveInstallerTechnicians = async (list: InstallerTechnician[]) => {
    setInstallerTechnicians(list);
    await saveInstallerTechnicians(list);
  };

  const handleSaveSupermarketPartners = async (list: SupermarketPartnerStaff[]) => {
    setSupermarketPartners(list);
    await saveSupermarketPartners(list);
  };

  const handleSaveAccessoryPresets = async (list: AccessoryPreset[]) => {
    setAccessoryPresets(list);
    await saveAccessoryPresets(list);
  };

  const handleUpdateSettings = async (updated: SecuritySettings) => {
    setSettings(updated);
    try {
      localStorage.setItem('dmpro_theme_mode', updated.themeMode === 'light' ? 'light' : 'dark');
    } catch {
      // ignore
    }
    await saveSecuritySettings(updated);
  };

  const handleToggleTheme = async () => {
    if (!settings) return;
    const nextTheme = settings.themeMode === 'light' ? 'dark' : 'light';
    await handleUpdateSettings({
      ...settings,
      themeMode: nextTheme,
    });
  };

  const getRequiredScopeForRoute = (
    tab: ActiveTab,
    subTab?: InventorySubTab
  ): LicenseFeatureScope | undefined => {
    if (tab === 'import') return 'import';
    if (tab === 'sale') return 'sale';
    if (tab === 'social') return 'social';
    if (tab === 'quotes') return 'quotes';
    if (tab === 'inventory') {
      if (subTab === 'doanh_thu' || subTab === 'khach_hang') return 'revenue';
      if (subTab === 'google_site' || subTab === 'dong_bo_google') return 'google';
      if (subTab === 'lich_su') return 'sale';
      if (
        subTab === 'cai_dat' ||
        subTab === 'huong_dan' ||
        subTab === 'backup_chuyen_may' ||
        subTab === 'quan_tri_key'
      ) {
        return undefined;
      }
      return 'inventory';
    }
    return undefined;
  };

  const isScopeAllowed = (scope?: LicenseFeatureScope): boolean => {
    const lic = settings?.license;
    if (!lic?.activated) return false;
    if (lic.role === 'admin' || lic.allowedFeatures.includes('all') || !scope) return true;
    return lic.allowedFeatures.includes(scope);
  };

  const handleNavigateGlobal = (tab: ActiveTab, subTab?: InventorySubTab) => {
    const scope = getRequiredScopeForRoute(tab, subTab);
    if (!isScopeAllowed(scope)) {
      setShowLicenseModal(true);
      return;
    }
    if (tab === 'inventory') {
      setInventorySubTab(subTab || 'hang_hoa');
    }
    setActiveTab(tab);
  };

  const openStoreSettings = () => {
    setInventorySubTab('cai_dat');
    setActiveTab('inventory');
  };

  const openBrandWarranties = () => {
    setInventorySubTab('bao_hanh_hang');
    setActiveTab('inventory');
  };

  const openInstallerTechnicians = () => {
    setInventorySubTab('cong_tac_vien');
    setActiveTab('inventory');
  };

  const openGoogleSync = () => {
    handleNavigateGlobal('inventory', 'dong_bo_google');
  };

  const openGoogleSite = () => {
    handleNavigateGlobal('inventory', 'google_site');
  };

  if (loading || !settings) {
    return (
      <div className="min-h-screen bg-zinc-100 dark:bg-[#09090B] flex items-center justify-center p-6">
        <div className="text-sm font-semibold text-amber-700 dark:text-[#FACC15]">Đang khởi tạo dữ liệu kho hàng...</div>
      </div>
    );
  }

  if (!settings.license?.activated) {
    return (
      <LicenseActivationScreen
        settings={settings}
        lockReason={licenseLockReason}
        isExpiredLock={licenseExpiredLock}
        onToggleTheme={handleToggleTheme}
        onActivated={async (license, token) => {
          if (token) setAdminToken(token);
          setLicenseExpiredLock(false);
          setLicenseLockReason('');
          await handleUpdateSettings({
            ...settings,
            license,
          });
        }}
      />
    );
  }

  if (settings.lockEnabled && !isUnlocked) {
    return (
      <BiometricLockScreen
        settings={settings}
        onUnlock={() => setIsUnlocked(true)}
        onUpdateSettings={handleUpdateSettings}
      />
    );
  }

  const navItems: Array<{
    id: ActiveTab;
    desktopLabel: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'menu', desktopLabel: 'Menu chính', mobileLabel: 'Menu', icon: LayoutGrid },
    { id: 'import', desktopLabel: 'Nhập hàng', mobileLabel: 'Nhập kho', icon: PackagePlus },
    { id: 'sale', desktopLabel: 'Bán hàng', mobileLabel: 'Bán hàng', icon: Receipt },
    { id: 'inventory', desktopLabel: 'Kho & Cửa hàng', mobileLabel: 'Kho hàng', icon: Boxes },
    { id: 'social', desktopLabel: 'Đăng FB/Zalo', mobileLabel: 'FB / Zalo', icon: Megaphone },
    { id: 'quotes', desktopLabel: 'Bảng giá đại lý', mobileLabel: 'Bảng giá', icon: FileSpreadsheet },
  ];

  const pinnedNavEntries = resolvePinnedMenuEntries(settings.pinnedNavIds);

  const pageTitleMap: Record<ActiveTab, string> = {
    menu: 'Kho chức năng & Điều hành cửa hàng',
    import: 'Nhập hàng tồn kho (5 ảnh & AI)',
    sale: 'Bán hàng, Báo giá tạm & Xuất PDF',
    inventory: 'Quản lý kho hàng, tài sản & cửa hàng',
    social: 'AI Tạo bài bán hàng Zalo & Facebook',
    quotes: 'Bảng báo giá đại lý (File Excel & Ảnh)',
  };

  return (
    <div className="min-h-screen bg-zinc-100 dark:bg-[#09090B] text-zinc-900 dark:text-zinc-100 flex flex-col">
      {/* Top Bar Contract: Brand — Nav Links — Primary Actions */}
      <header className="no-print sticky top-0 z-30 h-14 bg-white/95 dark:bg-[#09090B]/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-1.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('menu')}
              className="inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
              title="Về màn hình Menu chính"
            >
              <img
                src={settings.storeLogo || STORE_LOGO_PATH}
                alt={`Logo ${settings.storeName || 'cửa hàng'}`}
                className="w-8 h-8 rounded-full object-cover border border-amber-500 dark:border-[#FACC15]"
              />
              <span className="text-base sm:text-lg font-extrabold tracking-tight text-amber-700 dark:text-[#FACC15] max-w-[155px] sm:max-w-[230px] truncate">
                {settings.storeName || 'Điện máy siêu rẽ'}
              </span>
            </button>
            <button
              type="button"
              onClick={openStoreSettings}
              title="Đổi logo đăng nhập & tên cửa hàng"
              aria-label="Đổi logo đăng nhập & tên cửa hàng"
              className="w-7 h-7 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#141418] hover:border-[#FACC15] text-zinc-600 dark:text-zinc-400 hover:text-amber-600 dark:hover:text-[#FACC15] inline-flex items-center justify-center shrink-0 transition"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              const allowed = isScopeAllowed(
                getRequiredScopeForRoute(item.id, item.id === 'inventory' ? 'hang_hoa' : undefined)
              );
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    handleNavigateGlobal(item.id, item.id === 'inventory' ? 'hang_hoa' : undefined)
                  }
                  className={`py-4 border-b-2 transition whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                    active
                      ? 'border-amber-500 dark:border-[#FACC15] text-amber-700 dark:text-[#FACC15]'
                      : allowed
                      ? 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                      : 'border-transparent text-zinc-400 dark:text-zinc-600'
                  }`}
                >
                  {!allowed && <Lock className="w-3 h-3" />}
                  <span>{item.desktopLabel}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowFunctionFinder(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/60 dark:border-[#FACC15]/60 bg-amber-400/15 dark:bg-[#FACC15]/10 hover:bg-amber-400/25 dark:hover:bg-[#FACC15]/20 px-2.5 py-2 text-xs font-bold text-amber-800 dark:text-[#FACC15] min-h-[40px] whitespace-nowrap shrink-0 transition"
              title="Tìm nhanh chức năng trong app"
              aria-label="Tìm chức năng"
            >
              <Search className="w-4 h-4" />
              <span className="hidden sm:inline">Tìm chức năng</span>
            </button>
            <PWAInstallButton />
            <button
              type="button"
              onClick={openGoogleSite}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold min-h-[40px] whitespace-nowrap shrink-0 transition ${
                activeTab === 'inventory' && inventorySubTab === 'google_site'
                  ? 'border-amber-500 dark:border-[#FACC15] bg-amber-400/20 dark:bg-[#FACC15]/15 text-amber-800 dark:text-[#FACC15]'
                  : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] hover:border-[#FACC15] text-zinc-700 dark:text-zinc-200'
              }`}
              title="Quản lý Google Site bán hàng"
              aria-label="Quản lý Google Site bán hàng"
            >
              <Globe className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
              <span className="hidden lg:inline">Google Site</span>
            </button>
            <button
              type="button"
              onClick={openGoogleSync}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold min-h-[40px] whitespace-nowrap shrink-0 transition ${
                activeTab === 'inventory' && inventorySubTab === 'dong_bo_google'
                  ? 'border-amber-500 dark:border-[#FACC15] bg-amber-400/20 dark:bg-[#FACC15]/15 text-amber-800 dark:text-[#FACC15]'
                  : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] hover:border-[#FACC15] text-zinc-700 dark:text-zinc-200'
              }`}
              title="Đồng bộ Google Drive & Google Photos"
              aria-label="Đồng bộ Google Drive & Google Photos"
            >
              <Cloud className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
              <span className="hidden lg:inline">Đồng bộ</span>
            </button>
            <button
              type="button"
              onClick={() => setShowLicenseModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/50 dark:border-[#FACC15]/40 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-2.5 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 min-h-[40px] whitespace-nowrap shrink-0"
              title="Mở nhanh Quản trị Key & Bán App (Admin)"
              aria-label="Quản trị Key bản quyền"
            >
              <KeyRound className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
              <span className="hidden lg:inline">
                {(() => {
                  const daysLeft = getRemainingDaysCeil(settings.license.expiresAt);
                  if (adminToken || settings.license.role === 'admin') return 'Quản trị Key';
                  if (settings.license.planId === 'trial_7d' && daysLeft !== null) {
                    return `Thử ${daysLeft}d · Key`;
                  }
                  return 'Key & Admin';
                })()}
              </span>
            </button>
            <button
              type="button"
              onClick={handleToggleTheme}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-2.5 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 min-h-[40px] whitespace-nowrap shrink-0 transition"
              title={
                settings.themeMode === 'light'
                  ? 'Đang dùng giao diện Sáng — Bấm để chuyển sang Tối'
                  : 'Đang dùng giao diện Tối — Bấm để chuyển sang Sáng'
              }
              aria-label="Chuyển giao diện sáng hoặc tối"
            >
              {settings.themeMode === 'light' ? (
                <Moon className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
              ) : (
                <Sun className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
              )}
              <span className="hidden xl:inline">
                {settings.themeMode === 'light' ? 'Tối' : 'Sáng'}
              </span>
            </button>
            <button
              type="button"
              onClick={openStoreSettings}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-2.5 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 min-h-[40px] whitespace-nowrap shrink-0"
              title="Thông tin cửa hàng & Bảo mật"
              aria-label="Thông tin cửa hàng & Bảo mật"
            >
              <Settings className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
              <span className="hidden lg:inline">Liên hệ</span>
            </button>
            {settings.lockEnabled && (
              <button
                type="button"
                onClick={() => setIsUnlocked(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-2.5 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 min-h-[40px] whitespace-nowrap shrink-0"
                title="Khóa ứng dụng"
              >
                <Lock className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
                <span className="hidden sm:inline">Khóa</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="no-print flex-1 px-4 sm:px-6 pt-4 pb-24 md:pb-10">
        <div className="max-w-7xl mx-auto">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-zinc-900 dark:text-white text-balance">
              {pageTitleMap[activeTab]}
            </h1>
            <button
              type="button"
              onClick={openStoreSettings}
              className="hidden sm:inline text-xs text-zinc-600 dark:text-zinc-400 hover:text-amber-600 dark:hover:text-[#FACC15] whitespace-nowrap"
            >
              {APP_VERSION} · {settings.ownerName ? `${settings.ownerName} · ` : ''}
              {settings.storePhone}
            </button>
          </div>

          {activeTab === 'menu' && (
            <MenuHubView
              products={products}
              invoices={invoices}
              quotes={quotes}
              settings={settings}
              onNavigate={handleNavigateGlobal}
              onUpdateSettings={handleUpdateSettings}
              onOpenLicenseManager={() => setShowLicenseModal(true)}
              onLockApp={() => setIsUnlocked(false)}
            />
          )}

          {activeTab === 'import' && (
            <ImportStockView
              categories={categories}
              suppliers={suppliers}
              partnerSuggestions={Array.from(
                new Set([
                  ...products
                    .filter((p) => p.assetType === 'hang_doi_tac')
                    .map((p) => (p.partnerName || p.supplier || '').trim())
                    .filter(Boolean),
                  ...supermarketPartners.map((sp) =>
                    `${sp.staffName}${sp.supermarketName ? ` (${sp.supermarketName})` : ''}`.trim()
                  ),
                ])
              )}
              existingProducts={products}
              onAddProduct={handleAddProduct}
              onAddCategory={handleAddCategory}
              onRenameCategory={handleRenameCategory}
              onDeleteCategory={handleDeleteCategory}
              onGoToInventory={() => {
                setInventorySubTab('hang_hoa');
                setActiveTab('inventory');
              }}
              onGoToPartnerInventory={() => {
                setInventorySubTab('hang_doi_tac');
                setActiveTab('inventory');
              }}
            />
          )}

          {activeTab === 'sale' && (
            <SalesPOSView
              products={products}
              categories={categories}
              brandWarranties={brandWarranties}
              installerTechnicians={installerTechnicians}
              accessoryPresets={accessoryPresets}
              hideCostPrice={hideCostPrice}
              settings={settings}
              invoices={invoices}
              customerQuotes={customerQuotes}
              prefillCustomer={prefillCustomer}
              onCompleteSale={handleCompleteSale}
              onSaveCustomerQuote={handleSaveCustomerQuote}
              onDeleteCustomerQuote={handleDeleteCustomerQuote}
              onSaveAccessoryPresets={handleSaveAccessoryPresets}
              onUpdateSettings={handleUpdateSettings}
              onManageBrandWarranties={openBrandWarranties}
              onManageInstallers={openInstallerTechnicians}
              onOpenCustomerDatabase={() => {
                setInventorySubTab('khach_hang');
                setActiveTab('inventory');
              }}
              onOpenRevenueReport={() => handleNavigateGlobal('inventory', 'doanh_thu')}
              onUpdateSavedInvoiceProfit={handleSaveInvoiceMeta}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryManagerView
              products={products}
              invoices={invoices}
              customerQuotes={customerQuotes}
              quotes={quotes}
              categories={categories}
              brandWarranties={brandWarranties}
              installerTechnicians={installerTechnicians}
              supermarketPartners={supermarketPartners}
              accessoryPresets={accessoryPresets}
              auditLogs={auditLogs}
              hideCostPrice={hideCostPrice}
              settings={settings}
              initialSubTab={inventorySubTab}
              onSaveProduct={handleSaveEditedProduct}
              onDeleteProduct={handleDeleteProduct}
              onSaveCategories={handleSaveCategories}
              onAddCategory={handleAddCategory}
              onRenameCategory={handleRenameCategory}
              onDeleteCategory={handleDeleteCategory}
              onSaveBrandWarranties={handleSaveBrandWarranties}
              onSaveInstallerTechnicians={handleSaveInstallerTechnicians}
              onSaveSupermarketPartners={handleSaveSupermarketPartners}
              onSaveInvoiceMeta={handleSaveInvoiceMeta}
              onUpdateInvoiceAndReconcile={handleUpdateInvoiceAndReconcile}
              onCancelInvoice={handleCancelInvoice}
              onUpdateSettings={handleUpdateSettings}
              onReloadDatabase={loadDatabase}
              onGoToImport={() => handleNavigateGlobal('import')}
              onOpenMenuHub={() => setActiveTab('menu')}
              onOpenLicenseManager={() => setShowLicenseModal(true)}
              adminToken={adminToken}
              onSetAdminToken={setAdminToken}
              onNavigateGlobal={handleNavigateGlobal}
              onCreateSaleForCustomer={(customer) => {
                setPrefillCustomer({ ...customer, nonce: Date.now() });
                handleNavigateGlobal('sale');
              }}
            />
          )}

          {activeTab === 'social' && (
            <SocialMarketingView
              products={products}
              settings={settings}
              onGoToStoreSettings={openStoreSettings}
            />
          )}

          {activeTab === 'quotes' && (
            <DealerQuotesView
              quotes={quotes}
              settings={settings}
              onSaveQuote={handleSaveQuote}
              onDeleteQuote={handleDeleteQuote}
            />
          )}
        </div>
      </main>

      {/* Fixed Bottom Thumb Navigation Bar (Android / Mobile): Menu + 4 Customizable Shortcuts */}
      <nav
        aria-label="Điều hướng chính"
        className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#09090B]/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className={`h-full flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
              activeTab === 'menu'
                ? 'text-amber-600 dark:text-[#FACC15]'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <LayoutGrid className={`w-5 h-5 ${activeTab === 'menu' ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
            <span className="text-[10px] font-bold tracking-tight whitespace-nowrap">
              Menu
            </span>
          </button>
          {pinnedNavEntries.map((entry) => {
            const Icon = entry.icon;
            const active =
              activeTab === entry.tab && (!entry.subTab || inventorySubTab === entry.subTab);
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => handleNavigateGlobal(entry.tab, entry.subTab)}
                className={`h-full flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
                  active
                    ? 'text-amber-600 dark:text-[#FACC15]'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                <span className="text-[10px] font-bold tracking-tight whitespace-nowrap truncate max-w-[70px]">
                  {entry.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <FunctionFinderModal
        isOpen={showFunctionFinder}
        onClose={() => setShowFunctionFinder(false)}
        onNavigate={handleNavigateGlobal}
      />

      <LicenseManagerModal
        isOpen={showLicenseModal}
        onClose={() => setShowLicenseModal(false)}
        settings={settings}
        adminToken={adminToken}
        onSetAdminToken={setAdminToken}
        onUpdateLicense={async (nextLicense) => {
          if (!nextLicense) {
            setLicenseExpiredLock(false);
            setLicenseLockReason('');
          }
          await handleUpdateSettings({
            ...settings,
            license: nextLicense,
          });
        }}
      />

      <OfflineIndicator />
    </div>
  );
}
