import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  CreditCard,
  FileCheck2,
  FileText,
  History,
  MapPin,
  PackageCheck,
  PenLine,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { DEFAULT_ACCESSORY_PRESETS, getAccessoryPresets, saveAccessoryPresets } from '../db/storage';
import {
  AccessoryPreset,
  BrandWarrantyPolicy,
  DEFAULT_INVOICE_FOOTER_NOTE,
  getProductConditionLabel,
  InstallerTechnician,
  PaymentMethodSplit,
  ProductItem,
  SaleInvoice,
  SaleInvoiceItem,
  SecuritySettings,
} from '../types/inventory';
import {
  addMonthsToDateVN,
  formatDateTimeVN,
  formatDateVN,
  formatNumberInput,
  formatSignedNumberInput,
  formatVND,
  generateId,
  generateInvoiceCode,
  generateQuoteCode,
  getDefaultDeliveryDateTime,
  getTodayISO,
  normalizeVietnameseText,
  parseSignedVNDInput,
  parseVNDInput,
} from '../utils/format';
import {
  aggregateCustomersFromInvoices,
  normalizePhoneDigits,
} from './CustomerDatabaseView';
import { InvoiceDraftModal } from './InvoiceDraftModal';

interface SalesPOSViewProps {
  products: ProductItem[];
  categories: string[];
  brandWarranties: BrandWarrantyPolicy[];
  installerTechnicians?: InstallerTechnician[];
  accessoryPresets?: AccessoryPreset[];
  hideCostPrice?: boolean;
  settings: SecuritySettings;
  invoices?: SaleInvoice[];
  customerQuotes?: SaleInvoice[];
  prefillCustomer?: { name: string; phone: string; address: string; nonce: number } | null;
  onCompleteSale: (invoice: SaleInvoice) => Promise<void>;
  onSaveCustomerQuote?: (quote: SaleInvoice) => Promise<void>;
  onDeleteCustomerQuote?: (id: string) => Promise<void>;
  onSaveAccessoryPresets?: (list: AccessoryPreset[]) => Promise<void>;
  onUpdateSettings?: (settings: SecuritySettings) => Promise<void>;
  onManageBrandWarranties: () => void;
  onManageInstallers?: () => void;
  onOpenCustomerDatabase?: () => void;
  onOpenRevenueReport?: () => void;
  onUpdateSavedInvoiceProfit?: (updated: SaleInvoice, editNote?: string) => Promise<void>;
}

const DEFAULT_SALE_WARRANTY_NOTE =
  'Bảo hành chính hãng theo số Serial/IMEI ghi trên phiếu. Hỗ trợ kỹ thuật 24/7.';
const DEFAULT_QUOTE_NOTE =
  'Báo giá tham khảo theo thời giá hiện tại. Chưa bao gồm chi phí phát sinh ngoài danh mục.';

export const SalesPOSView: React.FC<SalesPOSViewProps> = ({
  products,
  categories,
  brandWarranties,
  installerTechnicians = [],
  accessoryPresets: propAccessoryPresets,
  hideCostPrice = false,
  settings,
  invoices = [],
  customerQuotes = [],
  prefillCustomer,
  onCompleteSale,
  onSaveCustomerQuote,
  onDeleteCustomerQuote,
  onSaveAccessoryPresets,
  onUpdateSettings,
  onManageBrandWarranties,
  onManageInstallers,
  onOpenCustomerDatabase,
  onOpenRevenueReport,
  onUpdateSavedInvoiceProfit,
}) => {
  const [posMode, setPosMode] = useState<'sale' | 'quote' | 'saved_quotes'>('sale');
  const [stockSourceFilter, setStockSourceFilter] = useState<'store' | 'partner'>('store');
  const [showCustomerPicker, setShowCustomerPicker] = useState(false);
  const [customerPickerQuery, setCustomerPickerQuery] = useState('');
  const [productSearchQuery, setProductSearchQuery] = useState('');

  const sellableProducts = useMemo(
    () => products.filter((p) => p.assetType === 'hang_hoa' && p.quantity > 0),
    [products]
  );

  const partnerSellableProducts = useMemo(
    () => products.filter((p) => p.assetType === 'hang_doi_tac' && p.quantity > 0),
    [products]
  );

  const storeQuotableProducts = useMemo(
    () => products.filter((p) => p.assetType === 'hang_hoa'),
    [products]
  );

  const partnerQuotableProducts = useMemo(
    () => products.filter((p) => p.assetType === 'hang_doi_tac'),
    [products]
  );

  const hasAnyPartnerGoods = useMemo(
    () => products.some((p) => p.assetType === 'hang_doi_tac'),
    [products]
  );

  const quotableProducts =
    stockSourceFilter === 'partner' ? partnerQuotableProducts : storeQuotableProducts;

  const activeProductsPool =
    posMode === 'quote'
      ? quotableProducts
      : stockSourceFilter === 'partner'
      ? partnerSellableProducts
      : sellableProducts;

  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    activeProductsPool.forEach((p) => cats.add(p.category));
    const list = categories.filter((c) => cats.has(c));
    activeProductsPool.forEach((p) => {
      if (!list.includes(p.category)) list.push(p.category);
    });
    return ['Tất cả', ...list];
  }, [activeProductsPool, categories]);

  const [selectedCategory, setSelectedCategory] = useState<string>('Tất cả');
  useEffect(() => {
    if (selectedCategory !== 'Tất cả' && !availableCategories.includes(selectedCategory)) {
      setSelectedCategory('Tất cả');
    }
  }, [availableCategories, selectedCategory]);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [saleQuantity, setSaleQuantity] = useState(1);
  const [unitPriceInput, setUnitPriceInput] = useState('');
  const [pickedSerials, setPickedSerials] = useState<string[]>([]);
  const [extraSerialInput, setExtraSerialInput] = useState('');
  const [saleCart, setSaleCart] = useState<SaleInvoiceItem[]>([]);

  // Multi-item & manual ("báo giá tay") state for temporary quotes
  const [quoteInputMode, setQuoteInputMode] = useState<'manual' | 'inventory'>('manual');
  const [quoteItems, setQuoteItems] = useState<SaleInvoiceItem[]>([]);
  const [customQuoteName, setCustomQuoteName] = useState('');
  const [customQuoteQuantity, setCustomQuoteQuantity] = useState(1);
  const [customQuotePriceInput, setCustomQuotePriceInput] = useState('');
  const [customQuoteWarrantyMonths, setCustomQuoteWarrantyMonths] = useState(12);
  const [quoteValidDays, setQuoteValidDays] = useState<number>(3);

  const [localPresets, setLocalPresets] = useState<AccessoryPreset[]>(
    propAccessoryPresets && propAccessoryPresets.length > 0
      ? propAccessoryPresets
      : DEFAULT_ACCESSORY_PRESETS
  );
  const [showAddPresetForm, setShowAddPresetForm] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetPriceInput, setNewPresetPriceInput] = useState('');

  useEffect(() => {
    if (propAccessoryPresets && propAccessoryPresets.length > 0) {
      setLocalPresets(propAccessoryPresets);
    } else {
      getAccessoryPresets().then(setLocalPresets).catch(() => {});
    }
  }, [propAccessoryPresets]);

  const [includeAccessories, setIncludeAccessories] = useState(false);
  const [attachedAccessories, setAttachedAccessories] = useState<SaleInvoiceItem[]>([]);
  const [customAccName, setCustomAccName] = useState('');
  const [customAccPriceInput, setCustomAccPriceInput] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryFeeInput, setDeliveryFeeInput] = useState('0');
  const [installationFeeInput, setInstallationFeeInput] = useState('0');
  const [discountInput, setDiscountInput] = useState('0');
  const [deliveryTime, setDeliveryTime] = useState(getDefaultDeliveryDateTime());
  const [warrantyNote, setWarrantyNote] = useState(DEFAULT_SALE_WARRANTY_NOTE);
  const [selectedBrandPolicyId, setSelectedBrandPolicyId] = useState<string>('auto');
  const [selectedInstallerId, setSelectedInstallerId] = useState<string>('auto');

  const [paymentMode, setPaymentMode] = useState<'full_cash' | 'full_transfer' | 'split'>('full_cash');
  const [cashPaidInput, setCashPaidInput] = useState('');
  const [transferPaidInput, setTransferPaidInput] = useState('');
  const [cardPaidInput, setCardPaidInput] = useState('');
  const [invoiceProfitInput, setInvoiceProfitInput] = useState('');
  const [invoiceProfitNote, setInvoiceProfitNote] = useState('');

  const [draftInvoice, setDraftInvoice] = useState<SaleInvoice | null>(null);
  const [draftIsAlreadySaved, setDraftIsAlreadySaved] = useState(false);
  const [formError, setFormError] = useState('');
  const [saleCompletedBanner, setSaleCompletedBanner] = useState('');
  const confirmLockRef = useRef(false);

  useEffect(() => {
    if (!prefillCustomer) return;
    setCustomerName(prefillCustomer.name);
    setCustomerPhone(prefillCustomer.phone);
    setDeliveryAddress(prefillCustomer.address);
    setPosMode((prev) => (prev === 'saved_quotes' ? 'sale' : prev));
  }, [prefillCustomer]);

  const returningCustomers = useMemo(
    () => aggregateCustomersFromInvoices(invoices),
    [invoices]
  );

  const filteredReturningCustomers = useMemo(() => {
    const q = normalizeVietnameseText(customerPickerQuery.trim());
    const qDigits = normalizePhoneDigits(customerPickerQuery);
    if (!q) return returningCustomers;
    return returningCustomers.filter((c) => {
      const phoneDigits = normalizePhoneDigits(c.phone);
      return (
        normalizeVietnameseText(c.name).includes(q) ||
        normalizeVietnameseText(c.address).includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (qDigits.length >= 3 && phoneDigits.includes(qDigits))
      );
    });
  }, [returningCustomers, customerPickerQuery]);

  const productsInCat = useMemo(() => {
    const effectiveCat = availableCategories.includes(selectedCategory)
      ? selectedCategory
      : 'Tất cả';
    const q = normalizeVietnameseText(productSearchQuery.trim());
    return activeProductsPool.filter((p) => {
      if (effectiveCat !== 'Tất cả' && p.category !== effectiveCat) return false;
      if (!q) return true;
      const hay = normalizeVietnameseText(
        `${p.category} ${p.model} ${p.supplier} ${p.partnerName || ''} ${p.serials.map((s) => s.serial).join(' ')}`
      );
      return hay.includes(q);
    });
  }, [activeProductsPool, availableCategories, selectedCategory, productSearchQuery]);

  const selectedProduct = useMemo(
    () => productsInCat.find((p) => p.id === selectedProductId) || productsInCat[0] || null,
    [productsInCat, selectedProductId]
  );

  const matchedBrandPolicies = useMemo(() => {
    if (selectedBrandPolicyId === 'none') return [];
    if (selectedBrandPolicyId !== 'auto') {
      const found = brandWarranties.find((b) => b.id === selectedBrandPolicyId);
      return found ? [found] : [];
    }

    const searchTexts: string[] = [];
    if (posMode === 'quote') {
      if (quoteItems.length > 0) {
        quoteItems.forEach((it) => {
          const prod = products.find((p) => p.id === it.productId);
          searchTexts.push(`${it.name} ${it.model} ${prod?.description || ''}`.toLowerCase());
        });
      } else if (quoteInputMode === 'manual') {
        if (customQuoteName.trim()) {
          searchTexts.push(customQuoteName.toLowerCase());
        }
      } else if (selectedProduct) {
        searchTexts.push(`${selectedProduct.model} ${selectedProduct.description}`.toLowerCase());
      }
    } else if (saleCart.length > 0) {
      saleCart.forEach((it) => {
        const prod = products.find((p) => p.id === it.productId);
        searchTexts.push(`${it.name} ${it.model} ${prod?.description || ''}`.toLowerCase());
      });
    } else if (selectedProduct) {
      searchTexts.push(`${selectedProduct.model} ${selectedProduct.description}`.toLowerCase());
    }

    if (searchTexts.length === 0) return [];
    const combined = searchTexts.join(' ');
    return brandWarranties.filter((b) => combined.includes(b.brandName.trim().toLowerCase()));
  }, [
    selectedBrandPolicyId,
    brandWarranties,
    selectedProduct,
    saleCart,
    posMode,
    quoteItems,
    quoteInputMode,
    customQuoteName,
    products,
  ]);

  const isAirConText = (text: string) =>
    /máy lạnh|may lanh|điều hòa|dieu hoa/i.test(text);

  const hasAirConditionerInCurrentOrder = useMemo(() => {
    if (posMode === 'quote') {
      if (quoteItems.length > 0) {
        return quoteItems.some((it) =>
          isAirConText(`${it.category} ${it.name} ${it.model}`)
        );
      }
      if (quoteInputMode === 'manual') {
        return isAirConText(customQuoteName);
      }
      return selectedProduct
        ? isAirConText(`${selectedProduct.category} ${selectedProduct.model}`)
        : false;
    }
    if (saleCart.length > 0) {
      return saleCart.some((it) =>
        isAirConText(`${it.category} ${it.name} ${it.model}`)
      );
    }
    return selectedProduct
      ? isAirConText(`${selectedProduct.category} ${selectedProduct.model}`)
      : false;
  }, [posMode, quoteItems, quoteInputMode, customQuoteName, saleCart, selectedProduct]);

  const activeInstallers = useMemo(
    () => installerTechnicians.filter((t) => t.isActive),
    [installerTechnicians]
  );

  const resolvedInstallersForBill = useMemo(() => {
    if (!hasAirConditionerInCurrentOrder || selectedInstallerId === 'none') return [];
    if (selectedInstallerId !== 'auto') {
      const picked = installerTechnicians.find((t) => t.id === selectedInstallerId);
      return picked ? [picked] : [];
    }
    const defaults = activeInstallers.filter((t) => t.isDefaultOnBill !== false);
    return defaults.length > 0 ? defaults : activeInstallers;
  }, [
    hasAirConditionerInCurrentOrder,
    selectedInstallerId,
    installerTechnicians,
    activeInstallers,
  ]);

  const inStockSerials = useMemo(() => {
    if (!selectedProduct) return [];
    return selectedProduct.serials.filter((s) => s.status === 'in_stock').map((s) => s.serial);
  }, [selectedProduct]);

  const effectiveUnitPrice = selectedProduct
    ? unitPriceInput !== ''
      ? parseVNDInput(unitPriceInput)
      : selectedProduct.intendedPrice
    : 0;

  const suggestedAccessories = useMemo(() => {
    const activePresetCategory =
      selectedCategory === 'Tất cả' ? selectedProduct?.category || 'All' : selectedCategory;
    const presets = localPresets.filter(
      (a) =>
        selectedCategory === 'Tất cả' ||
        a.category === activePresetCategory ||
        a.category === 'All'
    );
    const inventoryAccs = sellableProducts
      .filter((p) => p.category === 'Phụ kiện')
      .map((p) => ({
        id: p.id,
        category: 'Phụ kiện',
        name: p.model,
        defaultPrice: p.intendedPrice,
        productId: p.id,
        isFromPreset: false,
      }));
    return [
      ...presets.map((p) => ({ ...p, productId: undefined, isFromPreset: true })),
      ...inventoryAccs,
    ];
  }, [localPresets, selectedCategory, selectedProduct, sellableProducts]);

  const handleSavePresetList = async (next: AccessoryPreset[]) => {
    setLocalPresets(next);
    if (onSaveAccessoryPresets) {
      await onSaveAccessoryPresets(next);
    } else {
      await saveAccessoryPresets(next);
    }
  };

  const handleAddAccessoryPreset = async () => {
    const cleanName = newPresetName.trim();
    if (!cleanName) return;
    const price = parseVNDInput(newPresetPriceInput);
    const newPreset: AccessoryPreset = {
      id: generateId('acc'),
      category:
        selectedCategory !== 'Tất cả'
          ? selectedCategory
          : selectedProduct?.category || 'All',
      name: cleanName,
      defaultPrice: price,
    };
    await handleSavePresetList([newPreset, ...localPresets]);
    setNewPresetName('');
    setNewPresetPriceInput('');
    setShowAddPresetForm(false);
  };

  const handleDeleteAccessoryPreset = async (id: string) => {
    await handleSavePresetList(localPresets.filter((p) => p.id !== id));
  };

  const handleSwitchMode = (nextMode: 'sale' | 'quote' | 'saved_quotes') => {
    setPosMode(nextMode);
    setFormError('');
    if (nextMode === 'quote' && warrantyNote === DEFAULT_SALE_WARRANTY_NOTE) {
      setWarrantyNote(DEFAULT_QUOTE_NOTE);
    } else if (nextMode === 'sale' && warrantyNote === DEFAULT_QUOTE_NOTE) {
      setWarrantyNote(DEFAULT_SALE_WARRANTY_NOTE);
    }
    if (nextMode === 'sale' && selectedProduct && selectedProduct.quantity === 0) {
      const firstSellable = sellableProducts[0];
      if (firstSellable) {
        setSelectedCategory('Tất cả');
        setSelectedProductId(firstSellable.id);
        setUnitPriceInput(formatNumberInput(String(firstSellable.intendedPrice)));
      }
    }
  };

  const handleSelectCategory = (cat: string) => {
    setSelectedCategory(cat);
    const first =
      cat === 'Tất cả'
        ? activeProductsPool[0]
        : activeProductsPool.find((p) => p.category === cat);
    setSelectedProductId(first?.id || '');
    setSaleQuantity(1);
    setUnitPriceInput(first ? formatNumberInput(String(first.intendedPrice)) : '');
    setPickedSerials(
      first?.serials.filter((s) => s.status === 'in_stock').slice(0, 1).map((s) => s.serial) || []
    );
    setFormError('');
  };

  const handleSelectProduct = (p: ProductItem) => {
    setSelectedProductId(p.id);
    setSaleQuantity(1);
    setUnitPriceInput(formatNumberInput(String(p.intendedPrice)));
    setPickedSerials(
      p.serials.filter((s) => s.status === 'in_stock').slice(0, 1).map((s) => s.serial) || []
    );
    setFormError('');
  };

  const toggleSerial = (serial: string) => {
    setPickedSerials((prev) => {
      if (prev.includes(serial)) {
        return prev.filter((s) => s !== serial);
      }
      if (prev.length >= saleQuantity) {
        return [...prev.slice(1), serial];
      }
      return [...prev, serial];
    });
  };

  const addExtraSerial = () => {
    const clean = extraSerialInput.trim().toUpperCase();
    if (!clean) return;
    if (!pickedSerials.includes(clean)) {
      setPickedSerials((prev) => [...prev, clean].slice(0, saleQuantity));
    }
    setExtraSerialInput('');
  };

  const handleAddSelectedProductToSaleCart = () => {
    if (!selectedProduct) return;
    if (saleQuantity < 1 || saleQuantity > selectedProduct.quantity) {
      setFormError(`Số lượng bán phải từ 1 đến ${selectedProduct.quantity}.`);
      return;
    }
    const alreadyQtyInCart = saleCart
      .filter((it) => it.productId === selectedProduct.id)
      .reduce((s, it) => s + it.quantity, 0);
    if (alreadyQtyInCart + saleQuantity > selectedProduct.quantity) {
      setFormError(
        `Sản phẩm "${selectedProduct.model}" chỉ còn ${selectedProduct.quantity} máy trong kho (đã thêm ${alreadyQtyInCart} máy vào đơn).`
      );
      return;
    }
    setSaleCart((prev) => [
      ...prev,
      {
        productId: selectedProduct.id,
        name: `${selectedProduct.category} ${selectedProduct.model}`,
        category: selectedProduct.category,
        model: selectedProduct.model,
        quantity: saleQuantity,
        unitPrice: effectiveUnitPrice,
        serials: pickedSerials.slice(0, saleQuantity),
        warrantyMonths: selectedProduct.warrantyMonths,
        condition: selectedProduct.condition,
        importDate: selectedProduct.importDate,
        supplier: selectedProduct.supplier,
        importPrice: selectedProduct.importPrice,
        importBillCode: selectedProduct.importBillCode,
        importBillPhotos: selectedProduct.importBillPhotos,
        isAccessory: false,
      },
    ]);
    setSaleQuantity(1);
    setPickedSerials([]);
    setFormError('');
  };

  const handleAddSelectedProductToQuote = () => {
    if (!selectedProduct) return;
    const itemName = `${selectedProduct.category} ${selectedProduct.model}`;
    setQuoteItems((prev) => {
      const existingIdx = prev.findIndex(
        (it) => it.productId === selectedProduct.id && it.unitPrice === effectiveUnitPrice
      );
      if (existingIdx >= 0) {
        return prev.map((it, idx) =>
          idx === existingIdx ? { ...it, quantity: it.quantity + saleQuantity } : it
        );
      }
      return [
        ...prev,
        {
          productId: selectedProduct.id,
          name: itemName,
          category: selectedProduct.category,
          model: selectedProduct.model,
          quantity: saleQuantity,
          unitPrice: effectiveUnitPrice,
          serials: [],
          warrantyMonths: selectedProduct.warrantyMonths,
          condition: selectedProduct.condition,
          importDate: selectedProduct.importDate,
          supplier: selectedProduct.supplier,
          importPrice: selectedProduct.importPrice,
          importBillCode: selectedProduct.importBillCode,
          importBillPhotos: selectedProduct.importBillPhotos,
          isAccessory: false,
        },
      ];
    });
    setFormError('');
  };

  const handleAddCustomQuoteItem = () => {
    if (!customQuoteName.trim()) {
      setFormError('Vui lòng nhập tên sản phẩm cần báo giá.');
      return;
    }
    const price = parseVNDInput(customQuotePriceInput);
    if (price <= 0) {
      setFormError('Vui lòng nhập đơn giá hợp lệ cho sản phẩm báo giá.');
      return;
    }
    setQuoteItems((prev) => [
      ...prev,
      {
        name: customQuoteName.trim(),
        category: 'Báo giá tay',
        model: customQuoteName.trim(),
        quantity: Math.max(1, customQuoteQuantity),
        unitPrice: price,
        serials: [],
        warrantyMonths: Math.max(0, customQuoteWarrantyMonths),
        isAccessory: false,
      },
    ]);
    setCustomQuoteName('');
    setCustomQuoteQuantity(1);
    setCustomQuotePriceInput('');
    setFormError('');
  };

  const updateQuoteItemQty = (idx: number, delta: number) => {
    setQuoteItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, quantity: Math.max(1, it.quantity + delta) } : it))
    );
  };

  const updateQuoteItemPrice = (idx: number, newPrice: number) => {
    setQuoteItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, unitPrice: Math.max(0, newPrice) } : it))
    );
  };

  const togglePresetAccessory = (acc: {
    id: string;
    name: string;
    defaultPrice: number;
    productId?: string;
  }) => {
    setIncludeAccessories(true);
    setAttachedAccessories((prev) => {
      const existingIdx = prev.findIndex((item) => item.name === acc.name);
      if (existingIdx >= 0) {
        return prev.filter((_, idx) => idx !== existingIdx);
      }
      return [
        ...prev,
        {
          productId: acc.productId,
          name: acc.name,
          category: 'Phụ kiện',
          model: acc.name,
          quantity: 1,
          unitPrice: acc.defaultPrice,
          serials: [],
          warrantyMonths: 6,
          isAccessory: true,
        },
      ];
    });
  };

  const handleAddCustomAccessory = () => {
    if (!customAccName.trim()) return;
    const price = parseVNDInput(customAccPriceInput);
    setAttachedAccessories((prev) => [
      ...prev,
      {
        name: customAccName.trim(),
        category: 'Phụ kiện',
        model: customAccName.trim(),
        quantity: 1,
        unitPrice: price,
        serials: [],
        warrantyMonths: 6,
        isAccessory: true,
      },
    ]);
    setCustomAccName('');
    setCustomAccPriceInput('');
  };

  const updateAccessoryQty = (idx: number, delta: number) => {
    setAttachedAccessories((prev) =>
      prev.map((item, i) =>
        i === idx ? { ...item, quantity: Math.max(1, item.quantity + delta) } : item
      )
    );
  };

  const updateAccessoryPrice = (idx: number, nextPrice: number) => {
    setAttachedAccessories((prev) =>
      prev.map((item, i) =>
        i === idx ? { ...item, unitPrice: Math.max(0, nextPrice) } : item
      )
    );
  };

  const manualQuoteUnitPrice = parseVNDInput(customQuotePriceInput);
  const deliveryFee = parseVNDInput(deliveryFeeInput);
  const installationFee = parseVNDInput(installationFeeInput);
  const discountAmount = parseVNDInput(discountInput);

  const mainSubtotal =
    posMode === 'quote'
      ? quoteItems.length > 0
        ? quoteItems.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0)
        : quoteInputMode === 'manual'
        ? manualQuoteUnitPrice * customQuoteQuantity
        : selectedProduct
        ? effectiveUnitPrice * saleQuantity
        : 0
      : saleCart.length > 0
      ? saleCart.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0)
      : selectedProduct
      ? effectiveUnitPrice * saleQuantity
      : 0;
  const mainCount =
    posMode === 'quote'
      ? quoteItems.length > 0
        ? quoteItems.reduce((sum, it) => sum + it.quantity, 0)
        : quoteInputMode === 'manual'
        ? customQuoteName.trim() || manualQuoteUnitPrice > 0
          ? customQuoteQuantity
          : 0
        : selectedProduct
        ? saleQuantity
        : 0
      : saleCart.length > 0
      ? saleCart.reduce((sum, it) => sum + it.quantity, 0)
      : selectedProduct
      ? saleQuantity
      : 0;
  const accessorySubtotal = attachedAccessories.reduce(
    (sum, acc) => sum + acc.unitPrice * acc.quantity,
    0
  );
  const totalAmount = Math.max(
    0,
    mainSubtotal + accessorySubtotal + deliveryFee + installationFee - discountAmount
  );

  const splitCash = parseVNDInput(cashPaidInput);
  const splitTransfer = parseVNDInput(transferPaidInput);
  const splitCard = parseVNDInput(cardPaidInput);
  const computedPaidAmount =
    paymentMode === 'split' ? splitCash + splitTransfer + splitCard : totalAmount;
  const computedDebtAmount = Math.max(0, totalAmount - computedPaidAmount);

  const estimatedSaleCostGoods = useMemo(() => {
    if (posMode !== 'sale') return 0;
    const baseItems =
      saleCart.length > 0
        ? saleCart
        : selectedProduct
        ? [
            {
              productId: selectedProduct.id,
              quantity: saleQuantity,
              importPrice: selectedProduct.importPrice,
            },
          ]
        : [];
    return baseItems.reduce((sum, it) => {
      const unitImport =
        typeof it.importPrice === 'number' && it.importPrice > 0
          ? it.importPrice
          : products.find((p) => p.id === it.productId)?.importPrice || 0;
      return sum + unitImport * it.quantity;
    }, 0);
  }, [posMode, saleCart, selectedProduct, saleQuantity, products]);

  const suggestedInvoiceProfit = Math.round(totalAmount - estimatedSaleCostGoods - deliveryFee);

  const handleSuggestInvoiceProfit = () => {
    setInvoiceProfitInput(formatSignedNumberInput(String(suggestedInvoiceProfit)));
  };

  const buildPaymentQrSnapshot = (): SaleInvoice['paymentQr'] =>
    settings.qrPaymentEnabled !== false &&
    (settings.bankAccountNumber || settings.customBankQrImage)
      ? {
          mode: settings.qrMode || 'vietqr',
          bankBin: settings.bankBin,
          bankName: settings.bankName,
          bankAccountNumber: settings.bankAccountNumber,
          bankAccountName: settings.bankAccountName,
          customQrImage: settings.customBankQrImage,
        }
      : undefined;

  const handleOpenDraftPreview = () => {
    setFormError('');
    const isQuoteMode = posMode === 'quote';

    let itemsToInclude: SaleInvoiceItem[] = [];
    if (isQuoteMode) {
      if (quoteItems.length > 0) {
        itemsToInclude = [...quoteItems];
      } else if (quoteInputMode === 'manual') {
        if (!customQuoteName.trim()) {
          setFormError('Vui lòng nhập tên sản phẩm cần báo giá tay.');
          return;
        }
        if (manualQuoteUnitPrice <= 0) {
          setFormError('Vui lòng nhập đơn giá báo khách hợp lệ.');
          return;
        }
        itemsToInclude = [
          {
            name: customQuoteName.trim(),
            category: 'Báo giá tay',
            model: customQuoteName.trim(),
            quantity: Math.max(1, customQuoteQuantity),
            unitPrice: manualQuoteUnitPrice,
            serials: [],
            warrantyMonths: Math.max(0, customQuoteWarrantyMonths),
            isAccessory: false,
          },
        ];
      } else if (selectedProduct) {
        itemsToInclude = [
          {
            productId: selectedProduct.id,
            name: `${selectedProduct.category} ${selectedProduct.model}`,
            category: selectedProduct.category,
            model: selectedProduct.model,
            quantity: saleQuantity,
            unitPrice: effectiveUnitPrice,
            serials: [],
            warrantyMonths: selectedProduct.warrantyMonths,
            condition: selectedProduct.condition,
            importDate: selectedProduct.importDate,
            supplier: selectedProduct.supplier,
            importPrice: selectedProduct.importPrice,
            importBillCode: selectedProduct.importBillCode,
            importBillPhotos: selectedProduct.importBillPhotos,
            isAccessory: false,
          },
        ];
      } else {
        setFormError('Vui lòng chọn hoặc nhập ít nhất 1 sản phẩm cần báo giá.');
        return;
      }
    } else if (saleCart.length > 0) {
      itemsToInclude = [...saleCart];
    } else {
      if (!selectedProduct) {
        setFormError('Vui lòng chọn sản phẩm cần bán.');
        return;
      }
      if (saleQuantity < 1 || saleQuantity > selectedProduct.quantity) {
        setFormError(`Số lượng bán phải từ 1 đến ${selectedProduct.quantity}.`);
        return;
      }
      itemsToInclude = [
        {
          productId: selectedProduct.id,
          name: `${selectedProduct.category} ${selectedProduct.model}`,
          category: selectedProduct.category,
          model: selectedProduct.model,
          quantity: saleQuantity,
          unitPrice: effectiveUnitPrice,
          serials: pickedSerials.slice(0, saleQuantity),
          warrantyMonths: selectedProduct.warrantyMonths,
          condition: selectedProduct.condition,
          importDate: selectedProduct.importDate,
          supplier: selectedProduct.supplier,
          importPrice: selectedProduct.importPrice,
          importBillCode: selectedProduct.importBillCode,
          importBillPhotos: selectedProduct.importBillPhotos,
          isAccessory: false,
        },
      ];
    }

    const subtotal =
      itemsToInclude.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0) + accessorySubtotal;
    const finalTotal = Math.max(0, subtotal + deliveryFee + installationFee - discountAmount);

    const includesAC = itemsToInclude.some((it) =>
      isAirConText(`${it.category} ${it.name} ${it.model}`)
    );

    const paymentMethods: PaymentMethodSplit[] | undefined = isQuoteMode
      ? undefined
      : paymentMode === 'full_cash'
      ? [{ method: 'cash', amount: finalTotal }]
      : paymentMode === 'full_transfer'
      ? [{ method: 'transfer', amount: finalTotal }]
      : ([
          splitCash > 0 ? { method: 'cash', amount: splitCash } : null,
          splitTransfer > 0 ? { method: 'transfer', amount: splitTransfer } : null,
          splitCard > 0 ? { method: 'card', amount: splitCard } : null,
        ].filter(Boolean) as PaymentMethodSplit[]);

    const paidAmount = isQuoteMode
      ? undefined
      : paymentMode === 'split'
      ? splitCash + splitTransfer + splitCard
      : finalTotal;
    const debtAmount =
      isQuoteMode || typeof paidAmount !== 'number'
        ? undefined
        : Math.max(0, finalTotal - paidAmount);

    const parsedManualProfit =
      !isQuoteMode && !hideCostPrice ? parseSignedVNDInput(invoiceProfitInput) : null;

    const invoice: SaleInvoice = {
      id: generateId(isQuoteMode ? 'bg' : 'inv'),
      documentType: isQuoteMode ? 'quote' : 'invoice',
      quoteValidDays: isQuoteMode ? quoteValidDays : undefined,
      invoiceCode: isQuoteMode ? generateQuoteCode() : generateInvoiceCode(),
      createdAt: new Date().toISOString(),
      customerName: customerName.trim() || 'Khách lẻ',
      customerPhone: customerPhone.trim(),
      deliveryAddress: deliveryAddress.trim(),
      deliveryFee,
      installationFee: installationFee > 0 ? installationFee : undefined,
      discountAmount: discountAmount > 0 ? discountAmount : undefined,
      deliveryTime,
      items: [...itemsToInclude, ...attachedAccessories],
      subtotal,
      totalAmount: finalTotal,
      paymentMethods,
      paidAmount,
      debtAmount,
      status: isQuoteMode ? undefined : 'completed',
      warrantyNote: warrantyNote.trim(),
      manualProfitCheck: parsedManualProfit !== null ? parsedManualProfit : undefined,
      profitCheckNote:
        parsedManualProfit !== null && invoiceProfitNote.trim()
          ? invoiceProfitNote.trim()
          : undefined,
      profitVerified: parsedManualProfit !== null ? true : undefined,
      profitVerifiedAt: parsedManualProfit !== null ? new Date().toISOString() : undefined,
      brandWarranties: matchedBrandPolicies.map((bw) => ({
        brandName: bw.brandName,
        hotline: bw.hotline,
        defaultMonths: bw.defaultMonths,
        warrantyType: bw.warrantyType,
        warrantyAddress: bw.warrantyAddress,
        rules: bw.rules,
      })),
      installerContacts: includesAC
        ? resolvedInstallersForBill.map((t) => ({
            name: t.name,
            phone: t.phone,
            area: t.area,
            specialty: t.specialty,
            note: t.note,
          }))
        : undefined,
      storeName: settings.storeName,
      storePhone: settings.storePhone,
      storeAddress: settings.storeAddress,
      storeLogo: settings.storeLogo,
      invoiceFooterNote: settings.invoiceFooterNote ?? DEFAULT_INVOICE_FOOTER_NOTE,
      paymentQr: buildPaymentQrSnapshot(),
    };

    setDraftIsAlreadySaved(false);
    setDraftInvoice(invoice);
  };

  const handleConfirmAndSave = async (profitOverride?: {
    manualProfitCheck?: number;
    profitCheckNote?: string;
  }) => {
    if (!draftInvoice || confirmLockRef.current) return;
    confirmLockRef.current = true;
    try {
      const invoiceToSave: SaleInvoice =
        profitOverride && typeof profitOverride.manualProfitCheck === 'number'
          ? {
              ...draftInvoice,
              manualProfitCheck: profitOverride.manualProfitCheck,
              profitCheckNote: profitOverride.profitCheckNote || draftInvoice.profitCheckNote,
              profitVerified: true,
              profitVerifiedAt: new Date().toISOString(),
            }
          : draftInvoice;

      setDraftInvoice(invoiceToSave);

      if (invoiceToSave.documentType === 'quote') {
        await onSaveCustomerQuote?.(invoiceToSave);
        setSaleCompletedBanner(
          `Đã lưu bảng báo giá tạm ${invoiceToSave.invoiceCode} (${formatVND(
            invoiceToSave.totalAmount
          )}) — Không trừ tồn kho.`
        );
        setQuoteItems([]);
        setCustomQuoteName('');
        setCustomQuoteQuantity(1);
        setCustomQuotePriceInput('');
      } else {
        await onCompleteSale(invoiceToSave);
        const profitSuffix =
          typeof invoiceToSave.manualProfitCheck === 'number'
            ? ` · Đã lưu lãi nội bộ ${formatVND(invoiceToSave.manualProfitCheck)}`
            : '';
        setSaleCompletedBanner(
          `Đã chốt đơn ${invoiceToSave.invoiceCode} (${formatVND(
            invoiceToSave.totalAmount
          )}) và tự động trừ tồn kho${profitSuffix}.`
        );
        setSaleCart([]);
      }
      setCustomerName('');
      setCustomerPhone('');
      setDeliveryAddress('');
      setDeliveryFeeInput('0');
      setInstallationFeeInput('0');
      setDiscountInput('0');
      setPaymentMode('full_cash');
      setCashPaidInput('');
      setTransferPaidInput('');
      setCardPaidInput('');
      setInvoiceProfitInput('');
      setInvoiceProfitNote('');
      setAttachedAccessories([]);
      setIncludeAccessories(false);
      setPickedSerials([]);
      setSaleQuantity(1);
      setUnitPriceInput('');
    } finally {
      confirmLockRef.current = false;
    }
  };

  const handleConvertSavedQuoteToSale = (quote: SaleInvoice) => {
    setFormError('');
    // Check stock availability for inventory-linked items
    for (const item of quote.items) {
      if (!item.productId || item.isAccessory) continue;
      const prod = products.find((p) => p.id === item.productId);
      if (prod && prod.quantity < item.quantity) {
        setSaleCompletedBanner(
          `Lưu ý: "${item.model}" hiện còn ${prod.quantity} máy trong kho (báo giá ${item.quantity}). Đã mở nháp để bạn kiểm tra trước khi chốt đơn.`
        );
        break;
      }
    }

    const convertedInvoice: SaleInvoice = {
      ...quote,
      id: generateId('inv'),
      documentType: 'invoice',
      quoteValidDays: undefined,
      invoiceCode: generateInvoiceCode(),
      createdAt: new Date().toISOString(),
      warrantyNote:
        quote.warrantyNote === DEFAULT_QUOTE_NOTE
          ? DEFAULT_SALE_WARRANTY_NOTE
          : quote.warrantyNote,
      paymentQr: buildPaymentQrSnapshot() || quote.paymentQr,
    };

    setDraftIsAlreadySaved(false);
    setDraftInvoice(convertedInvoice);
  };

  const todayISO = getTodayISO();
  const isQuoteMode = posMode === 'quote';

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Mode Switcher Bar */}
      <div className="flex flex-col md:flex-row md:items-center gap-2">
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-1.5">
          <button
            type="button"
            onClick={() => handleSwitchMode('sale')}
            className={`min-h-[46px] rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition ${
              posMode === 'sale'
                ? 'bg-[#FACC15] text-zinc-950 shadow-sm'
                : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#1C1C22]'
            }`}
          >
            <PackageCheck className="w-4 h-4 shrink-0" />
            <span>Bán hàng (Xuất hóa đơn)</span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchMode('quote')}
            className={`min-h-[46px] rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition ${
              posMode === 'quote'
                ? 'bg-[#FACC15] text-zinc-950 shadow-sm'
                : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#1C1C22]'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>Báo giá tạm cho khách</span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchMode('saved_quotes')}
            className={`min-h-[46px] rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition ${
              posMode === 'saved_quotes'
                ? 'bg-[#FACC15] text-zinc-950 shadow-sm'
                : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#1C1C22]'
            }`}
          >
            <History className="w-4 h-4 shrink-0" />
            <span>Báo giá đã lưu ({customerQuotes.length})</span>
          </button>
        </div>

        {onOpenRevenueReport && !hideCostPrice && (
          <button
            type="button"
            onClick={onOpenRevenueReport}
            className="min-h-[48px] rounded-2xl border border-amber-500/60 dark:border-[#FACC15]/50 bg-white dark:bg-[#141418] hover:border-[#FACC15] hover:bg-zinc-100 dark:hover:bg-[#1C1C22] px-4 py-2 text-xs font-extrabold text-amber-700 dark:text-[#FACC15] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span>Doanh thu Tuần / Tháng / Năm</span>
          </button>
        )}
      </div>

      {saleCompletedBanner && (
        <div className="rounded-2xl bg-amber-50 dark:bg-yellow-500/10 border border-amber-300 dark:border-yellow-500/40 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-amber-800 dark:text-yellow-200">
            <PackageCheck className="w-5 h-5 text-amber-700 dark:text-[#FACC15] shrink-0" />
            <span>{saleCompletedBanner}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {onOpenRevenueReport && !hideCostPrice && (
              <button
                type="button"
                onClick={onOpenRevenueReport}
                className="min-h-[36px] rounded-lg bg-[#FACC15] px-3 py-1 text-xs font-extrabold text-zinc-950 hover:bg-yellow-300"
              >
                Xem Doanh thu Tuần / Tháng / Năm
              </button>
            )}
            <button
              type="button"
              onClick={() => setSaleCompletedBanner('')}
              className="text-xs font-bold text-amber-700 dark:text-[#FACC15] hover:underline"
            >
              Ẩn
            </button>
          </div>
        </div>
      )}

      {posMode === 'saved_quotes' ? (
        <div className="space-y-3">
          {customerQuotes.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center space-y-3">
              <p className="text-base font-bold text-zinc-900 dark:text-white">Chưa có bảng báo giá tạm nào được lưu</p>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Chọn mục <strong className="text-amber-700 dark:text-[#FACC15]">Báo giá tạm cho khách</strong> để lập bảng báo giá và in PDF gửi khách qua Zalo.
              </p>
              <button
                type="button"
                onClick={() => handleSwitchMode('quote')}
                className="min-h-[44px] rounded-xl bg-[#FACC15] px-4 py-2 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Tạo bảng báo giá tạm
              </button>
            </div>
          ) : (
            customerQuotes.map((q) => (
              <div
                key={q.id}
                className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-lg bg-amber-50 dark:bg-yellow-500/15 text-amber-700 dark:text-[#FACC15] border border-amber-300 dark:border-yellow-500/30">
                      {q.invoiceCode}
                    </span>
                    <span className="text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                      {formatDateTimeVN(q.createdAt)}
                    </span>
                    {q.quoteValidDays && (
                      <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 bg-zinc-200 dark:bg-zinc-800 px-2 py-0.5 rounded-md">
                        Hiệu lực {q.quoteValidDays} ngày
                      </span>
                    )}
                  </div>

                  <div className="text-sm font-bold text-zinc-900 dark:text-white">
                    Khách: {q.customerName || 'Khách lẻ'}
                    {q.customerPhone ? ` · ${q.customerPhone}` : ''}
                  </div>
                  {q.deliveryAddress && (
                    <div className="text-xs text-zinc-600 dark:text-zinc-400 truncate">Giao tại: {q.deliveryAddress}</div>
                  )}

                  <div className="text-xs text-zinc-700 dark:text-zinc-300 space-y-0.5 pt-1">
                    {q.items.map((it, idx) => (
                      <div key={idx} className="truncate">
                        • {it.name} <span className="text-zinc-600 dark:text-zinc-400">× {it.quantity}</span> —{' '}
                        <span className="text-amber-700 dark:text-[#FACC15] font-semibold tabular-nums">
                          {formatVND(it.unitPrice * it.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-3 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0 border-zinc-200 dark:border-zinc-800">
                  <div className="text-left lg:text-right">
                    <div className="text-[11px] text-zinc-600 dark:text-zinc-400 uppercase font-semibold">
                      Tổng báo giá
                    </div>
                    <div className="text-lg font-extrabold text-amber-700 dark:text-[#FACC15] tabular-nums">
                      {formatVND(q.totalAmount)}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftIsAlreadySaved(true);
                        setDraftInvoice(q);
                      }}
                      className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3.5 py-2 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1.5"
                    >
                      <FileText className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                      Xem / In lại PDF
                    </button>

                    <button
                      type="button"
                      onClick={() => handleConvertSavedQuoteToSale(q)}
                      className="min-h-[44px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3.5 py-2 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      Chốt thành đơn bán
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteCustomerQuote?.(q.id)}
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1C1C22] hover:bg-red-100 dark:hover:bg-red-950/60 hover:border-red-300 dark:hover:border-red-800 px-2.5 text-red-600 dark:text-red-400 flex items-center justify-center"
                      aria-label="Xóa báo giá tạm"
                      title="Xóa báo giá tạm"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : posMode === 'sale' && sellableProducts.length === 0 && partnerSellableProducts.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center space-y-3">
          <p className="text-base font-bold text-zinc-900 dark:text-white">Kho hàng hiện đang trống</p>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Vui lòng vào mục <strong className="text-amber-700 dark:text-[#FACC15]">Nhập kho</strong> để thêm sản phẩm mới trước khi tạo đơn bán hàng, hoặc chuyển sang mục <strong className="text-amber-700 dark:text-[#FACC15]">Báo giá tạm cho khách</strong>.
          </p>
          <button
            type="button"
            onClick={() => handleSwitchMode('quote')}
            className="min-h-[44px] rounded-xl bg-[#FACC15] px-4 py-2 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4" />
            Lập bảng báo giá tạm
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column */}
          <div className="lg:col-span-7 space-y-5">
            <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                    {isQuoteMode
                      ? '1. Sản phẩm báo giá (Không trừ kho)'
                      : '1. Chọn chủng loại & sản phẩm bán'}
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                    {isQuoteMode
                      ? 'Nhập tay sản phẩm chưa có trong kho hoặc chọn nhanh từ danh sách kho'
                      : 'Chọn loại máy để lọc nhanh hàng đang còn tồn trong kho'}
                  </p>
                </div>
                {isQuoteMode && (
                  <span className="text-[11px] font-bold text-amber-700 dark:text-[#FACC15] whitespace-nowrap">
                    Báo giá tạm
                  </span>
                )}
              </div>

              {isQuoteMode && (
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-100 dark:bg-[#09090B] p-1 border border-zinc-200 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => {
                      setQuoteInputMode('manual');
                      setFormError('');
                    }}
                    className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-extrabold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                      quoteInputMode === 'manual'
                        ? 'bg-[#FACC15] text-zinc-950'
                        : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    <PenLine className="w-3.5 h-3.5 shrink-0" />
                    <span>Báo giá tay (Ngoài kho)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuoteInputMode('inventory');
                      setFormError('');
                    }}
                    className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-extrabold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                      quoteInputMode === 'inventory'
                        ? 'bg-[#FACC15] text-zinc-950'
                        : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Chọn trong kho ({quotableProducts.length})</span>
                  </button>
                </div>
              )}

              {/* Dedicated Manual Quote Form ("Báo giá tay") */}
              {isQuoteMode && quoteInputMode === 'manual' ? (
                <div className="space-y-3.5 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      Tên sản phẩm / Model cần báo giá *
                    </label>
                    <input
                      type="text"
                      value={customQuoteName}
                      onChange={(e) => setCustomQuoteName(e.target.value)}
                      placeholder="VD: Máy lạnh Daikin Inverter 1.5HP FTKB35YVMV"
                      className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Số lượng
                      </label>
                      <div className="inline-flex items-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22]">
                        <button
                          type="button"
                          onClick={() => setCustomQuoteQuantity((q) => Math.max(1, q - 1))}
                          className="w-11 h-11 flex items-center justify-center text-base font-bold text-zinc-900 dark:text-white"
                        >
                          -
                        </button>
                        <span className="w-11 text-center text-sm font-bold text-amber-700 dark:text-[#FACC15] tabular-nums">
                          {customQuoteQuantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCustomQuoteQuantity((q) => q + 1)}
                          className="w-11 h-11 flex items-center justify-center text-base font-bold text-zinc-900 dark:text-white"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="sm:col-span-5">
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Đơn giá báo khách (VNĐ) *
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={customQuotePriceInput}
                        onChange={(e) => setCustomQuotePriceInput(formatNumberInput(e.target.value))}
                        placeholder="VD: 10.500.000"
                        className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm font-bold text-amber-700 dark:text-[#FACC15] tabular-nums placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Bảo hành
                      </label>
                      <select
                        value={customQuoteWarrantyMonths}
                        onChange={(e) => setCustomQuoteWarrantyMonths(Number(e.target.value))}
                        className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-2.5 py-2 text-xs font-semibold text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                      >
                        <option value={0}>Không BH</option>
                        <option value={6}>6 tháng</option>
                        <option value={12}>12 tháng</option>
                        <option value={24}>24 tháng</option>
                        <option value={36}>36 tháng</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddCustomQuoteItem}
                    className="w-full min-h-[44px] rounded-xl border border-amber-500/70 dark:border-[#FACC15]/60 bg-amber-50 dark:bg-yellow-500/10 hover:bg-amber-100 dark:hover:bg-yellow-500/20 text-xs font-extrabold text-amber-700 dark:text-[#FACC15] flex items-center justify-center gap-1.5 transition"
                  >
                    <Plus className="w-4 h-4" />
                    Thêm vào danh sách báo giá (để nhập nhiều sản phẩm)
                  </button>

                  {quoteItems.length === 0 ? (
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                      Mẹo: Nếu chỉ báo giá 1 sản phẩm này, bạn có thể bấm thẳng{' '}
                      <strong className="text-zinc-800 dark:text-zinc-200">Xem &amp; In Bảng Báo Giá Tạm</strong> ở cột bên dưới/bên phải.
                    </p>
                  ) : (
                    customQuoteName.trim() && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                        Bạn đang nhập thêm "{customQuoteName.trim()}" — bấm nút Thêm ở trên để gộp vào danh sách báo giá.
                      </p>
                    )
                  )}
                </div>
              ) : (
                <>
                  {hasAnyPartnerGoods && (
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-100 dark:bg-[#09090B] p-1 border border-zinc-200 dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => {
                          setStockSourceFilter('store');
                          setSelectedCategory('Tất cả');
                        }}
                        className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                          stockSourceFilter === 'store'
                            ? 'bg-[#FACC15] text-zinc-950'
                            : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        Kho cửa hàng (
                        {posMode === 'quote'
                          ? storeQuotableProducts.length
                          : sellableProducts.length}
                        )
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStockSourceFilter('partner');
                          setSelectedCategory('Tất cả');
                        }}
                        className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                          stockSourceFilter === 'partner'
                            ? 'bg-sky-400 text-zinc-950'
                            : 'text-sky-700 dark:text-sky-300 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        Hàng đối tác (
                        {posMode === 'quote'
                          ? partnerQuotableProducts.length
                          : partnerSellableProducts.length}
                        )
                      </button>
                    </div>
                  )}

                  <div className="relative">
                    <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={productSearchQuery}
                      onChange={(e) => setProductSearchQuery(e.target.value)}
                      placeholder="Tìm nhanh theo Tên máy, Model, Serial hoặc Hãng..."
                      className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 pl-10 pr-3 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                    />
                  </div>

                  {availableCategories.length > 0 && (
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {availableCategories.map((cat) => {
                        const activeCat = availableCategories.includes(selectedCategory)
                          ? selectedCategory
                          : 'Tất cả';
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => handleSelectCategory(cat)}
                            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap shrink-0 ${
                              activeCat === cat
                                ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                                : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                            }`}
                          >
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                    Hiển thị <strong className="text-amber-700 dark:text-[#FACC15]">{productsInCat.length}</strong> /{' '}
                    {activeProductsPool.length} sản phẩm
                  </div>

                  {productsInCat.length === 0 ? (
                    <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-5 text-center space-y-2">
                      <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Không có sản phẩm nào khớp trong kho.
                      </p>
                      {isQuoteMode && (
                        <button
                          type="button"
                          onClick={() => setQuoteInputMode('manual')}
                          className="min-h-[40px] rounded-xl bg-[#FACC15] px-3.5 py-1.5 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
                        >
                          <PenLine className="w-3.5 h-3.5" />
                          Chuyển sang Báo giá tay
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                      {productsInCat.map((p) => {
                        const isActive = selectedProduct?.id === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleSelectProduct(p)}
                            className={`w-full text-left rounded-xl border p-3 flex items-center gap-3.5 transition min-h-[76px] ${
                              isActive
                                ? 'border-[#FACC15] bg-amber-50 dark:bg-yellow-500/10'
                                : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1C1C22] hover:border-zinc-400 dark:hover:border-zinc-600'
                            }`}
                          >
                            <div className="w-16 h-14 rounded-lg bg-zinc-100 dark:bg-zinc-900 overflow-hidden shrink-0 border border-zinc-300 dark:border-zinc-700">
                              {p.photos[0] ? (
                                <img
                                  src={p.photos[0]}
                                  alt={p.model}
                                  className="w-full h-full object-cover"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-xs text-zinc-500">
                                  Ảnh
                                </div>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-bold text-zinc-900 dark:text-white truncate">{p.model}</div>
                              {p.assetType === 'hang_doi_tac' && (
                                <div className="text-[11px] font-bold text-sky-700 dark:text-sky-300 truncate mt-0.5">
                                  Hàng đối tác: {p.partnerName || p.supplier}
                                </div>
                              )}
                              <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-nums">
                                {p.quantity > 0 ? (
                                  <span>Tồn: {p.quantity}</span>
                                ) : (
                                  <span className="text-amber-700 dark:text-amber-400 font-semibold">
                                    Hết hàng (Chỉ báo giá)
                                  </span>
                                )}{' '}
                                ·{' '}
                                <span
                                  className={
                                    p.condition === 'trung_bay'
                                      ? 'text-amber-700 dark:text-amber-300 font-semibold'
                                      : p.condition === 'cu'
                                      ? 'text-sky-700 dark:text-sky-300 font-semibold'
                                      : 'text-zinc-700 dark:text-zinc-300'
                                  }
                                >
                                  {getProductConditionLabel(p.condition)}
                                </span>{' '}
                                · BH {p.warrantyMonths} tháng · {p.supplier}
                              </div>
                              <div className="text-sm font-extrabold text-amber-700 dark:text-[#FACC15] mt-1 tabular-nums">
                                {formatVND(p.intendedPrice)}
                              </div>
                            </div>
                            {isActive && (
                              <div className="w-6 h-6 rounded-full bg-[#FACC15] text-zinc-950 flex items-center justify-center shrink-0">
                                <Check className="w-4 h-4 stroke-[2.5]" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedProduct && (
                    <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                            {isQuoteMode
                              ? 'Số lượng báo giá'
                              : `Số lượng bán (Tối đa ${selectedProduct.quantity})`}
                          </label>
                          <div className="inline-flex items-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22]">
                            <button
                              type="button"
                              onClick={() => setSaleQuantity((q) => Math.max(1, q - 1))}
                              className="w-11 h-11 flex items-center justify-center text-base font-bold text-zinc-900 dark:text-white"
                            >
                              -
                            </button>
                            <span className="w-12 text-center text-sm font-bold text-amber-700 dark:text-[#FACC15] tabular-nums">
                              {saleQuantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setSaleQuantity((q) =>
                                  isQuoteMode ? q + 1 : Math.min(selectedProduct.quantity, q + 1)
                                )
                              }
                              className="w-11 h-11 flex items-center justify-center text-base font-bold text-zinc-900 dark:text-white"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                            {isQuoteMode ? 'Đơn giá báo khách (VNĐ)' : 'Đơn giá bán thực tế (VNĐ)'}
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={
                              unitPriceInput !== ''
                                ? unitPriceInput
                                : formatNumberInput(String(selectedProduct.intendedPrice))
                            }
                            onChange={(e) => setUnitPriceInput(formatNumberInput(e.target.value))}
                            className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm font-bold text-amber-700 dark:text-[#FACC15] tabular-nums focus:border-[#FACC15] focus:outline-none"
                          />
                        </div>
                      </div>

                      {!isQuoteMode &&
                        typeof selectedProduct.importPrice === 'number' &&
                        selectedProduct.importPrice > 0 &&
                        effectiveUnitPrice < selectedProduct.importPrice && (
                          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/70 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                            <span>
                              Cảnh báo: Giá bán đang thấp hơn giá vốn tối thiểu
                              {!hideCostPrice ? ` (${formatVND(selectedProduct.importPrice)})` : ''}!
                            </span>
                          </div>
                        )}

                      {isQuoteMode ? (
                        <button
                          type="button"
                          onClick={handleAddSelectedProductToQuote}
                          className="w-full min-h-[44px] rounded-xl border border-amber-500/70 dark:border-[#FACC15]/60 bg-amber-50 dark:bg-yellow-500/10 hover:bg-amber-100 dark:hover:bg-yellow-500/20 text-xs font-extrabold text-amber-700 dark:text-[#FACC15] flex items-center justify-center gap-1.5 transition"
                        >
                          <Plus className="w-4 h-4" />
                          Thêm máy này vào danh sách báo giá
                        </button>
                      ) : (
                        <div className="space-y-3">
                          <div>
                            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                              Chọn Serial / IMEI giao khách (chèn tự động vào phiếu bảo hành)
                            </label>
                            {inStockSerials.length > 0 && (
                              <div className="flex flex-wrap gap-2 mb-2">
                                {inStockSerials.map((serial) => {
                                  const picked = pickedSerials.includes(serial);
                                  return (
                                    <button
                                      key={serial}
                                      type="button"
                                      onClick={() => toggleSerial(serial)}
                                      className={`min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-mono font-bold border transition ${
                                        picked
                                          ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                                          : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                                      }`}
                                    >
                                      {serial}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={extraSerialInput}
                                onChange={(e) => setExtraSerialInput(e.target.value)}
                                placeholder="Hoặc nhập thêm Serial/IMEI xuất máy..."
                                className="flex-1 min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs font-mono uppercase text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={addExtraSerial}
                                className="min-h-[42px] rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 px-3 text-xs font-bold text-zinc-900 dark:text-white whitespace-nowrap"
                              >
                                Chèn Serial
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={handleAddSelectedProductToSaleCart}
                            className="w-full min-h-[42px] rounded-xl border border-amber-500/70 dark:border-[#FACC15]/60 bg-amber-50 dark:bg-yellow-500/10 hover:bg-amber-100 dark:hover:bg-yellow-500/20 text-xs font-extrabold text-amber-700 dark:text-[#FACC15] flex items-center justify-center gap-1.5 transition"
                          >
                            <Plus className="w-4 h-4" />
                            <span>+ Thêm vào đơn (nếu bán gộp nhiều máy)</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {!isQuoteMode && saleCart.length > 0 && (
                    <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-amber-700 dark:text-[#FACC15]">
                        <span>Danh sách máy trong đơn ({saleCart.length} dòng)</span>
                        <button
                          type="button"
                          onClick={() => setSaleCart([])}
                          className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400"
                        >
                          Xóa giỏ đơn
                        </button>
                      </div>
                      {saleCart.map((it, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-zinc-900 dark:text-white truncate">{it.name}</div>
                            <div className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                              SL: {it.quantity} × {formatVND(it.unitPrice)} ={' '}
                              <strong className="text-amber-700 dark:text-[#FACC15]">
                                {formatVND(it.unitPrice * it.quantity)}
                              </strong>
                              {it.serials.length > 0 ? ` · Serial: ${it.serials.join(', ')}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setSaleCart((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="w-8 h-8 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/60 flex items-center justify-center shrink-0"
                            aria-label="Xóa sản phẩm khỏi đơn"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* Multi-item Quote List (shared between Báo giá tay & Chọn trong kho) */}
              {isQuoteMode && quoteItems.length > 0 && (
                <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-amber-700 dark:text-[#FACC15]">
                    <span>Danh sách sản phẩm báo giá ({quoteItems.length} dòng)</span>
                    <button
                      type="button"
                      onClick={() => setQuoteItems([])}
                      className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400"
                    >
                      Xóa hết
                    </button>
                  </div>
                  {quoteItems.map((it, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-2.5 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-zinc-900 dark:text-white">{it.name}</div>
                          <div className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums mt-0.5">
                            {it.warrantyMonths > 0 ? `BH ${it.warrantyMonths} tháng` : 'Không BH'} · Thành tiền:{' '}
                            <strong className="text-amber-700 dark:text-[#FACC15]">
                              {formatVND(it.unitPrice * it.quantity)}
                            </strong>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setQuoteItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="w-8 h-8 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/60 flex items-center justify-center shrink-0"
                          aria-label="Xóa dòng báo giá"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-zinc-200/80 dark:border-zinc-800/80">
                        <div className="inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900">
                          <button
                            type="button"
                            onClick={() => updateQuoteItemQty(idx, -1)}
                            className="w-8 h-8 flex items-center justify-center font-bold text-zinc-900 dark:text-white"
                          >
                            -
                          </button>
                          <span className="w-9 text-center font-bold text-amber-700 dark:text-[#FACC15] tabular-nums">
                            {it.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuoteItemQty(idx, 1)}
                            className="w-8 h-8 flex items-center justify-center font-bold text-zinc-900 dark:text-white"
                          >
                            +
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-zinc-600 dark:text-zinc-400">Đơn giá:</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={formatNumberInput(String(it.unitPrice))}
                            onChange={(e) =>
                              updateQuoteItemPrice(idx, parseVNDInput(e.target.value))
                            }
                            className="w-32 min-h-[34px] rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-right text-xs font-bold text-amber-700 dark:text-[#FACC15] tabular-nums focus:border-[#FACC15] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Accessories */}
            <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                    2. Phụ kiện đi kèm (Tự chèn vào bill)
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                    VD: Mua Tivi kèm Pad treo tường, mua Máy lạnh kèm ống đồng — chạm để chèn tự động
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIncludeAccessories((v) => !v)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap shrink-0 ${
                    includeAccessories || attachedAccessories.length > 0
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                      : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                  }`}
                >
                  {includeAccessories || attachedAccessories.length > 0 ? 'Đang chọn PK' : 'Có kèm PK'}
                </button>
              </div>

              {(includeAccessories || attachedAccessories.length > 0) && (
                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                      Mẫu phụ kiện gợi ý (bấm chọn để chèn vào đơn):
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAddPresetForm((v) => !v)}
                      className="text-[11px] font-bold text-amber-700 dark:text-[#FACC15] hover:underline whitespace-nowrap"
                    >
                      {showAddPresetForm ? 'Đóng' : '+ Thêm mẫu PK cố định'}
                    </button>
                  </div>

                  {showAddPresetForm && (
                    <div className="flex flex-col sm:flex-row gap-2 rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-2.5">
                      <input
                        type="text"
                        value={newPresetName}
                        onChange={(e) => setNewPresetName(e.target.value)}
                        placeholder="Tên mẫu phụ kiện mới..."
                        className="flex-1 min-h-[38px] rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-white"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={newPresetPriceInput}
                        onChange={(e) => setNewPresetPriceInput(formatNumberInput(e.target.value))}
                        placeholder="Giá mặc định"
                        className="w-full sm:w-32 min-h-[38px] rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-[#FACC15] tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={handleAddAccessoryPreset}
                        className="min-h-[38px] rounded-lg bg-[#FACC15] px-3 text-xs font-extrabold text-zinc-950 whitespace-nowrap"
                      >
                        Lưu mẫu
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {suggestedAccessories.map((acc) => {
                      const active = attachedAccessories.some((a) => a.name === acc.name);
                      return (
                        <div
                          key={acc.id}
                          className={`min-h-[48px] rounded-xl border px-3 py-2 flex items-center justify-between gap-2 transition ${
                            active
                              ? 'border-[#FACC15] bg-amber-50 dark:bg-yellow-500/10 text-zinc-900 dark:text-white'
                              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1C1C22] hover:border-zinc-400 dark:hover:border-zinc-600 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => togglePresetAccessory(acc)}
                            className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{acc.name}</div>
                              <div className="text-xs text-amber-700 dark:text-[#FACC15] font-bold tabular-nums">
                                +{formatVND(acc.defaultPrice)}
                              </div>
                            </div>
                            <div
                              className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                                active ? 'bg-[#FACC15] text-zinc-950' : 'border border-zinc-300 dark:border-zinc-600 bg-zinc-100 dark:bg-zinc-900'
                              }`}
                            >
                              {active && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                            </div>
                          </button>
                          {acc.isFromPreset && (
                            <button
                              type="button"
                              onClick={() => handleDeleteAccessoryPreset(acc.id)}
                              className="p-1 text-zinc-500 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                              aria-label={`Xóa mẫu ${acc.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                    <input
                      type="text"
                      value={customAccName}
                      onChange={(e) => setCustomAccName(e.target.value)}
                      placeholder="Tên phụ kiện khác (VD: Dây nguồn, Chân đế)"
                      className="flex-1 min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      value={customAccPriceInput}
                      onChange={(e) => setCustomAccPriceInput(formatNumberInput(e.target.value))}
                      placeholder="Giá phụ kiện"
                      className="w-full sm:w-36 min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-[#FACC15] placeholder:text-zinc-500 tabular-nums focus:border-[#FACC15] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomAccessory}
                      className="min-h-[42px] rounded-xl bg-[#FACC15] px-3.5 text-xs font-extrabold text-zinc-950 inline-flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Chèn bill
                    </button>
                  </div>

                  {attachedAccessories.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {attachedAccessories.map((acc, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-zinc-900 dark:text-white truncate">{acc.name}</div>
                            <div className="text-zinc-600 dark:text-zinc-400 tabular-nums">
                              Thành tiền:{' '}
                              <strong className="text-amber-700 dark:text-[#FACC15]">
                                {formatVND(acc.unitPrice * acc.quantity)}
                              </strong>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={formatNumberInput(String(acc.unitPrice))}
                              onChange={(e) =>
                                updateAccessoryPrice(idx, parseVNDInput(e.target.value))
                              }
                              aria-label="Sửa giá phụ kiện"
                              className="w-24 min-h-[30px] rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2 py-0.5 text-right text-xs font-bold text-amber-700 dark:text-[#FACC15] tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => updateAccessoryQty(idx, -1)}
                              className="w-7 h-7 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 font-bold text-zinc-900 dark:text-white"
                            >
                              -
                            </button>
                            <span className="w-5 text-center font-bold text-zinc-900 dark:text-white tabular-nums">
                              {acc.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateAccessoryQty(idx, 1)}
                              className="w-7 h-7 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 font-bold text-zinc-900 dark:text-white"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setAttachedAccessories((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="w-7 h-7 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/60 flex items-center justify-center"
                              aria-label="Xóa phụ kiện"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* Right Column */}
          <div className="lg:col-span-5 space-y-5">
            <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                  <Truck className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                  {isQuoteMode
                    ? '3. Thông tin khách & Hiệu lực báo giá'
                    : '3. Giao hàng & Thông tin khách'}
                </h2>
                {returningCustomers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerPickerQuery('');
                      setShowCustomerPicker(true);
                    }}
                    className="min-h-[36px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-[#FACC15] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Khách cũ ({returningCustomers.length})</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Tên khách hàng
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="VD: Anh Hùng"
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Số điện thoại
                  </label>
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="09xx xxx xxx"
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 tabular-nums focus:border-[#FACC15] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  <MapPin className="w-3.5 h-3.5 inline mr-1 text-zinc-600 dark:text-zinc-400" />
                  {isQuoteMode ? 'Địa chỉ dự kiến giao' : 'Địa chỉ giao hàng'}
                </label>
                <input
                  type="text"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Số nhà, đường, phường/xã (để trống nếu khách tự chở)"
                  className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Phí giao hàng
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={deliveryFeeInput}
                    onChange={(e) => setDeliveryFeeInput(formatNumberInput(e.target.value))}
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm font-semibold text-amber-700 dark:text-[#FACC15] tabular-nums focus:border-[#FACC15] focus:outline-none"
                  />
                  <div className="mt-1.5 flex gap-1.5 flex-wrap">
                    {[0, 50000, 100000, 150000].map((fee) => (
                      <button
                        key={fee}
                        type="button"
                        onClick={() =>
                          setDeliveryFeeInput(fee === 0 ? '0' : formatNumberInput(String(fee)))
                        }
                        className="rounded-lg bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 px-2 py-1 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 tabular-nums"
                      >
                        {fee === 0 ? 'Miễn phí' : `${fee / 1000}k`}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Phí lắp đặt (nếu thu hộ)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={installationFeeInput}
                    onChange={(e) => setInstallationFeeInput(formatNumberInput(e.target.value))}
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm font-semibold text-amber-700 dark:text-[#FACC15] tabular-nums focus:border-[#FACC15] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Giảm giá cho khách
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(formatNumberInput(e.target.value))}
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums focus:border-[#FACC15] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    <Clock className="w-3.5 h-3.5 inline mr-1 text-zinc-600 dark:text-zinc-400" />
                    {isQuoteMode ? 'Dự kiến giao hàng' : 'Giờ giao hàng'}
                  </label>
                  <input
                    type="datetime-local"
                    value={deliveryTime}
                    onChange={(e) => setDeliveryTime(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-900 dark:text-white tabular-nums focus:border-[#FACC15] focus:outline-none"
                  />
                </div>
              </div>

              {isQuoteMode && (
                <div className="pt-1">
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Thời hạn hiệu lực bảng báo giá
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {[1, 3, 5, 7].map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() => setQuoteValidDays(days)}
                        className={`min-h-[40px] rounded-xl text-xs font-bold border transition ${
                          quoteValidDays === days
                            ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                            : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                        }`}
                      >
                        {days} ngày
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Summary & Draft CTA */}
            <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-white">
                  <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                  <span>
                    {isQuoteMode
                      ? '4. Thông tin bảo hành & Tổng báo giá'
                      : '4. Tự động chèn bảo hành & Tổng hóa đơn'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onManageBrandWarranties}
                  className="text-[11px] font-semibold text-amber-700 dark:text-[#FACC15] hover:underline whitespace-nowrap"
                >
                  Cài đặt BH hãng
                </button>
              </div>

              {((!isQuoteMode && selectedProduct) ||
                (isQuoteMode &&
                  (quoteItems.length > 0 ||
                    (quoteInputMode === 'manual' &&
                      (customQuoteName.trim() !== '' || manualQuoteUnitPrice > 0)) ||
                    (quoteInputMode === 'inventory' && selectedProduct)))) && (
                <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3 text-xs text-zinc-700 dark:text-zinc-300 space-y-1.5">
                  {isQuoteMode && quoteItems.length > 0 ? (
                    <div>
                      Đang báo giá: <strong className="text-zinc-900 dark:text-white">{quoteItems.length} dòng sản phẩm</strong>{' '}
                      (Tổng {mainCount} chiếc)
                    </div>
                  ) : isQuoteMode && quoteInputMode === 'manual' ? (
                    <>
                      <div>
                        Báo giá tay:{' '}
                        <strong className="text-zinc-900 dark:text-white">
                          {customQuoteName.trim() || 'Chưa nhập tên máy'}
                        </strong>
                      </div>
                      <div className="tabular-nums">
                        Số lượng: <strong className="text-amber-700 dark:text-[#FACC15]">{customQuoteQuantity}</strong> · Bảo hành:{' '}
                        <strong className="text-amber-700 dark:text-[#FACC15]">
                          {customQuoteWarrantyMonths > 0
                            ? `${customQuoteWarrantyMonths} tháng`
                            : 'Không BH'}
                        </strong>
                      </div>
                    </>
                  ) : (
                    selectedProduct && (
                      <>
                        <div>
                          Sản phẩm: <strong className="text-zinc-900 dark:text-white">{selectedProduct.model}</strong>
                        </div>
                        <div className="tabular-nums">
                          Thời hạn bảo hành:{' '}
                          <strong className="text-amber-700 dark:text-[#FACC15]">{selectedProduct.warrantyMonths} tháng</strong>{' '}
                          {!isQuoteMode &&
                            `(Từ ${formatDateVN(todayISO)} đến ${addMonthsToDateVN(
                              todayISO,
                              selectedProduct.warrantyMonths
                            )})`}
                        </div>
                        {!isQuoteMode && (
                          <div className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                            Serial/IMEI:{' '}
                            {pickedSerials.length > 0 ? pickedSerials.join(', ') : 'Chưa gắn Serial'}
                          </div>
                        )}
                      </>
                    )
                  )}

                  <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                        Chèn bảo hành hãng cuối bill:
                      </span>
                      <select
                        value={selectedBrandPolicyId}
                        onChange={(e) => setSelectedBrandPolicyId(e.target.value)}
                        className="rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2 py-1 text-[11px] font-semibold text-amber-700 dark:text-[#FACC15] focus:outline-none"
                      >
                        <option value="auto">Tự động nhận diện hãng</option>
                        {brandWarranties.map((bw) => (
                          <option key={bw.id} value={bw.id}>
                            Hãng {bw.brandName} ({bw.hotline})
                          </option>
                        ))}
                        <option value="none">Không chèn thêm</option>
                      </select>
                    </div>
                    {matchedBrandPolicies.length > 0 ? (
                      <div className="space-y-1">
                        {matchedBrandPolicies.map((bw) => (
                          <div key={bw.id} className="text-[11px] text-amber-800 dark:text-yellow-200 leading-relaxed">
                            • <strong>Hotline {bw.brandName}:</strong> {bw.hotline} ·{' '}
                            {bw.warrantyType === 'electronic'
                              ? 'Bảo hành điện tử'
                              : `Tại: ${bw.warrantyAddress}`}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-zinc-500">
                        Chưa khớp tên hãng trong mục Bảo hành hãng (bạn có thể chọn thủ công ở trên).
                      </div>
                    )}
                  </div>

                  {hasAirConditionerInCurrentOrder && (
                    <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-amber-700 dark:text-[#FACC15]">
                          Lưu ý lắp đặt máy lạnh &amp; Thợ CTV:
                        </span>
                        {onManageInstallers && (
                          <button
                            type="button"
                            onClick={onManageInstallers}
                            className="text-[11px] font-semibold text-amber-700 dark:text-[#FACC15] hover:underline whitespace-nowrap"
                          >
                            Quản lý thợ CTV
                          </button>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-700 dark:text-zinc-300 leading-relaxed">
                        Bill máy lạnh sẽ tự động in dòng: &ldquo;Máy chưa bao gồm công lắp đặt và vật tư phát sinh, nếu có nhu cầu lắp đặt liên hệ thợ cộng tác viên&rdquo;.
                      </div>
                      <select
                        value={selectedInstallerId}
                        onChange={(e) => setSelectedInstallerId(e.target.value)}
                        aria-label="Chọn thợ cộng tác viên lắp đặt in trên bill"
                        className="w-full min-h-[36px] rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-[11px] font-semibold text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                      >
                        <option value="auto">
                          Tự động hiện thợ CTV mặc định ({activeInstallers.filter((t) => t.isDefaultOnBill !== false).length || activeInstallers.length} người)
                        </option>
                        {installerTechnicians.map((tech) => (
                          <option key={tech.id} value={tech.id}>
                            {tech.name} · {tech.phone}
                            {tech.area ? ` (${tech.area})` : ''}
                          </option>
                        ))}
                        <option value="none">Chỉ hiện dòng lưu ý (không kèm SĐT CTV)</option>
                      </select>
                      {resolvedInstallersForBill.length > 0 && (
                        <div className="space-y-0.5">
                          {resolvedInstallersForBill.map((tech) => (
                            <div key={tech.id} className="text-[11px] text-emerald-700 dark:text-emerald-300 tabular-nums">
                              • {tech.name} — {tech.phone}
                              {tech.area ? ` (${tech.area})` : ''}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  {isQuoteMode ? 'Ghi chú in trên bảng báo giá' : 'Ghi chú bảo hành in trên bill'}
                </label>
                <textarea
                  rows={2}
                  value={warrantyNote}
                  onChange={(e) => setWarrantyNote(e.target.value)}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              {!isQuoteMode && (
                <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3 space-y-2.5">
                  <div className="text-xs font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                    <span>Phương thức thanh toán &amp; Công nợ</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPaymentMode('full_cash')}
                      className={`min-h-[36px] rounded-lg text-[11px] font-bold border transition ${
                        paymentMode === 'full_cash'
                          ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                          : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                      }`}
                    >
                      Đủ Tiền mặt
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMode('full_transfer')}
                      className={`min-h-[36px] rounded-lg text-[11px] font-bold border transition ${
                        paymentMode === 'full_transfer'
                          ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                          : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                      }`}
                    >
                      Đủ Chuyển khoản
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMode('split')}
                      className={`min-h-[36px] rounded-lg text-[11px] font-bold border transition ${
                        paymentMode === 'split'
                          ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                          : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                      }`}
                    >
                      Trả góp / Nợ / Chia
                    </button>
                  </div>
                  {paymentMode === 'split' && (
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] text-zinc-600 dark:text-zinc-400 mb-0.5">Tiền mặt</label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={cashPaidInput}
                            onChange={(e) => setCashPaidInput(formatNumberInput(e.target.value))}
                            placeholder="0"
                            className="w-full min-h-[36px] rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2 py-1 text-xs font-bold text-zinc-900 dark:text-white tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-600 dark:text-zinc-400 mb-0.5">Chuyển khoản</label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={transferPaidInput}
                            onChange={(e) => setTransferPaidInput(formatNumberInput(e.target.value))}
                            placeholder="0"
                            className="w-full min-h-[36px] rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2 py-1 text-xs font-bold text-amber-700 dark:text-[#FACC15] tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-600 dark:text-zinc-400 mb-0.5">Quẹt thẻ</label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={cardPaidInput}
                            onChange={(e) => setCardPaidInput(formatNumberInput(e.target.value))}
                            placeholder="0"
                            className="w-full min-h-[36px] rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2 py-1 text-xs font-bold text-zinc-900 dark:text-white tabular-nums"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-zinc-600 dark:text-zinc-400">
                          Đã trả: <strong className="text-zinc-900 dark:text-white">{formatVND(computedPaidAmount)}</strong>
                        </span>
                        <span className={computedDebtAmount > 0 ? 'text-red-600 dark:text-red-400 font-bold' : 'text-emerald-700 dark:text-emerald-400 font-bold'}>
                          {computedDebtAmount > 0 ? `Còn nợ: ${formatVND(computedDebtAmount)}` : 'Đã thanh toán đủ'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5 text-sm">
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>Tiền máy ({mainCount} chiếc)</span>
                  <span className="font-semibold text-zinc-900 dark:text-white tabular-nums">{formatVND(mainSubtotal)}</span>
                </div>
                {accessorySubtotal > 0 && (
                  <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                    <span>Phụ kiện ({attachedAccessories.length} món)</span>
                    <span className="font-semibold text-zinc-900 dark:text-white tabular-nums">
                      {formatVND(accessorySubtotal)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>Phí giao hàng</span>
                  <span className="font-semibold text-zinc-900 dark:text-white tabular-nums">
                    {deliveryFee > 0 ? formatVND(deliveryFee) : 'Miễn phí'}
                  </span>
                </div>
                {installationFee > 0 && (
                  <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                    <span>Phí lắp đặt</span>
                    <span className="font-semibold text-zinc-900 dark:text-white tabular-nums">
                      {formatVND(installationFee)}
                    </span>
                  </div>
                )}
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Giảm giá</span>
                    <span className="font-semibold tabular-nums">-{formatVND(discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-zinc-200 dark:border-zinc-800 text-base font-extrabold text-zinc-900 dark:text-white">
                  <span>{isQuoteMode ? 'TỔNG BÁO GIÁ' : 'TỔNG CỘNG'}</span>
                  <span className="tabular-nums text-amber-700 dark:text-[#FACC15]">{formatVND(totalAmount)}</span>
                </div>
              </div>

              {!isQuoteMode && !hideCostPrice && (
                <div className="rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-amber-700 dark:text-[#FACC15] flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5 shrink-0" />
                      <span>Điền lãi từ hóa đơn (Lưu nội bộ, không in ra bill)</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleSuggestInvoiceProfit}
                      className="rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] px-2.5 py-1 text-[11px] font-bold text-zinc-800 dark:text-zinc-200 tabular-nums"
                    >
                      Tạm tính: {formatVND(suggestedInvoiceProfit)}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                        Tiền lãi hóa đơn (VNĐ)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={invoiceProfitInput}
                        onChange={(e) => setInvoiceProfitInput(formatSignedNumberInput(e.target.value))}
                        placeholder="Để trống nếu check sau..."
                        className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-sm font-extrabold text-amber-700 dark:text-[#FACC15] placeholder:text-zinc-500 tabular-nums focus:border-[#FACC15] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                        Ghi chú lãi (VD: trừ ship, hoa hồng)
                      </label>
                      <input
                        type="text"
                        value={invoiceProfitNote}
                        onChange={(e) => setInvoiceProfitNote(e.target.value)}
                        placeholder="Tùy chọn..."
                        className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {formError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-200">
                  {formError}
                </div>
              )}

              <button
                type="button"
                onClick={handleOpenDraftPreview}
                className="w-full min-h-[52px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-zinc-950 text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition"
              >
                <FileText className="w-4 h-4" />
                <span>
                  {isQuoteMode
                    ? 'Xem & In Bảng Báo Giá Tạm (PDF / WiFi)'
                    : 'Xem Bản In Nháp (PDF / Máy In WiFi)'}
                </span>
              </button>
            </section>
          </div>
        </div>
      )}

      {showCustomerPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
            <div className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                  Chọn khách hàng đã mua ({returningCustomers.length})
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                  Chạm để điền nhanh tên, số điện thoại &amp; địa chỉ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomerPicker(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                aria-label="Đóng danh sách khách cũ"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 border-b border-zinc-200 dark:border-zinc-800">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={customerPickerQuery}
                  onChange={(e) => setCustomerPickerQuery(e.target.value)}
                  placeholder="Tìm theo tên, SĐT hoặc địa chỉ khách..."
                  className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 pl-9 pr-3 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
              {filteredReturningCustomers.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-600 dark:text-zinc-400">
                  Không tìm thấy khách hàng phù hợp.
                </div>
              ) : (
                filteredReturningCustomers.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => {
                      setCustomerName(c.name === 'Khách lẻ' ? '' : c.name);
                      setCustomerPhone(c.phone);
                      setDeliveryAddress(c.address);
                      setShowCustomerPicker(false);
                    }}
                    className="w-full text-left rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 hover:border-[#FACC15] p-3 flex items-center justify-between gap-3 transition min-h-[56px]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                        {c.name} {c.phone ? `· ${c.phone}` : ''}
                      </div>
                      <div className="text-xs text-zinc-600 dark:text-zinc-400 truncate mt-0.5">
                        {c.address || 'Nhận tại cửa hàng'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-extrabold text-amber-700 dark:text-[#FACC15] tabular-nums">
                        Đã mua {c.purchaseCount} lần
                      </div>
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                        {formatVND(c.totalSpent)}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>

            {onOpenCustomerDatabase && (
              <div className="px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-[#09090B] flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setShowCustomerPicker(false);
                    onOpenCustomerDatabase();
                  }}
                  className="min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] px-3.5 py-1.5 text-xs font-bold text-amber-700 dark:text-[#FACC15]"
                >
                  Mở toàn bộ Database Khách hàng
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {draftInvoice && (
        <InvoiceDraftModal
          invoice={draftInvoice}
          ownerName={settings.ownerName}
          settings={settings}
          installerTechnicians={installerTechnicians}
          hideCostPrice={hideCostPrice}
          isAlreadySaved={draftIsAlreadySaved}
          onUpdateSettings={onUpdateSettings}
          onClose={() => setDraftInvoice(null)}
          onConfirmSale={draftIsAlreadySaved ? undefined : handleConfirmAndSave}
          onSaveProfit={async (profit, note, isSavedNow) => {
            const updated: SaleInvoice = {
              ...draftInvoice,
              manualProfitCheck: profit,
              profitCheckNote: note || draftInvoice.profitCheckNote,
              profitVerified: true,
              profitVerifiedAt: new Date().toISOString(),
            };
            setDraftInvoice(updated);
            setInvoiceProfitInput(formatSignedNumberInput(String(Math.round(profit))));
            if (note) setInvoiceProfitNote(note);
            if (isSavedNow && onUpdateSavedInvoiceProfit) {
              await onUpdateSavedInvoiceProfit(
                updated,
                `Điền lãi hóa đơn: ${formatVND(profit)}${note ? ` (${note})` : ''}`
              );
            }
          }}
        />
      )}
    </div>
  );
};
