import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  AccessoryPreset,
  PaymentMethodType,
  ProductItem,
  SaleInvoice,
  SaleInvoiceItem,
} from '../types/inventory';
import {
  formatDateTimeVN,
  formatNumberInput,
  formatSignedNumberInput,
  formatVND,
  normalizeVietnameseText,
  parseSignedVNDInput,
  parseVNDInput,
} from '../utils/format';

interface EditInvoiceModalProps {
  invoice: SaleInvoice;
  products: ProductItem[];
  accessoryPresets: AccessoryPreset[];
  hideCostPrice?: boolean;
  onSaveUpdatedInvoice: (updated: SaleInvoice, editNote?: string) => Promise<void>;
  onCancelInvoice: (invoice: SaleInvoice, reason: string) => Promise<void>;
  onClose: () => void;
  onSaveAndPreviewPdf?: (updated: SaleInvoice) => void;
}

export const EditInvoiceModal: React.FC<EditInvoiceModalProps> = ({
  invoice,
  products,
  accessoryPresets,
  hideCostPrice = false,
  onSaveUpdatedInvoice,
  onCancelInvoice,
  onClose,
  onSaveAndPreviewPdf,
}) => {
  const [customerName, setCustomerName] = useState(invoice.customerName);
  const [customerPhone, setCustomerPhone] = useState(invoice.customerPhone);
  const [deliveryAddress, setDeliveryAddress] = useState(invoice.deliveryAddress);
  const [deliveryTime, setDeliveryTime] = useState(invoice.deliveryTime);
  const [deliveryFeeInput, setDeliveryFeeInput] = useState(
    formatNumberInput(String(invoice.deliveryFee || 0))
  );
  const [installationFeeInput, setInstallationFeeInput] = useState(
    formatNumberInput(String(invoice.installationFee || 0))
  );
  const [discountInput, setDiscountInput] = useState(
    formatNumberInput(String(invoice.discountAmount || 0))
  );
  const [warrantyNote, setWarrantyNote] = useState(invoice.warrantyNote || '');
  const [items, setItems] = useState<SaleInvoiceItem[]>(
    invoice.items.map((it) => ({ ...it, serials: [...it.serials] }))
  );

  // Payment breakdown
  const initialCash =
    invoice.paymentMethods?.find((p) => p.method === 'cash')?.amount ??
    (invoice.paymentMethods?.length ? 0 : invoice.paidAmount ?? invoice.totalAmount);
  const initialTransfer =
    invoice.paymentMethods?.find((p) => p.method === 'transfer')?.amount ?? 0;
  const initialCard =
    invoice.paymentMethods?.find((p) => p.method === 'card')?.amount ?? 0;

  const [cashInput, setCashInput] = useState(formatNumberInput(String(initialCash)));
  const [transferInput, setTransferInput] = useState(formatNumberInput(String(initialTransfer)));
  const [cardInput, setCardInput] = useState(formatNumberInput(String(initialCard)));

  const [editNote, setEditNote] = useState('');
  const [manualProfitInput, setManualProfitInput] = useState(
    typeof invoice.manualProfitCheck === 'number'
      ? formatSignedNumberInput(String(Math.round(invoice.manualProfitCheck)))
      : ''
  );
  const [profitCheckNote, setProfitCheckNote] = useState(invoice.profitCheckNote || '');
  const [productPickerQuery, setProductPickerQuery] = useState('');
  const [showAddProductPanel, setShowAddProductPanel] = useState(false);

  // Add/update accessory inside invoice
  const [customAccName, setCustomAccName] = useState('');
  const [customAccPriceInput, setCustomAccPriceInput] = useState('');

  // Cancel invoice section
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const deliveryFee = parseVNDInput(deliveryFeeInput);
  const installationFee = parseVNDInput(installationFeeInput);
  const discountAmount = parseVNDInput(discountInput);

  const subtotal = useMemo(
    () => items.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0),
    [items]
  );

  const totalAmount = Math.max(0, subtotal + deliveryFee + installationFee - discountAmount);

  const cashAmt = parseVNDInput(cashInput);
  const transferAmt = parseVNDInput(transferInput);
  const cardAmt = parseVNDInput(cardInput);
  const paidAmount = cashAmt + transferAmt + cardAmt;
  const debtAmount = Math.max(0, totalAmount - paidAmount);

  const selectableProducts = useMemo(() => {
    const q = normalizeVietnameseText(productPickerQuery.trim());
    return products.filter((p) => {
      if (p.assetType !== 'hang_hoa' && p.assetType !== 'hang_doi_tac') return false;
      if (!q) return true;
      return normalizeVietnameseText(
        `${p.category} ${p.model} ${p.supplier} ${p.partnerName || ''}`
      ).includes(q);
    });
  }, [products, productPickerQuery]);

  const handleAddProductFromStock = (p: ProductItem) => {
    const firstAvailableSerial = p.serials.find((s) => s.status === 'in_stock')?.serial;
    setItems((prev) => [
      ...prev,
      {
        productId: p.id,
        name: `${p.category} ${p.model}`,
        category: p.category,
        model: p.model,
        quantity: 1,
        unitPrice: p.intendedPrice,
        serials: firstAvailableSerial ? [firstAvailableSerial] : [],
        warrantyMonths: p.warrantyMonths,
        condition: p.condition,
        importDate: p.importDate,
        supplier: p.supplier,
        importPrice: p.importPrice,
        importBillCode: p.importBillCode,
        importBillPhotos: p.importBillPhotos,
        isAccessory: false,
      },
    ]);
    setShowAddProductPanel(false);
    setProductPickerQuery('');
  };

  const handleToggleAccessoryPreset = (acc: AccessoryPreset) => {
    setItems((prev) => {
      const idx = prev.findIndex((it) => it.isAccessory && it.name === acc.name);
      if (idx >= 0) {
        return prev.filter((_, i) => i !== idx);
      }
      return [
        ...prev,
        {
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
    setItems((prev) => [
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

  const updateItemField = <K extends keyof SaleInvoiceItem>(
    idx: number,
    key: K,
    value: SaleInvoiceItem[K]
  ) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [key]: value } : it)));
  };

  const getAvailableSerialPoolForItem = (item: SaleInvoiceItem): string[] => {
    const prod = item.productId ? products.find((p) => p.id === item.productId) : undefined;
    const set = new Set<string>(item.serials);
    if (prod) {
      prod.serials
        .filter((s) => s.status === 'in_stock' || s.invoiceCode === invoice.invoiceCode)
        .forEach((s) => set.add(s.serial));
    }
    return Array.from(set);
  };

  const toggleItemSerial = (idx: number, serial: string) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const exists = it.serials.includes(serial);
        const nextSerials = exists
          ? it.serials.filter((s) => s !== serial)
          : [...it.serials, serial].slice(0, it.quantity);
        return { ...it, serials: nextSerials };
      })
    );
  };

  const buildUpdatedInvoice = (): SaleInvoice => {
    const paymentMethods: Array<{ method: PaymentMethodType; amount: number }> = [];
    if (cashAmt > 0) paymentMethods.push({ method: 'cash', amount: cashAmt });
    if (transferAmt > 0) paymentMethods.push({ method: 'transfer', amount: transferAmt });
    if (cardAmt > 0) paymentMethods.push({ method: 'card', amount: cardAmt });

    const parsedManualProfit = !hideCostPrice ? parseSignedVNDInput(manualProfitInput) : null;

    return {
      ...invoice,
      customerName: customerName.trim() || 'Khách lẻ',
      customerPhone: customerPhone.trim(),
      deliveryAddress: deliveryAddress.trim(),
      deliveryTime,
      deliveryFee,
      installationFee,
      discountAmount,
      items,
      subtotal,
      totalAmount,
      paymentMethods,
      paidAmount,
      debtAmount,
      warrantyNote: warrantyNote.trim(),
      ...(parsedManualProfit !== null
        ? {
            manualProfitCheck: parsedManualProfit,
            profitCheckNote: profitCheckNote.trim() || undefined,
            profitVerified: true,
            profitVerifiedAt: new Date().toISOString(),
          }
        : {}),
    };
  };

  const handleSave = async (previewAfter: boolean) => {
    setErrorMsg('');
    if (items.length === 0) {
      setErrorMsg('Hóa đơn phải có ít nhất 1 sản phẩm hoặc phụ kiện. Nếu muốn hủy đơn, dùng nút Hủy đơn.');
      return;
    }
    setSubmitting(true);
    try {
      const updated = buildUpdatedInvoice();
      await onSaveUpdatedInvoice(
        updated,
        editNote.trim() || 'Cập nhật thông tin hóa đơn / sản phẩm / phụ kiện'
      );
      if (previewAfter && onSaveAndPreviewPdf) {
        onSaveAndPreviewPdf(updated);
      } else {
        onClose();
      }
    } catch {
      setErrorMsg('Không thể lưu thay đổi hóa đơn. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCancelOrder = async () => {
    if (!cancelReason.trim()) {
      setErrorMsg('Vui lòng nhập lý do hủy đơn hàng để lưu lịch sử.');
      return;
    }
    setSubmitting(true);
    try {
      await onCancelInvoice(invoice, cancelReason.trim());
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
      <div className="w-full max-w-3xl max-h-[94vh] bg-white dark:bg-[#141418] rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-zinc-900 dark:text-white truncate">
              Sửa Hóa Đơn · <span className="text-amber-700 dark:text-[#FACC15] font-mono">{invoice.invoiceCode}</span>
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
              Cập nhật sản phẩm, phụ kiện, giá bán, serial &amp; tự động cân bằng tồn kho
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {invoice.status === 'cancelled' && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-200">
              <strong>Đơn hàng này đã bị hủy:</strong> {invoice.cancelReason || 'Không rõ lý do'}
            </div>
          )}

          {/* Customer Info */}
          <section className="space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wide text-amber-700 dark:text-[#FACC15]">
              1. Thông tin khách hàng &amp; Giao hàng
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Tên khách hàng</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Số điện thoại</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Địa chỉ giao hàng</label>
                <input
                  type="text"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Giờ giao hàng</label>
                <input
                  type="datetime-local"
                  value={deliveryTime}
                  onChange={(e) => setDeliveryTime(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs text-zinc-900 dark:text-white tabular-nums"
                />
              </div>
            </div>
          </section>

          {/* Items & Serials */}
          <section className="space-y-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wide text-amber-700 dark:text-[#FACC15]">
                2. Sản phẩm &amp; Phụ kiện trong đơn ({items.length} dòng)
              </h4>
              <button
                type="button"
                onClick={() => setShowAddProductPanel((v) => !v)}
                className="min-h-[36px] rounded-xl bg-[#FACC15] px-3 py-1 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm máy từ kho</span>
              </button>
            </div>

            {showAddProductPanel && (
              <div className="rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 p-3 space-y-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productPickerQuery}
                    onChange={(e) => setProductPickerQuery(e.target.value)}
                    placeholder="Tìm máy để thêm vào hóa đơn..."
                    className="w-full min-h-[38px] rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 pl-9 pr-3 text-xs text-zinc-900 dark:text-white"
                  />
                </div>
                <div className="max-h-44 overflow-y-auto space-y-1.5">
                  {selectableProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleAddProductFromStock(p)}
                      className="w-full text-left rounded-lg bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] border border-zinc-200 dark:border-zinc-800 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-zinc-900 dark:text-white truncate">
                          {p.category} {p.model}
                        </div>
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                          Tồn: {p.quantity} · BH {p.warrantyMonths}T
                          {p.assetType === 'hang_doi_tac'
                            ? ` · Hàng đối tác: ${p.partnerName || p.supplier}`
                            : ''}
                        </div>
                      </div>
                      <span className="font-extrabold text-amber-700 dark:text-[#FACC15] tabular-nums shrink-0">
                        {formatVND(p.intendedPrice)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              {items.map((item, idx) => {
                const serialPool = !item.isAccessory ? getAvailableSerialPoolForItem(item) : [];
                const isBelowCost =
                  !hideCostPrice &&
                  !item.isAccessory &&
                  typeof item.importPrice === 'number' &&
                  item.importPrice > 0 &&
                  item.unitPrice < item.importPrice;

                return (
                  <div
                    key={idx}
                    className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => updateItemField(idx, 'name', e.target.value)}
                          className="w-full rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1.5 text-xs font-bold text-zinc-900 dark:text-white"
                        />
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-1">
                          {item.isAccessory ? 'Phụ kiện đi kèm' : `Sản phẩm · BH ${item.warrantyMonths} tháng`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="w-8 h-8 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/60 flex items-center justify-center shrink-0"
                        aria-label="Xóa dòng"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 items-center">
                      <div>
                        <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-0.5">Số lượng</label>
                        <div className="inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418]">
                          <button
                            type="button"
                            onClick={() =>
                              updateItemField(idx, 'quantity', Math.max(1, item.quantity - 1))
                            }
                            className="w-8 h-8 font-bold text-zinc-900 dark:text-white"
                          >
                            -
                          </button>
                          <span className="w-8 text-center text-xs font-bold text-amber-700 dark:text-[#FACC15] tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateItemField(idx, 'quantity', item.quantity + 1)}
                            className="w-8 h-8 font-bold text-zinc-900 dark:text-white"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-0.5">Đơn giá (VNĐ)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={formatNumberInput(String(item.unitPrice))}
                          onChange={(e) =>
                            updateItemField(idx, 'unitPrice', parseVNDInput(e.target.value))
                          }
                          className="w-full min-h-[34px] rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-[#FACC15] tabular-nums"
                        />
                      </div>

                      <div className="col-span-2 sm:col-span-1 text-right">
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400">Thành tiền</div>
                        <div className="text-xs font-extrabold text-zinc-900 dark:text-white tabular-nums">
                          {formatVND(item.unitPrice * item.quantity)}
                        </div>
                      </div>
                    </div>

                    {isBelowCost && (
                      <div className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Lưu ý: Giá bán đang thấp hơn giá vốn nhập ({formatVND(item.importPrice || 0)})
                        </span>
                      </div>
                    )}

                    {!item.isAccessory && (
                      <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
                        <div className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                          Serial/IMEI xuất giao:
                        </div>
                        {serialPool.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {serialPool.map((ser) => {
                              const picked = item.serials.includes(ser);
                              return (
                                <button
                                  key={ser}
                                  type="button"
                                  onClick={() => toggleItemSerial(idx, ser)}
                                  className={`rounded-lg px-2 py-1 text-[11px] font-mono font-bold border ${
                                    picked
                                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                                      : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                                  }`}
                                >
                                  {ser}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <input
                          type="text"
                          value={item.serials.join(', ')}
                          onChange={(e) =>
                            updateItemField(
                              idx,
                              'serials',
                              e.target.value
                                .split(',')
                                .map((s) => s.trim().toUpperCase())
                                .filter(Boolean)
                            )
                          }
                          placeholder="Hoặc gõ Serial cách nhau dấu phẩy..."
                          className="w-full min-h-[34px] rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-[11px] font-mono uppercase text-zinc-900 dark:text-white"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Quick Accessories Add/Remove */}
            <div className="rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-3 space-y-2.5">
              <div className="text-xs font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                <span>Thêm / Bớt phụ kiện giao kèm</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {accessoryPresets.map((acc) => {
                  const active = items.some((it) => it.isAccessory && it.name === acc.name);
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => handleToggleAccessoryPreset(acc)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold border transition ${
                        active
                          ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                          : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {acc.name} ({formatVND(acc.defaultPrice)})
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={customAccName}
                  onChange={(e) => setCustomAccName(e.target.value)}
                  placeholder="Tên phụ kiện khác..."
                  className="flex-1 min-h-[38px] rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-900 dark:text-white"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  value={customAccPriceInput}
                  onChange={(e) => setCustomAccPriceInput(formatNumberInput(e.target.value))}
                  placeholder="Giá PK"
                  className="w-full sm:w-32 min-h-[38px] rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-[#FACC15] tabular-nums"
                />
                <button
                  type="button"
                  onClick={handleAddCustomAccessory}
                  className="min-h-[38px] rounded-lg bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 px-3 text-xs font-bold text-zinc-900 dark:text-white whitespace-nowrap"
                >
                  + Thêm PK
                </button>
              </div>
            </div>
          </section>

          {/* Fees, Discount & Multi-Method Payments */}
          <section className="space-y-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <h4 className="text-xs font-extrabold uppercase tracking-wide text-amber-700 dark:text-[#FACC15]">
              3. Phí giao / Lắp đặt, Giảm giá &amp; Thanh toán
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Phí giao hàng</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={deliveryFeeInput}
                  onChange={(e) => setDeliveryFeeInput(formatNumberInput(e.target.value))}
                  className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-sm font-bold text-zinc-900 dark:text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Phí lắp đặt</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={installationFeeInput}
                  onChange={(e) => setInstallationFeeInput(formatNumberInput(e.target.value))}
                  className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-sm font-bold text-zinc-900 dark:text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Giảm giá cho khách</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(formatNumberInput(e.target.value))}
                  className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-sm font-bold text-amber-700 dark:text-amber-300 tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Tiền mặt (VNĐ)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={cashInput}
                  onChange={(e) => setCashInput(formatNumberInput(e.target.value))}
                  className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Chuyển khoản (VNĐ)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={transferInput}
                  onChange={(e) => setTransferInput(formatNumberInput(e.target.value))}
                  className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Quẹt thẻ (VNĐ)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={cardInput}
                  onChange={(e) => setCardInput(formatNumberInput(e.target.value))}
                  className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white tabular-nums"
                />
              </div>
            </div>

            <div className="rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-3 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
              <div>
                Tổng mới: <strong className="text-sm text-amber-700 dark:text-[#FACC15]">{formatVND(totalAmount)}</strong>
              </div>
              <div>
                Đã thanh toán: <strong className="text-emerald-700 dark:text-emerald-300">{formatVND(paidAmount)}</strong>
              </div>
              <div>
                Còn nợ:{' '}
                <strong className={debtAmount > 0 ? 'text-red-600 dark:text-red-400' : 'text-zinc-700 dark:text-zinc-300'}>
                  {formatVND(debtAmount)}
                </strong>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Ghi chú bảo hành in bill</label>
              <textarea
                rows={2}
                value={warrantyNote}
                onChange={(e) => setWarrantyNote(e.target.value)}
                className="w-full rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs text-zinc-900 dark:text-white"
              />
            </div>

            {!hideCostPrice && invoice.status !== 'cancelled' && (
              <div className="rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-700 dark:text-[#FACC15]">
                    Lãi từ hóa đơn (Nội bộ, không in ra bill khách)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const costGoods = items.reduce((sum, it) => {
                        const importP =
                          typeof it.importPrice === 'number' && it.importPrice > 0
                            ? it.importPrice
                            : products.find((p) => p.id === it.productId)?.importPrice || 0;
                        return sum + importP * it.quantity;
                      }, 0);
                      const est = Math.round(totalAmount - costGoods - deliveryFee);
                      setManualProfitInput(formatSignedNumberInput(String(est)));
                    }}
                    className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-2.5 py-1 text-[11px] font-bold text-zinc-800 dark:text-zinc-200"
                  >
                    Tạm tính theo tổng mới
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={manualProfitInput}
                    onChange={(e) => setManualProfitInput(formatSignedNumberInput(e.target.value))}
                    placeholder="Nhập tiền lãi (VNĐ)..."
                    className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-sm font-extrabold text-amber-700 dark:text-[#FACC15] tabular-nums"
                  />
                  <input
                    type="text"
                    value={profitCheckNote}
                    onChange={(e) => setProfitCheckNote(e.target.value)}
                    placeholder="Ghi chú lãi (VD: trừ ship, giảm khách)..."
                    className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Ghi chú lịch sử chỉnh sửa (lưu nội bộ)
              </label>
              <input
                type="text"
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                placeholder="VD: Khách thêm pad treo tường / Đổi serial giao thực tế..."
                className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-900 dark:text-white"
              />
            </div>

            {invoice.editHistory && invoice.editHistory.length > 0 && (
              <div className="rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-3 space-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                <div className="font-bold text-zinc-700 dark:text-zinc-300">Lịch sử đã sửa ({invoice.editHistory.length} lần):</div>
                {invoice.editHistory.slice(0, 5).map((h, i) => (
                  <div key={i} className="tabular-nums">
                    • {formatDateTimeVN(h.editedAt)} ({h.actorName || 'Quản lý'}): {h.note}
                  </div>
                ))}
              </div>
            )}
          </section>

          {errorMsg && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-200">
              {errorMsg}
            </div>
          )}

          {showCancelConfirm && invoice.status !== 'cancelled' && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-red-700 dark:text-red-200">
                Hủy đơn hàng (Không xóa vĩnh viễn — hoàn trả tồn kho &amp; Serial về trạng thái Còn hàng)
              </div>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Nhập lý do hủy đơn bắt buộc (VD: Khách đổi ý / Lên nhầm đơn)..."
                className="w-full min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-zinc-900 dark:text-white"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmCancelOrder}
                  disabled={submitting}
                  className="min-h-[38px] rounded-xl bg-red-600 hover:bg-red-500 px-3.5 text-xs font-bold text-white"
                >
                  Xác nhận hủy đơn
                </button>
                <button
                  type="button"
                  onClick={() => setShowCancelConfirm(false)}
                  className="min-h-[38px] rounded-xl bg-zinc-200 dark:bg-zinc-800 px-3 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  Quay lại
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-[#09090B] flex flex-wrap items-center justify-between gap-2 shrink-0">
          {invoice.status !== 'cancelled' ? (
            <button
              type="button"
              onClick={() => setShowCancelConfirm((v) => !v)}
              className="min-h-[42px] rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs font-bold text-red-700 dark:text-red-300 inline-flex items-center gap-1.5"
            >
              <Ban className="w-3.5 h-3.5" />
              <span>Hủy đơn có lý do</span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={submitting}
              className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-4 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Check className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
              <span>Lưu cập nhật</span>
            </button>
            {onSaveAndPreviewPdf && (
              <button
                type="button"
                onClick={() => handleSave(true)}
                disabled={submitting}
                className="min-h-[44px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <span>Lưu &amp; In lại PDF</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
