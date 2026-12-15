import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  FileText,
  MapPin,
  Phone,
  Search,
  ShoppingBag,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { getCustomerOverrides, saveCustomerOverrides } from '../db/storage';
import {
  CustomerOverrideRecord,
  ProductItem,
  SaleInvoice,
  SaleInvoiceItem,
  getProductConditionLabel,
} from '../types/inventory';
import {
  addMonthsToDateVN,
  formatDateVN,
  formatVND,
  normalizeVietnameseText,
} from '../utils/format';

export interface CustomerAggregate {
  key: string;
  name: string;
  phone: string;
  address: string;
  purchaseCount: number;
  totalSpent: number;
  totalProductUnits: number;
  lastPurchaseAt: string;
  firstPurchaseAt: string;
  invoices: SaleInvoice[];
}

interface CustomerDatabaseViewProps {
  invoices: SaleInvoice[];
  products?: ProductItem[];
  onPreviewInvoice: (invoice: SaleInvoice) => void;
  onEditInvoice?: (invoice: SaleInvoice) => void;
  onSelectCustomerForSale?: (customer: {
    name: string;
    phone: string;
    address: string;
  }) => void;
}

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function aggregateCustomersFromInvoices(invoices: SaleInvoice[]): CustomerAggregate[] {
  const realSales = invoices
    .filter((inv) => inv.documentType !== 'quote')
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const map = new Map<string, CustomerAggregate>();

  for (const inv of realSales) {
    const cleanName = (inv.customerName || 'Khách lẻ').trim();
    const cleanPhone = (inv.customerPhone || '').trim();
    const phoneDigits = normalizePhoneDigits(cleanPhone);
    const key = phoneDigits
      ? `phone:${phoneDigits}`
      : `name:${cleanName.toLowerCase() || 'khach_le'}`;

    const isCancelled = inv.status === 'cancelled';
    const units = isCancelled
      ? 0
      : inv.items.reduce((sum, it) => sum + (it.isAccessory ? 0 : it.quantity), 0);
    const invSpent = isCancelled ? 0 : inv.totalAmount;
    const invCount = isCancelled ? 0 : 1;

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        key,
        name: cleanName || 'Khách lẻ',
        phone: cleanPhone,
        address: (inv.deliveryAddress || '').trim(),
        purchaseCount: invCount,
        totalSpent: invSpent,
        totalProductUnits: units,
        lastPurchaseAt: inv.createdAt,
        firstPurchaseAt: inv.createdAt,
        invoices: [inv],
      });
    } else {
      existing.purchaseCount += invCount;
      existing.totalSpent += invSpent;
      existing.totalProductUnits += units;
      if (new Date(inv.createdAt).getTime() > new Date(existing.lastPurchaseAt).getTime()) {
        existing.lastPurchaseAt = inv.createdAt;
        if (cleanName && cleanName !== 'Khách lẻ') existing.name = cleanName;
        if (cleanPhone) existing.phone = cleanPhone;
        if (inv.deliveryAddress?.trim()) existing.address = inv.deliveryAddress.trim();
      }
      if (new Date(inv.createdAt).getTime() < new Date(existing.firstPurchaseAt).getTime()) {
        existing.firstPurchaseAt = inv.createdAt;
      }
      if (existing.name === 'Khách lẻ' && cleanName && cleanName !== 'Khách lẻ') {
        existing.name = cleanName;
      }
      if (!existing.address && inv.deliveryAddress?.trim()) {
        existing.address = inv.deliveryAddress.trim();
      }
      existing.invoices.push(inv);
    }
  }

  return Array.from(map.values());
}

export const CustomerDatabaseView: React.FC<CustomerDatabaseViewProps> = ({
  invoices,
  products = [],
  onPreviewInvoice,
  onEditInvoice,
  onSelectCustomerForSale,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'repeat' | 'once'>('all');
  const [sortBy, setSortBy] = useState<'count' | 'recent' | 'spent'>('count');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Record<string, CustomerOverrideRecord>>({});
  const [editingCustomerKey, setEditingCustomerKey] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editNote, setEditNote] = useState('');

  useEffect(() => {
    getCustomerOverrides().then(setOverrides).catch(() => {});
  }, []);

  const resolveImportOrigin = (item: SaleInvoiceItem) => {
    const matched =
      (item.productId ? products.find((p) => p.id === item.productId) : undefined) ||
      (item.serials.length > 0
        ? products.find((p) =>
            item.serials.some((ser) =>
              p.serials.some((ps) => ps.serial.toUpperCase() === ser.toUpperCase())
            )
          )
        : undefined);
    return {
      importDate: item.importDate || matched?.importDate || '',
      supplier: item.supplier || matched?.supplier || '',
      condition: item.condition || matched?.condition,
    };
  };

  const customers = useMemo(() => {
    const raw = aggregateCustomersFromInvoices(invoices);
    return raw.map((c) => {
      const ov = overrides[c.key];
      if (!ov) return { ...c, note: '' };
      return {
        ...c,
        name: ov.customName?.trim() || c.name,
        phone: ov.customPhone?.trim() || c.phone,
        address: ov.customAddress?.trim() || c.address,
        note: ov.note || '',
      };
    });
  }, [invoices, overrides]);

  const handleOpenEditCustomer = (c: CustomerAggregate & { note?: string }) => {
    setEditingCustomerKey(c.key);
    setEditName(c.name === 'Khách lẻ' ? '' : c.name);
    setEditPhone(c.phone);
    setEditAddress(c.address);
    setEditNote(c.note || '');
  };

  const handleSaveCustomerOverride = async (key: string) => {
    const next: Record<string, CustomerOverrideRecord> = {
      ...overrides,
      [key]: {
        key,
        customName: editName.trim() || undefined,
        customPhone: editPhone.trim() || undefined,
        customAddress: editAddress.trim() || undefined,
        note: editNote.trim() || undefined,
        updatedAt: new Date().toISOString(),
      },
    };
    setOverrides(next);
    await saveCustomerOverrides(next);
    setEditingCustomerKey(null);
  };

  const stats = useMemo(() => {
    const repeatCount = customers.filter((c) => c.purchaseCount >= 2).length;
    const totalOrders = customers.reduce((s, c) => s + c.purchaseCount, 0);
    const totalRevenue = customers.reduce((s, c) => s + c.totalSpent, 0);
    return {
      totalCustomers: customers.length,
      repeatCount,
      totalOrders,
      totalRevenue,
    };
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const qNorm = normalizeVietnameseText(searchQuery.trim());
    const qDigits = normalizePhoneDigits(searchQuery);

    const list = customers.filter((c) => {
      if (filterType === 'repeat' && c.purchaseCount < 2) return false;
      if (filterType === 'once' && c.purchaseCount !== 1) return false;
      if (!qNorm) return true;

      const phoneDigits = normalizePhoneDigits(c.phone);
      const matchPhone =
        normalizeVietnameseText(c.phone).includes(qNorm) ||
        (qDigits.length >= 3 && phoneDigits.includes(qDigits));
      const matchBasic =
        normalizeVietnameseText(`${c.name} ${c.address} ${c.note || ''}`).includes(qNorm) ||
        matchPhone;
      if (matchBasic) return true;

      return c.invoices.some(
        (inv) =>
          normalizeVietnameseText(inv.invoiceCode).includes(qNorm) ||
          inv.items.some((it) =>
            normalizeVietnameseText(`${it.name} ${it.model} ${it.serials.join(' ')}`).includes(qNorm)
          )
      );
    });

    return list.slice().sort((a, b) => {
      if (sortBy === 'count') {
        if (b.purchaseCount !== a.purchaseCount) return b.purchaseCount - a.purchaseCount;
        return new Date(b.lastPurchaseAt).getTime() - new Date(a.lastPurchaseAt).getTime();
      }
      if (sortBy === 'spent') {
        if (b.totalSpent !== a.totalSpent) return b.totalSpent - a.totalSpent;
        return b.purchaseCount - a.purchaseCount;
      }
      return new Date(b.lastPurchaseAt).getTime() - new Date(a.lastPurchaseAt).getTime();
    });
  }, [customers, searchQuery, filterType, sortBy]);

  return (
    <div className="space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">Tổng khách hàng</div>
          <div className="text-xl font-extrabold text-zinc-900 dark:text-white mt-1 tabular-nums">
            {stats.totalCustomers} khách
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">Khách mua lại (≥ 2 lần)</div>
          <div className="text-xl font-extrabold text-amber-700 dark:text-[#FACC15] mt-1 tabular-nums">
            {stats.repeatCount} khách
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">Tổng lượt mua hàng</div>
          <div className="text-xl font-extrabold text-zinc-900 dark:text-white mt-1 tabular-nums">
            {stats.totalOrders} đơn
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">Tổng doanh số khách</div>
          <div className="text-lg sm:text-xl font-extrabold text-amber-700 dark:text-[#FACC15] mt-1 tabular-nums truncate">
            {formatVND(stats.totalRevenue)}
          </div>
        </div>
      </div>

      {/* Search, Filter & Sort Controls */}
      <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên khách, số điện thoại, địa chỉ, sản phẩm hoặc Serial/IMEI..."
              className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 pl-10 pr-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sắp xếp danh sách khách hàng"
            className="min-h-[44px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-3.5 py-2 text-xs font-bold text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
          >
            <option value="count">Xếp theo: Số lần mua nhiều nhất</option>
            <option value="recent">Xếp theo: Mới mua gần nhất</option>
            <option value="spent">Xếp theo: Tổng tiền mua cao nhất</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: `Tất cả (${customers.length})` },
            { id: 'repeat', label: `Khách quen ≥ 2 lần (${stats.repeatCount})` },
            { id: 'once', label: `Mua 1 lần (${customers.length - stats.repeatCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterType(tab.id as typeof filterType)}
              className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs font-bold border transition whitespace-nowrap ${
                filterType === tab.id
                  ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                  : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Customer List */}
      {filteredCustomers.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center space-y-2">
          <Users className="w-8 h-8 text-zinc-400 dark:text-zinc-600 mx-auto" />
          <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
            {customers.length === 0
              ? 'Chưa có dữ liệu khách hàng đã mua'
              : 'Không tìm thấy khách hàng phù hợp'}
          </p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            {customers.length === 0
              ? 'Khi bạn chốt đơn trong mục Bán hàng, thông tin khách hàng và số lần mua sẽ tự động lưu vào đây.'
              : 'Thử nhập số điện thoại, tên khách hoặc mã sản phẩm khác.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCustomers.map((customer) => {
            const isExpanded = expandedKey === customer.key;
            const isEditingCustomer = editingCustomerKey === customer.key;
            const lastDate = customer.lastPurchaseAt.split('T')[0];

            return (
              <div
                key={customer.key}
                className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 overflow-hidden"
              >
                <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <h3 className="text-base font-extrabold text-zinc-900 dark:text-white truncate">
                        {customer.name}
                      </h3>
                      {customer.phone && (
                        <a
                          href={`tel:${normalizePhoneDigits(customer.phone)}`}
                          className="inline-flex items-center gap-1 text-xs font-mono font-bold text-amber-700 dark:text-[#FACC15] hover:underline tabular-nums"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>{customer.phone}</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          isEditingCustomer ? setEditingCustomerKey(null) : handleOpenEditCustomer(customer)
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 hover:text-amber-700 dark:hover:text-[#FACC15]"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>{isEditingCustomer ? 'Đóng sửa' : 'Sửa thông tin / Ghi chú'}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                      <span className="tabular-nums">
                        Mua gần nhất: {formatDateVN(lastDate)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Tổng SP: {customer.totalProductUnits} chiếc
                      </span>
                      {customer.address && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 truncate max-w-md">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">{customer.address}</span>
                          </span>
                        </>
                      )}
                    </div>
                    {customer.note && (
                      <div className="text-xs text-amber-700 dark:text-amber-300/90">Ghi chú: {customer.note}</div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between md:justify-end gap-3 pt-2.5 md:pt-0 border-t md:border-t-0 border-zinc-200 dark:border-zinc-800 shrink-0">
                    <div className="flex items-center gap-5">
                      <div>
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400">Số lần đã mua</div>
                        <div className="text-base font-extrabold text-amber-700 dark:text-[#FACC15] tabular-nums">
                          {customer.purchaseCount} lần
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400">Tổng đã chi</div>
                        <div className="text-base font-extrabold text-zinc-900 dark:text-white tabular-nums">
                          {formatVND(customer.totalSpent)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {onSelectCustomerForSale && (
                        <button
                          type="button"
                          onClick={() =>
                            onSelectCustomerForSale({
                              name: customer.name === 'Khách lẻ' ? '' : customer.name,
                              phone: customer.phone,
                              address: customer.address,
                            })
                          }
                          className="min-h-[44px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3.5 py-2 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>Lên đơn mới</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedKey(isExpanded ? null : customer.key)}
                        className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3.5 py-2 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <UserCheck className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                        <span>Lịch sử ({customer.invoices.length})</span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {isEditingCustomer && (
                  <div className="border-t border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-[#1C1C22]/70 p-4 space-y-2.5">
                    <div className="text-xs font-bold text-amber-700 dark:text-[#FACC15]">
                      Cập nhật thông tin &amp; ghi chú khách hàng
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Tên khách hàng"
                        className="min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-900 dark:text-white"
                      />
                      <input
                        type="tel"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        placeholder="Số điện thoại"
                        className="min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-mono text-zinc-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={editAddress}
                        onChange={(e) => setEditAddress(e.target.value)}
                        placeholder="Địa chỉ giao hàng"
                        className="min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-900 dark:text-white"
                      />
                    </div>
                    <input
                      type="text"
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      placeholder="Ghi chú riêng (VD: Khách quen hay mua máy lạnh, thích giao buổi chiều...)"
                      className="w-full min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs text-zinc-900 dark:text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingCustomerKey(null)}
                        className="min-h-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] px-3 text-xs font-semibold text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Hủy</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveCustomerOverride(customer.key)}
                        className="min-h-[38px] rounded-xl bg-[#FACC15] px-3.5 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Lưu khách hàng</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Expanded Purchase History */}
                {isExpanded && (
                  <div className="border-t border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-[#09090B]/60 p-3.5 sm:p-4 space-y-2.5">
                    <div className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                      Chi tiết {customer.invoices.length} đơn hàng của {customer.name}
                    </div>
                    {customer.invoices.map((inv, idx) => {
                      const saleDate = inv.createdAt.split('T')[0];
                      const mainItem = inv.items.find((i) => !i.isAccessory);
                      const isCancelled = inv.status === 'cancelled';
                      return (
                        <div
                          key={inv.id}
                          className={`rounded-xl bg-white dark:bg-[#141418] border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                            isCancelled ? 'border-red-200 dark:border-red-900/60 opacity-80' : 'border-zinc-200 dark:border-zinc-800'
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="text-xs text-zinc-600 dark:text-zinc-400 font-mono tabular-nums">
                              Đơn #{customer.invoices.length - idx} · {inv.invoiceCode} ·{' '}
                              {formatDateVN(saleDate)}
                              {isCancelled && (
                                <span className="text-red-600 dark:text-red-400 font-sans font-bold">
                                  {' '}· ĐÃ HỦY{inv.cancelReason ? ` (${inv.cancelReason})` : ''}
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-semibold text-zinc-900 dark:text-white">
                              {inv.items.map((it) => `${it.name} (×${it.quantity})`).join(' + ')}
                            </div>
                            {mainItem && mainItem.serials.length > 0 && (
                              <div className="text-[11px] font-mono text-amber-700 dark:text-[#FACC15]">
                                Serial: {mainItem.serials.join(', ')} · BH đến{' '}
                                {addMonthsToDateVN(saleDate, mainItem.warrantyMonths)}
                              </div>
                            )}
                            {inv.items
                              .filter((it) => !it.isAccessory)
                              .map((it, itemIdx) => {
                                const origin = resolveImportOrigin(it);
                                if (!origin.importDate && !origin.supplier) return null;
                                return (
                                  <div
                                    key={`${inv.id}-origin-${itemIdx}`}
                                    className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums"
                                  >
                                    Nguồn nhập ({it.name}):{' '}
                                    {origin.importDate
                                      ? `Nhập ngày ${formatDateVN(origin.importDate)}`
                                      : 'Chưa rõ ngày nhập'}
                                    {origin.supplier ? ` · NCC: ${origin.supplier}` : ''}
                                    {origin.condition
                                      ? ` · ${getProductConditionLabel(origin.condition)}`
                                      : ''}
                                  </div>
                                );
                              })}
                          </div>
                          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                            <span
                              className={`text-sm font-extrabold tabular-nums ${
                                isCancelled ? 'line-through text-zinc-500' : 'text-amber-700 dark:text-[#FACC15]'
                              }`}
                            >
                              {formatVND(inv.totalAmount)}
                            </span>
                            {onEditInvoice && !isCancelled && (
                              <button
                                type="button"
                                onClick={() => onEditInvoice(inv)}
                                className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-[#FACC15] inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Sửa đơn</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onPreviewInvoice(inv)}
                              className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <FileText className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                              <span>Xem / In PDF</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
