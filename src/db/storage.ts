import {
  AccessoryPreset,
  BackupRestoreMode,
  BrandWarrantyPolicy,
  CustomerOverrideRecord,
  DealerQuoteFile,
  DEFAULT_INVOICE_FOOTER_NOTE,
  FacebookGroupLink,
  GoogleSiteConfig,
  GoogleSyncManifest,
  InstallerTechnician,
  ProductItem,
  PromoPreset,
  SaleInvoice,
  SecuritySettings,
  StockAuditEntry,
  SupermarketPartnerStaff,
} from '../types/inventory';
import { generateId, getTodayISO } from '../utils/format';
import { hashPin } from '../utils/biometric';

const DB_NAME = 'DienMayProDB';
const DB_VERSION = 1;

const STORES = {
  PRODUCTS: 'products',
  INVOICES: 'invoices',
  QUOTES: 'quotes',
  META: 'meta',
} as const;

export const DEFAULT_CATEGORIES = [
  'Tivi',
  'Máy giặt',
  'Tủ lạnh',
  'Máy lạnh',
  'Gia dụng',
  'Âm thanh',
  'Phụ kiện',
];

export const DEFAULT_ACCESSORY_PRESETS: AccessoryPreset[] = [
  { id: 'acc_pad_co_dinh', category: 'Tivi', name: 'Pad treo tường cố định (32-65 inch)', defaultPrice: 180000 },
  { id: 'acc_pad_xoay', category: 'Tivi', name: 'Pad treo tường xoay đa năng 180°', defaultPrice: 420000 },
  { id: 'acc_hdmi_4k', category: 'Tivi', name: 'Cáp HDMI 2.1 Ultra 4K (2m)', defaultPrice: 150000 },
  { id: 'acc_chan_may_giat', category: 'Máy giặt', name: 'Chân đế kê máy giặt chống rung Inox', defaultPrice: 350000 },
  { id: 'acc_day_cap_nuoc', category: 'Máy giặt', name: 'Dây cấp nước máy giặt cao cấp (3m)', defaultPrice: 120000 },
  { id: 'acc_ong_dong', category: 'Máy lạnh', name: 'Trọn bộ ống đồng Thái Lan + Bảo ôn (3m)', defaultPrice: 650000 },
  { id: 'acc_cb_chong_giat', category: 'Máy lạnh', name: 'Aptomat CB chống giật Panasonic', defaultPrice: 220000 },
  { id: 'acc_chan_cuc_nong', category: 'Máy lạnh', name: 'Giá đỡ cục nóng thép sơn tĩnh điện', defaultPrice: 180000 },
  { id: 'acc_on_ap_tu_lanh', category: 'Tủ lạnh', name: 'Bộ bảo vệ chống sốc điện tủ lạnh', defaultPrice: 190000 },
];

export const DEFAULT_PROMO_PRESETS: PromoPreset[] = [
  { id: 'promo_freeship', label: 'Miễn phí giao hàng nhanh nội thành TP.HCM', isDefault: true },
  { id: 'promo_check_before_pay', label: 'Kiểm tra máy chạy êm, test kỹ trước khi thanh toán', isDefault: true },
  { id: 'promo_free_install', label: 'Bao công lắp đặt tận nhà (Tivi / Máy giặt / Tủ lạnh)', isDefault: true },
  { id: 'promo_tv_bracket', label: 'Tặng kèm Pad treo tường / Cáp HDMI cao cấp', isDefault: true },
  { id: 'promo_washer_hose', label: 'Tặng kèm dây cấp nước máy giặt dài 2m–3m', isDefault: true },
  { id: 'promo_swap_7days', label: 'Hỗ trợ đổi máy trong 7 ngày nếu lỗi kỹ thuật', isDefault: true },
  { id: 'promo_home_warranty', label: 'Bảo hành tận nhà theo Serial chính hãng', isDefault: true },
  { id: 'promo_discount_cash', label: 'Giảm thêm cho khách ghé kho xem máy trực tiếp', isDefault: true },
];

export const DEFAULT_BRAND_WARRANTIES: BrandWarrantyPolicy[] = [
  {
    id: 'bw_samsung',
    brandName: 'Samsung',
    hotline: '1800 588 889',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành Samsung toàn quốc',
    rules: 'Bảo hành chính hãng tại nhà theo số Serial/IMEI. Không bảo hành rơi vỡ, vô nước, chập cháy nguồn.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_lg',
    brandName: 'LG',
    hotline: '1800 1503',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành LG Electronics Việt Nam',
    rules: 'Bảo hành điện tử chính hãng tại nhà. Không áp dụng đối với vỡ màn hình hoặc tác động vật lý.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_sony',
    brandName: 'Sony',
    hotline: '1800 588 885',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành ủy quyền Sony Việt Nam',
    rules: 'Kích hoạt bảo hành điện tử theo Serial máy. Tivi từ 43 inch trở lên được hỗ trợ tận nhà.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_daikin',
    brandName: 'Daikin',
    hotline: '1800 6777',
    defaultMonths: 12,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm dịch vụ Daikin Việt Nam',
    rules: 'Bảo hành 12 tháng toàn máy, 5 năm máy nén. Yêu cầu lắp đặt đúng quy chuẩn kỹ thuật.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_panasonic',
    brandName: 'Panasonic',
    hotline: '1800 1593',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành Panasonic Việt Nam',
    rules: 'Bảo hành điện tử qua hệ thống hãng. Giữ nguyên tem niêm phong và hóa đơn mua hàng.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_tcl',
    brandName: 'TCL',
    hotline: '1800 588 880',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành TCL Việt Nam',
    rules: 'Bảo hành điện tử theo Serial. Không bảo hành lỗi nguồn điện không ổn định hoặc vào nước.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_electrolux',
    brandName: 'Electrolux',
    hotline: '1800 588 899',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm chăm sóc khách hàng Electrolux Việt Nam',
    rules: 'Bảo hành điện tử chính hãng theo số Serial & hóa đơn mua hàng.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_aqua',
    brandName: 'Aqua',
    hotline: '1800 585832',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành AQUA Việt Nam',
    rules: 'Bảo hành điện tử chính hãng tận nhà theo Serial máy và phiếu bảo hành.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_toshiba',
    brandName: 'Toshiba',
    hotline: '1800 1529',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành Toshiba Việt Nam',
    rules: 'Bảo hành điện tử chính hãng theo Serial sản phẩm.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_sharp',
    brandName: 'Sharp',
    hotline: '1800 1599',
    defaultMonths: 12,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành Sharp Việt Nam',
    rules: 'Bảo hành chính hãng theo Serial & hóa đơn mua hàng.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_casper',
    brandName: 'Casper',
    hotline: '1800 66 44',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành Casper Việt Nam',
    rules: 'Bảo hành điện tử chính hãng theo quy định Casper Việt Nam.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_hisense',
    brandName: 'Hisense',
    hotline: '1800 8888 77',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành Hisense Việt Nam',
    rules: 'Bảo hành chính hãng theo Serial & hóa đơn mua hàng.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_coocaa',
    brandName: 'Coocaa',
    hotline: '1800 1180',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành Coocaa Việt Nam',
    rules: 'Bảo hành điện tử chính hãng theo Serial sản phẩm.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_sanaky',
    brandName: 'Sanaky',
    hotline: '1800 6094',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành Sanaky Việt Nam',
    rules: 'Bảo hành chính hãng theo Serial & hóa đơn mua hàng.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_xiaomi',
    brandName: 'Xiaomi',
    hotline: '1800 400 410',
    defaultMonths: 12,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành ủy quyền Xiaomi Việt Nam',
    rules: 'Bảo hành chính hãng theo Serial/IMEI sản phẩm.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_hafele',
    brandName: 'Hafele',
    hotline: '1800 1797',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm dịch vụ bảo hành Hafele Việt Nam',
    rules: 'Bảo hành chính hãng theo tem điện tử & hóa đơn mua hàng.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_karofi',
    brandName: 'Karofi',
    hotline: '1900 6418',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Tổng đài CSKH & Bảo hành Karofi toàn quốc',
    rules: 'Kích hoạt bảo hành điện tử theo tem & số Serial máy lọc nước.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_livotec',
    brandName: 'Livotec',
    hotline: '1800 2298',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành Livotec Việt Nam',
    rules: 'Bảo hành chính hãng theo tem điện tử & hóa đơn mua hàng.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_bluestone',
    brandName: 'BlueStone',
    hotline: '1800 545 494',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành BlueStone toàn quốc',
    rules: 'Bảo hành chính hãng theo phiếu & tem bảo hành điện tử.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_sunhouse',
    brandName: 'Sunhouse',
    hotline: '1800 6680',
    defaultMonths: 12,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành Sunhouse toàn quốc',
    rules: 'Bảo hành chính hãng theo Serial & hóa đơn mua hàng.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_kangaroo',
    brandName: 'Kangaroo',
    hotline: '1900 5555 66',
    defaultMonths: 12,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành Kangaroo toàn quốc',
    rules: 'Bảo hành điện tử chính hãng theo tem & hóa đơn mua hàng.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_speedqueen',
    brandName: 'SpeedQueen',
    hotline: '1900 599 821',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành ủy quyền SpeedQueen Việt Nam',
    rules: 'Bảo hành chính hãng theo Serial & hóa đơn mua hàng.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'bw_tefal',
    brandName: 'Tefal',
    hotline: '1800 5555 21',
    defaultMonths: 24,
    warrantyType: 'electronic',
    warrantyAddress: 'Trung tâm bảo hành Tefal Việt Nam',
    rules: 'Bảo hành chính hãng theo Serial & hóa đơn mua hàng.',
    updatedAt: new Date().toISOString(),
  },
];

const INITIAL_SEED_PRODUCTS: ProductItem[] = [
  {
    id: 'prod_tv_q60d',
    category: 'Tivi',
    model: 'Samsung Smart TV QLED 4K 55 inch QA55Q60D',
    description:
      '• Màn hình 55 inch 4K QLED Quantum Dot hiển thị 100% dải màu\n• Bộ xử lý Quantum Lite 4K nâng cấp hình ảnh sắc nét\n• Công nghệ âm thanh OTS Lite theo dõi chuyển động\n• Hệ điều hành Tizen OS hỗ trợ tìm kiếm giọng nói tiếng Việt\n• Thiết kế AirSlim siêu mỏng, bảo hành chính hãng 24 tháng',
    photos: ['/src/assets/images/qled_smart_tv_1795872822793.jpg'],
    intendedPrice: 12900000,
    importPrice: 11200000,
    importDate: getTodayISO(),
    supplier: 'NPP Điện Máy Minh Phát',
    warrantyMonths: 24,
    serials: [
      { serial: 'SS55Q60D-VN018291', status: 'in_stock' },
      { serial: 'SS55Q60D-VN018292', status: 'in_stock' },
    ],
    quantity: 2,
    assetType: 'hang_hoa',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'prod_washer_lg',
    category: 'Máy giặt',
    model: 'LG Inverter 10 kg FV1410S4W1',
    description:
      '• Khối lượng giặt 10 kg cửa trước, phù hợp gia đình 5–7 người\n• Công nghệ AI DD bảo vệ sợi vải thông minh hơn 18%\n• Động cơ truyền động trực tiếp Inverter êm ái, tiết kiệm điện\n• Giặt hơi nước Steam diệt khuẩn 99.9% và giảm nhăn\n• Bảo hành máy 24 tháng, động cơ 10 năm chính hãng LG',
    photos: ['/src/assets/images/front_load_washer_1795872823022.jpg'],
    intendedPrice: 9450000,
    importPrice: 8150000,
    importDate: getTodayISO(),
    supplier: 'Tổng Kho Điện Máy Miền Nam',
    warrantyMonths: 24,
    serials: [{ serial: 'LGFV10-26119044', status: 'in_stock' }],
    quantity: 1,
    assetType: 'hang_hoa',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'prod_fridge_sam',
    category: 'Tủ lạnh',
    model: 'Samsung Inverter 488L Multidoor RF48A4000B4/SV',
    description:
      '• Dung tích sử dụng 488 lít (Ngăn đá 159L, Ngăn lạnh 329L)\n• Công nghệ 2 dàn lạnh độc lập Twin Cooling Plus giữ ẩm 70%\n• Digital Inverter vận hành êm ái, tiết kiệm điện năng\n• Ngăn Fresh Zone bảo quản rau củ tươi ngon lâu hơn\n• Mặt thép đen mờ sang trọng, bảo hành 24 tháng',
    photos: ['/src/assets/images/inverter_fridge_steel_1795872823989.jpg'],
    intendedPrice: 15800000,
    importPrice: 13900000,
    importDate: getTodayISO(),
    supplier: 'NPP Điện Máy Minh Phát',
    warrantyMonths: 24,
    serials: [{ serial: 'RF48B4-9940128', status: 'in_stock' }],
    quantity: 1,
    assetType: 'hang_hoa',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'prod_ac_daikin',
    category: 'Máy lạnh',
    model: 'Daikin Inverter 1 HP FTKB25YVMV',
    description:
      '• Công suất làm lạnh 1 HP (8.500 BTU) cho phòng dưới 15m²\n• Phin lọc Enzyme Blue kết hợp PM2.5 lọc bụi mịn\n• Làm lạnh nhanh Powerful & Luồng gió Coanda dễ chịu\n• Dàn tản nhiệt ống đồng cánh nhôm chống ăn mòn\n• Bảo hành 12 tháng toàn máy, 5 năm máy nén',
    photos: ['/src/assets/images/split_air_conditioner_1795872824073.jpg'],
    intendedPrice: 8650000,
    importPrice: 7450000,
    importDate: getTodayISO(),
    supplier: 'Đại Lý Điều Hòa Thành Công',
    warrantyMonths: 12,
    serials: [
      { serial: 'DK25YV-882011', status: 'in_stock' },
      { serial: 'DK25YV-882012', status: 'in_stock' },
      { serial: 'DK25YV-882013', status: 'in_stock' },
    ],
    quantity: 3,
    assetType: 'hang_hoa',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.PRODUCTS)) {
        db.createObjectStore(STORES.PRODUCTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.INVOICES)) {
        db.createObjectStore(STORES.INVOICES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.QUOTES)) {
        db.createObjectStore(STORES.QUOTES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.META)) {
        db.createObjectStore(STORES.META, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function putInStore<T>(storeName: string, value: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteFromStore(storeName: string, key: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function clearStore(storeName: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.META, 'readonly');
    const req = tx.objectStore(STORES.META).get(key);
    req.onsuccess = () => resolve(req.result?.value as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function setMeta<T>(key: string, value: T): Promise<void> {
  await putInStore(STORES.META, { key, value });
}

export async function initializeDatabase(): Promise<{
  products: ProductItem[];
  invoices: SaleInvoice[];
  customerQuotes: SaleInvoice[];
  quotes: DealerQuoteFile[];
  categories: string[];
  suppliers: string[];
  brandWarranties: BrandWarrantyPolicy[];
  installerTechnicians: InstallerTechnician[];
  supermarketPartners: SupermarketPartnerStaff[];
  accessoryPresets: AccessoryPreset[];
  promoPresets: PromoPreset[];
  auditLogs: StockAuditEntry[];
  settings: SecuritySettings;
}> {
  const initialized = await getMeta<boolean>('db_seeded_v1');
  if (!initialized) {
    for (const p of INITIAL_SEED_PRODUCTS) {
      await putInStore(STORES.PRODUCTS, p);
    }
    await setMeta('categories', DEFAULT_CATEGORIES);
    await setMeta('suppliers', [
      'NPP Điện Máy Minh Phát',
      'Tổng Kho Điện Máy Miền Nam',
      'Đại Lý Điều Hòa Thành Công',
    ]);
    await setMeta('brand_warranties', DEFAULT_BRAND_WARRANTIES);
    await setMeta('installer_technicians', []);
    await setMeta('supermarket_partners', []);
    await setMeta('accessory_presets', DEFAULT_ACCESSORY_PRESETS);
    await setMeta('promo_presets', DEFAULT_PROMO_PRESETS);
    await setMeta('stock_audit_logs', []);
    const defaultPinHash = await hashPin('123456');
    const defaultSettings: SecuritySettings = {
      lockEnabled: true,
      pinHash: defaultPinHash,
      biometricEnabled: false,
      storeName: 'Điện máy siêu rẽ',
      ownerName: 'Chủ cửa hàng Điện máy siêu rẽ',
      storePhone: '09.33333.253 - 09.33333.493',
      storeAddress: '334 Phú Định P.Phú Định HCM',
      invoiceFooterNote: DEFAULT_INVOICE_FOOTER_NOTE,
      qrPaymentEnabled: true,
      qrMode: 'vietqr',
      activeStaffName: 'Chủ cửa hàng',
      activeStaffRole: 'owner',
      hideCostPriceForStaff: false,
      autoLockMinutes: 0,
      pinChangedFromDefault: false,
      themeMode: 'dark',
    };
    await setMeta('security_settings', defaultSettings);
    await setMeta('db_seeded_v1', true);
  }

  const [
    products,
    invoices,
    quotes,
    customerQuotesRaw,
    categories,
    suppliers,
    rawBrandWarranties,
    rawInstallers,
    rawSupermarketPartners,
    rawAccessoryPresets,
    rawPromoPresets,
    rawAuditLogs,
    rawSettings,
  ] = await Promise.all([
    getAllFromStore<ProductItem>(STORES.PRODUCTS),
    getAllFromStore<SaleInvoice>(STORES.INVOICES),
    getAllFromStore<DealerQuoteFile>(STORES.QUOTES),
    getMeta<SaleInvoice[]>('customer_quotes'),
    getMeta<string[]>('categories'),
    getMeta<string[]>('suppliers'),
    getMeta<BrandWarrantyPolicy[]>('brand_warranties'),
    getMeta<InstallerTechnician[]>('installer_technicians'),
    getMeta<SupermarketPartnerStaff[]>('supermarket_partners'),
    getMeta<AccessoryPreset[]>('accessory_presets'),
    getMeta<PromoPreset[]>('promo_presets'),
    getMeta<StockAuditEntry[]>('stock_audit_logs'),
    getMeta<SecuritySettings>('security_settings'),
  ]);

  let brandWarranties = rawBrandWarranties;
  if (!brandWarranties) {
    brandWarranties = DEFAULT_BRAND_WARRANTIES;
    await setMeta('brand_warranties', brandWarranties);
    await setMeta('brand_warranties_chart_v2_merged', true);
  } else {
    const chartMerged = await getMeta<boolean>('brand_warranties_chart_v2_merged');
    if (!chartMerged) {
      const existingNames = new Set(
        brandWarranties.map((b) => b.brandName.trim().toLowerCase())
      );
      const missingDefaults = DEFAULT_BRAND_WARRANTIES.filter(
        (d) => !existingNames.has(d.brandName.trim().toLowerCase())
      );
      if (missingDefaults.length > 0) {
        brandWarranties = [...brandWarranties, ...missingDefaults];
        await setMeta('brand_warranties', brandWarranties);
      }
      await setMeta('brand_warranties_chart_v2_merged', true);
    }
  }
  const installerTechnicians = Array.isArray(rawInstallers) ? rawInstallers : [];
  const supermarketPartners = Array.isArray(rawSupermarketPartners) ? rawSupermarketPartners : [];
  const accessoryPresets =
    Array.isArray(rawAccessoryPresets) && rawAccessoryPresets.length > 0
      ? rawAccessoryPresets
      : DEFAULT_ACCESSORY_PRESETS;
  const promoPresets =
    Array.isArray(rawPromoPresets) && rawPromoPresets.length > 0
      ? rawPromoPresets
      : DEFAULT_PROMO_PRESETS;
  const auditLogs = Array.isArray(rawAuditLogs) ? rawAuditLogs : [];

  const fallbackPinHash = await hashPin('123456');
  const needsStoreInfoUpdate =
    !rawSettings ||
    rawSettings.storeName === 'Cửa Hàng Điện Máy Thành Đạt' ||
    rawSettings.storeName === 'Điện Máy Siêu Rẻ' ||
    rawSettings.storeAddress === '128 Nguyễn Thị Thập, Quận 7, TP.HCM' ||
    rawSettings.storePhone === '0909 123 456';

  const settings: SecuritySettings = rawSettings
    ? {
        ...rawSettings,
        invoiceFooterNote: rawSettings.invoiceFooterNote ?? DEFAULT_INVOICE_FOOTER_NOTE,
        qrPaymentEnabled: rawSettings.qrPaymentEnabled ?? true,
        qrMode: rawSettings.qrMode || 'vietqr',
        activeStaffName: rawSettings.activeStaffName || 'Chủ cửa hàng',
        activeStaffRole: rawSettings.activeStaffRole || 'owner',
        hideCostPriceForStaff: rawSettings.hideCostPriceForStaff ?? false,
        autoLockMinutes: rawSettings.autoLockMinutes ?? 0,
        themeMode: rawSettings.themeMode || 'dark',
        storeName:
          !rawSettings.storeName ||
          rawSettings.storeName === 'Cửa Hàng Điện Máy Thành Đạt' ||
          rawSettings.storeName === 'Điện Máy Siêu Rẻ'
            ? 'Điện máy siêu rẽ'
            : rawSettings.storeName,
        ownerName:
          !rawSettings.ownerName || rawSettings.ownerName === 'Chủ cửa hàng Điện Máy Siêu Rẻ'
            ? 'Chủ cửa hàng Điện máy siêu rẽ'
            : rawSettings.ownerName,
        storePhone:
          !rawSettings.storePhone || rawSettings.storePhone === '0909 123 456'
            ? '09.33333.253 - 09.33333.493'
            : rawSettings.storePhone,
        storeAddress:
          !rawSettings.storeAddress ||
          rawSettings.storeAddress === '128 Nguyễn Thị Thập, Quận 7, TP.HCM'
            ? '334 Phú Định P.Phú Định HCM'
            : rawSettings.storeAddress,
      }
    : {
        lockEnabled: true,
        pinHash: fallbackPinHash,
        biometricEnabled: false,
        storeName: 'Điện máy siêu rẽ',
        ownerName: 'Chủ cửa hàng Điện máy siêu rẽ',
        storePhone: '09.33333.253 - 09.33333.493',
        storeAddress: '334 Phú Định P.Phú Định HCM',
        invoiceFooterNote: DEFAULT_INVOICE_FOOTER_NOTE,
        qrPaymentEnabled: true,
        qrMode: 'vietqr',
        activeStaffName: 'Chủ cửa hàng',
        activeStaffRole: 'owner',
        hideCostPriceForStaff: false,
        autoLockMinutes: 0,
        pinChangedFromDefault: false,
        themeMode: 'dark',
      };

  if (rawSettings && needsStoreInfoUpdate) {
    await setMeta('security_settings', settings);
  }

  return {
    products: products.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    invoices: invoices.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    customerQuotes: (customerQuotesRaw || []).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    quotes: quotes.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
    categories: categories || DEFAULT_CATEGORIES,
    suppliers: suppliers || [],
    brandWarranties,
    installerTechnicians,
    supermarketPartners,
    accessoryPresets,
    promoPresets,
    auditLogs,
    settings,
  };
}

export async function saveProduct(product: ProductItem): Promise<void> {
  await putInStore(STORES.PRODUCTS, product);
}

export async function removeProduct(id: string): Promise<void> {
  await deleteFromStore(STORES.PRODUCTS, id);
}

export async function saveInvoice(invoice: SaleInvoice): Promise<void> {
  await putInStore(STORES.INVOICES, invoice);
}

export async function saveQuoteFile(quote: DealerQuoteFile): Promise<void> {
  await putInStore(STORES.QUOTES, quote);
}

export async function removeQuoteFile(id: string): Promise<void> {
  await deleteFromStore(STORES.QUOTES, id);
}

export async function saveCategories(categories: string[]): Promise<void> {
  await setMeta('categories', categories);
}

export async function saveSuppliers(suppliers: string[]): Promise<void> {
  await setMeta('suppliers', suppliers);
}

export async function saveBrandWarranties(list: BrandWarrantyPolicy[]): Promise<void> {
  await setMeta('brand_warranties', list);
}

export async function saveInstallerTechnicians(list: InstallerTechnician[]): Promise<void> {
  await setMeta('installer_technicians', list);
}

export async function saveSupermarketPartners(list: SupermarketPartnerStaff[]): Promise<void> {
  await setMeta('supermarket_partners', list);
}

export async function getAccessoryPresets(): Promise<AccessoryPreset[]> {
  const list = await getMeta<AccessoryPreset[]>('accessory_presets');
  return Array.isArray(list) && list.length > 0 ? list : DEFAULT_ACCESSORY_PRESETS;
}

export async function saveAccessoryPresets(list: AccessoryPreset[]): Promise<void> {
  await setMeta('accessory_presets', list);
}

export async function getPromoPresets(): Promise<PromoPreset[]> {
  const list = await getMeta<PromoPreset[]>('promo_presets');
  return Array.isArray(list) && list.length > 0 ? list : DEFAULT_PROMO_PRESETS;
}

export async function savePromoPresets(list: PromoPreset[]): Promise<void> {
  await setMeta('promo_presets', list);
}

export async function getStockAuditLogs(): Promise<StockAuditEntry[]> {
  const list = await getMeta<StockAuditEntry[]>('stock_audit_logs');
  return Array.isArray(list) ? list : [];
}

export async function appendStockAuditLog(entry: Omit<StockAuditEntry, 'id' | 'timestamp'>): Promise<StockAuditEntry[]> {
  const existing = await getStockAuditLogs();
  const next: StockAuditEntry[] = [
    {
      id: generateId('log'),
      timestamp: new Date().toISOString(),
      ...entry,
    },
    ...existing,
  ].slice(0, 300);
  await setMeta('stock_audit_logs', next);
  return next;
}

export async function getCustomerOverrides(): Promise<Record<string, CustomerOverrideRecord>> {
  const raw = await getMeta<Record<string, CustomerOverrideRecord>>('customer_overrides');
  return raw && typeof raw === 'object' ? raw : {};
}

export async function saveCustomerOverrides(map: Record<string, CustomerOverrideRecord>): Promise<void> {
  await setMeta('customer_overrides', map);
}

export async function saveSecuritySettings(settings: SecuritySettings): Promise<void> {
  await setMeta('security_settings', settings);
}

export async function saveCustomerQuotes(quotes: SaleInvoice[]): Promise<void> {
  await setMeta('customer_quotes', quotes);
}

export async function getFacebookGroups(): Promise<FacebookGroupLink[]> {
  const list = await getMeta<FacebookGroupLink[]>('facebook_groups');
  return Array.isArray(list) ? list : [];
}

export async function saveFacebookGroups(groups: FacebookGroupLink[]): Promise<void> {
  await setMeta('facebook_groups', groups);
}

export async function compressImageFile(
  file: File,
  maxWidth = 1080,
  quality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Không đọc được ảnh đã chọn.'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Lỗi đọc file ảnh.'));
    reader.readAsDataURL(file);
  });
}

export async function getGoogleSyncManifest(): Promise<GoogleSyncManifest> {
  const manifest = await getMeta<GoogleSyncManifest>('google_sync_manifest');
  if (manifest && typeof manifest === 'object') {
    return {
      ...manifest,
      syncedItems: manifest.syncedItems || {},
    };
  }
  return { syncedItems: {} };
}

export async function saveGoogleSyncManifest(manifest: GoogleSyncManifest): Promise<void> {
  await setMeta('google_sync_manifest', manifest);
}

export const DEFAULT_GOOGLE_SITE_CONFIG: GoogleSiteConfig = {
  siteUrl: '',
  editUrl: '',
  headline: 'Sản Phẩm Điện Máy Chính Hãng — Giá Kho Siêu Rẻ',
  introText:
    'Chuyên Tivi, Máy lạnh, Máy giặt, Tủ lạnh & Gia dụng chính hãng giá tốt. Giao hàng nhanh tận nơi TP.HCM, bảo hành đầy đủ.',
  onlyInStock: true,
  showPrices: true,
  customSelection: false,
  selectedProductIds: [],
};

export async function getGoogleSiteConfig(): Promise<GoogleSiteConfig> {
  const cfg = await getMeta<GoogleSiteConfig>('google_site_config');
  if (cfg && typeof cfg === 'object') {
    return {
      ...DEFAULT_GOOGLE_SITE_CONFIG,
      ...cfg,
    };
  }
  return DEFAULT_GOOGLE_SITE_CONFIG;
}

export async function saveGoogleSiteConfig(config: GoogleSiteConfig): Promise<void> {
  await setMeta('google_site_config', config);
}

const ASSET_REF_PREFIX = '@asset:';

function hydrateAssetRefValue(
  val: string | undefined,
  assetsMap: Record<string, string>
): string | undefined {
  if (!val || typeof val !== 'string') return val;
  if (val.startsWith(ASSET_REF_PREFIX)) {
    const key = val.slice(ASSET_REF_PREFIX.length);
    return assetsMap[key] || val;
  }
  return val;
}

function hydrateInvoiceAssets(
  inv: SaleInvoice,
  assetsMap: Record<string, string>
): SaleInvoice {
  return {
    ...inv,
    storeLogo: hydrateAssetRefValue(inv.storeLogo, assetsMap),
    paymentQr: inv.paymentQr
      ? {
          ...inv.paymentQr,
          customQrImage: hydrateAssetRefValue(inv.paymentQr.customQrImage, assetsMap),
        }
      : undefined,
    items: Array.isArray(inv.items)
      ? inv.items.map((item) => ({
          ...item,
          importBillPhotos: Array.isArray(item.importBillPhotos)
            ? item.importBillPhotos
                .map((src) => hydrateAssetRefValue(src, assetsMap) || '')
                .filter(Boolean)
            : item.importBillPhotos,
        }))
      : [],
  };
}

export async function collectFullBackupSnapshot() {
  const data = await initializeDatabase();
  const [facebookGroups, googleSiteConfig, customerOverrides, googleSyncManifest] =
    await Promise.all([
      getFacebookGroups(),
      getGoogleSiteConfig(),
      getCustomerOverrides(),
      getGoogleSyncManifest(),
    ]);
  return {
    ...data,
    facebookGroups,
    googleSiteConfig,
    customerOverrides,
    googleSyncManifest,
  };
}

export async function applyRestoredBackupPayload(
  parsed: Record<string, unknown>,
  options: {
    mode?: BackupRestoreMode;
    restoreSecurityLock?: boolean;
  } = {}
): Promise<{
  productsCount: number;
  invoicesCount: number;
  quotesCount: number;
  restoredImagesCount: number;
}> {
  const mode: BackupRestoreMode = options.mode || 'replace';
  const restoreSecurityLock = Boolean(options.restoreSecurityLock);

  const assetsMap: Record<string, string> =
    parsed.assets && typeof parsed.assets === 'object' && !Array.isArray(parsed.assets)
      ? (parsed.assets as Record<string, string>)
      : {};

  await setMeta('db_seeded_v1', true);

  if (mode === 'replace') {
    await Promise.all([
      clearStore(STORES.PRODUCTS),
      clearStore(STORES.INVOICES),
      clearStore(STORES.QUOTES),
    ]);
  }

  let productsCount = 0;
  let invoicesCount = 0;
  let quotesCount = 0;
  let restoredImagesCount = 0;

  if (Array.isArray(parsed.products)) {
    for (const rawProd of parsed.products as ProductItem[]) {
      const photos = Array.isArray(rawProd.photos)
        ? rawProd.photos.map((s) => hydrateAssetRefValue(s, assetsMap) || '').filter(Boolean)
        : [];
      const importBillPhotos = Array.isArray(rawProd.importBillPhotos)
        ? rawProd.importBillPhotos
            .map((s) => hydrateAssetRefValue(s, assetsMap) || '')
            .filter(Boolean)
        : undefined;
      restoredImagesCount += photos.length + (importBillPhotos?.length || 0);
      await putInStore(STORES.PRODUCTS, {
        ...rawProd,
        photos,
        ...(importBillPhotos ? { importBillPhotos } : {}),
      });
      productsCount += 1;
    }
  }

  if (Array.isArray(parsed.invoices)) {
    for (const rawInv of parsed.invoices as SaleInvoice[]) {
      const hydrated = hydrateInvoiceAssets(rawInv, assetsMap);
      await putInStore(STORES.INVOICES, hydrated);
      invoicesCount += 1;
    }
  }

  if (Array.isArray(parsed.customerQuotes)) {
    const hydratedQuotes = (parsed.customerQuotes as SaleInvoice[]).map((q) =>
      hydrateInvoiceAssets(q, assetsMap)
    );
    await saveCustomerQuotes(hydratedQuotes);
  } else if (mode === 'replace') {
    await saveCustomerQuotes([]);
  }

  if (Array.isArray(parsed.quotes)) {
    for (const rawQ of parsed.quotes as DealerQuoteFile[]) {
      const images = Array.isArray(rawQ.images)
        ? rawQ.images.map((s) => hydrateAssetRefValue(s, assetsMap) || '').filter(Boolean)
        : undefined;
      restoredImagesCount += images?.length || 0;
      await putInStore(STORES.QUOTES, {
        ...rawQ,
        ...(images ? { images } : {}),
      });
      quotesCount += 1;
    }
  }

  if (Array.isArray(parsed.categories)) {
    await saveCategories(parsed.categories as string[]);
  }
  if (Array.isArray(parsed.suppliers)) {
    await saveSuppliers(parsed.suppliers as string[]);
  }
  if (Array.isArray(parsed.brandWarranties)) {
    const incomingBrands = parsed.brandWarranties as BrandWarrantyPolicy[];
    const existingNames = new Set(
      incomingBrands.map((b) => b.brandName.trim().toLowerCase())
    );
    const missingDefaults = DEFAULT_BRAND_WARRANTIES.filter(
      (d) => !existingNames.has(d.brandName.trim().toLowerCase())
    );
    await saveBrandWarranties([...incomingBrands, ...missingDefaults]);
    await setMeta('brand_warranties_chart_v2_merged', true);
  }
  if (Array.isArray(parsed.installerTechnicians)) {
    await saveInstallerTechnicians(parsed.installerTechnicians as InstallerTechnician[]);
  }
  if (Array.isArray(parsed.supermarketPartners)) {
    await saveSupermarketPartners(parsed.supermarketPartners as SupermarketPartnerStaff[]);
  }
  if (Array.isArray(parsed.accessoryPresets)) {
    await saveAccessoryPresets(parsed.accessoryPresets as AccessoryPreset[]);
  }
  if (Array.isArray(parsed.promoPresets)) {
    await savePromoPresets(parsed.promoPresets as PromoPreset[]);
  }
  if (Array.isArray(parsed.auditLogs)) {
    await setMeta('stock_audit_logs', parsed.auditLogs as StockAuditEntry[]);
  }
  if (parsed.customerOverrides && typeof parsed.customerOverrides === 'object') {
    await saveCustomerOverrides(
      parsed.customerOverrides as Record<string, CustomerOverrideRecord>
    );
  }
  if (Array.isArray(parsed.facebookGroups)) {
    await saveFacebookGroups(parsed.facebookGroups as FacebookGroupLink[]);
  }
  if (parsed.googleSiteConfig && typeof parsed.googleSiteConfig === 'object') {
    await saveGoogleSiteConfig({
      ...DEFAULT_GOOGLE_SITE_CONFIG,
      ...(parsed.googleSiteConfig as Partial<GoogleSiteConfig>),
    });
  }
  if (parsed.googleSyncManifest && typeof parsed.googleSyncManifest === 'object') {
    await saveGoogleSyncManifest(parsed.googleSyncManifest as GoogleSyncManifest);
  }

  const sp =
    parsed.storeProfile && typeof parsed.storeProfile === 'object'
      ? (parsed.storeProfile as Record<string, unknown>)
      : null;
  const secCfg =
    parsed.securityConfig && typeof parsed.securityConfig === 'object'
      ? (parsed.securityConfig as Record<string, unknown>)
      : null;

  if (sp || (restoreSecurityLock && secCfg)) {
    const current = await getMeta<SecuritySettings>('security_settings');
    if (current) {
      const storeLogo = hydrateAssetRefValue(
        typeof sp?.storeLogo === 'string' ? sp.storeLogo : current.storeLogo,
        assetsMap
      );
      const customBankQrImage = hydrateAssetRefValue(
        typeof sp?.customBankQrImage === 'string'
          ? sp.customBankQrImage
          : current.customBankQrImage,
        assetsMap
      );
      if (storeLogo) restoredImagesCount += 1;
      if (customBankQrImage) restoredImagesCount += 1;

      const resolvedTheme =
        sp?.themeMode === 'light' || sp?.themeMode === 'dark'
          ? sp.themeMode
          : current.themeMode || 'dark';

      const nextSettings: SecuritySettings = {
        ...current,
        storeName: (sp?.storeName as string) || current.storeName,
        ownerName: (sp?.ownerName as string) ?? current.ownerName,
        storePhone: (sp?.storePhone as string) || current.storePhone,
        storeAddress: (sp?.storeAddress as string) || current.storeAddress,
        storeLogo,
        invoiceFooterNote: (sp?.invoiceFooterNote as string) ?? current.invoiceFooterNote,
        qrPaymentEnabled:
          typeof sp?.qrPaymentEnabled === 'boolean'
            ? sp.qrPaymentEnabled
            : current.qrPaymentEnabled,
        qrMode: (sp?.qrMode as SecuritySettings['qrMode']) || current.qrMode,
        bankBin: (sp?.bankBin as string) ?? current.bankBin,
        bankName: (sp?.bankName as string) ?? current.bankName,
        bankAccountNumber: (sp?.bankAccountNumber as string) ?? current.bankAccountNumber,
        bankAccountName: (sp?.bankAccountName as string) ?? current.bankAccountName,
        customBankQrImage,
        pinnedNavIds: Array.isArray(sp?.pinnedNavIds)
          ? (sp.pinnedNavIds as string[])
          : current.pinnedNavIds,
        themeMode: resolvedTheme,
        ...(restoreSecurityLock && secCfg
          ? {
              lockEnabled:
                typeof secCfg.lockEnabled === 'boolean'
                  ? secCfg.lockEnabled
                  : current.lockEnabled,
              pinHash:
                typeof secCfg.pinHash === 'string' && secCfg.pinHash
                  ? secCfg.pinHash
                  : current.pinHash,
              pinChangedFromDefault:
                typeof secCfg.pinChangedFromDefault === 'boolean'
                  ? secCfg.pinChangedFromDefault
                  : current.pinChangedFromDefault,
              autoLockMinutes:
                typeof secCfg.autoLockMinutes === 'number'
                  ? secCfg.autoLockMinutes
                  : current.autoLockMinutes,
              hideCostPriceForStaff:
                typeof secCfg.hideCostPriceForStaff === 'boolean'
                  ? secCfg.hideCostPriceForStaff
                  : current.hideCostPriceForStaff,
            }
          : {}),
      };

      await saveSecuritySettings(nextSettings);
      try {
        localStorage.setItem('dmpro_theme_mode', resolvedTheme);
      } catch {
        // ignore storage errors
      }
    }
  }

  return {
    productsCount,
    invoicesCount,
    quotesCount,
    restoredImagesCount,
  };
}

export async function exportFullBackupJson(): Promise<string> {
  const data = await collectFullBackupSnapshot();
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 3,
      products: data.products,
      invoices: data.invoices,
      customerQuotes: data.customerQuotes,
      quotes: data.quotes,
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
      storeProfile: {
        storeName: data.settings.storeName,
        ownerName: data.settings.ownerName,
        storePhone: data.settings.storePhone,
        storeAddress: data.settings.storeAddress,
        storeLogo: data.settings.storeLogo,
        invoiceFooterNote: data.settings.invoiceFooterNote,
        qrPaymentEnabled: data.settings.qrPaymentEnabled,
        qrMode: data.settings.qrMode,
        bankBin: data.settings.bankBin,
        bankName: data.settings.bankName,
        bankAccountNumber: data.settings.bankAccountNumber,
        bankAccountName: data.settings.bankAccountName,
        customBankQrImage: data.settings.customBankQrImage,
        pinnedNavIds: data.settings.pinnedNavIds,
        themeMode: data.settings.themeMode || 'dark',
      },
    },
    null,
    2
  );
}

export async function importFullBackupJson(jsonStr: string): Promise<void> {
  const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
  await applyRestoredBackupPayload(parsed, {
    mode: 'replace',
    restoreSecurityLock: false,
  });
}
