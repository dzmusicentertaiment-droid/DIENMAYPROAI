import React from 'react';
import {
  Award,
  BookOpen,
  Boxes,
  Building2,
  ClipboardList,
  Cloud,
  Database,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Globe,
  History,
  KeyRound,
  Megaphone,
  PackagePlus,
  Receipt,
  ShieldCheck,
  TrendingUp,
  Users,
  Wrench,
} from 'lucide-react';
import { ActiveTab, InventorySubTab, LicenseFeatureScope } from '../types/inventory';

export type MenuGroupId = 'sales_money' | 'warehouse' | 'marketing_partner' | 'system';

export interface AppMenuEntry {
  id: string;
  label: string;
  shortLabel: string;
  group: MenuGroupId;
  tab: ActiveTab;
  subTab?: InventorySubTab;
  requiredScope?: LicenseFeatureScope;
  icon: React.ComponentType<{ className?: string }>;
  iconBoxClass: string;
  keywords: string;
}

export const MENU_GROUPS: Array<{ id: MenuGroupId; title: string }> = [
  { id: 'sales_money', title: 'Quản lý tiền & Bán hàng' },
  { id: 'warehouse', title: 'Quản lý kho & Nhập hàng' },
  { id: 'marketing_partner', title: 'Kênh bán hàng & Đối tác' },
  { id: 'system', title: 'Hệ thống, Đồng bộ & Cài đặt' },
];

export const DEFAULT_PINNED_NAV_IDS: string[] = ['import', 'sale', 'hang_hoa', 'social'];

export const APP_MENU_ENTRIES: AppMenuEntry[] = [
  // Group 1: Quản lý tiền & Bán hàng
  {
    id: 'sale',
    label: 'Bán hàng & In Bill',
    shortLabel: 'Bán hàng',
    group: 'sales_money',
    tab: 'sale',
    requiredScope: 'sale',
    icon: Receipt,
    iconBoxClass: 'bg-[#FACC15]/20 dark:bg-[#FACC15]/15 text-amber-700 dark:text-[#FACC15] border-amber-500/40 dark:border-[#FACC15]/30',
    keywords: 'ban hang tao don hoa don in bill pdf bao gia tam',
  },
  {
    id: 'doanh_thu',
    label: 'Doanh thu & Lời tay',
    shortLabel: 'Doanh thu',
    group: 'sales_money',
    tab: 'inventory',
    subTab: 'doanh_thu',
    requiredScope: 'revenue',
    icon: TrendingUp,
    iconBoxClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
    keywords: 'doanh thu loi nhuan check loi tay bao cao tuan thang nam pdf',
  },
  {
    id: 'lich_su',
    label: 'Đơn hàng & Bảo hành',
    shortLabel: 'Đơn hàng',
    group: 'sales_money',
    tab: 'inventory',
    subTab: 'lich_su',
    requiredScope: 'sale',
    icon: History,
    iconBoxClass: 'bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30',
    keywords: 'don hang hoa don da ban sua hoa don bao hanh serial',
  },
  {
    id: 'khach_hang',
    label: 'Khách hàng & Sổ nợ',
    shortLabel: 'Khách hàng',
    group: 'sales_money',
    tab: 'inventory',
    subTab: 'khach_hang',
    requiredScope: 'revenue',
    icon: Users,
    iconBoxClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30',
    keywords: 'khach hang da mua database so no cong no lich su mua',
  },
  {
    id: 'quotes',
    label: 'Bảng giá đại lý & AI',
    shortLabel: 'Bảng giá',
    group: 'sales_money',
    tab: 'quotes',
    requiredScope: 'quotes',
    icon: FileSpreadsheet,
    iconBoxClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30',
    keywords: 'bang gia dai ly excel anh ai tao bai fb zalo 10 20%',
  },

  // Group 2: Quản lý kho & Nhập hàng
  {
    id: 'import',
    label: 'Nhập hàng mới',
    shortLabel: 'Nhập kho',
    group: 'warehouse',
    tab: 'import',
    requiredScope: 'import',
    icon: PackagePlus,
    iconBoxClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    keywords: 'nhap kho hang moi chup anh ai model serial',
  },
  {
    id: 'hang_hoa',
    label: 'Kho hàng cửa hàng',
    shortLabel: 'Kho hàng',
    group: 'warehouse',
    tab: 'inventory',
    subTab: 'hang_hoa',
    requiredScope: 'inventory',
    icon: Boxes,
    iconBoxClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
    keywords: 'kho hang ton kho san pham cua hang danh muc',
  },
  {
    id: 'hang_doi_tac',
    label: 'Hàng hóa đối tác',
    shortLabel: 'Hàng đối tác',
    group: 'warehouse',
    tab: 'inventory',
    subTab: 'hang_doi_tac',
    requiredScope: 'inventory',
    icon: Users,
    iconBoxClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
    keywords: 'hang doi tac ky gui tach rieng kho',
  },
  {
    id: 'tai_san',
    label: 'Tài sản cửa hàng',
    shortLabel: 'Tài sản',
    group: 'warehouse',
    tab: 'inventory',
    subTab: 'tai_san',
    requiredScope: 'inventory',
    icon: Database,
    iconBoxClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-400 border-violet-500/30',
    keywords: 'tai san noi bo thiet bi khau hao sua chua',
  },
  {
    id: 'bill_nhap',
    label: 'Bill nhập hàng',
    shortLabel: 'Bill nhập',
    group: 'warehouse',
    tab: 'inventory',
    subTab: 'bill_nhap',
    requiredScope: 'inventory',
    icon: FileText,
    iconBoxClass: 'bg-yellow-500/20 dark:bg-yellow-500/15 text-amber-700 dark:text-yellow-300 border-amber-500/35 dark:border-yellow-500/30',
    keywords: 'bill nhap hang anh hoa don dau vao nha cung cap',
  },
  {
    id: 'lich_su_kho',
    label: 'Lịch sử kho',
    shortLabel: 'Lịch sử kho',
    group: 'warehouse',
    tab: 'inventory',
    subTab: 'lich_su_kho',
    requiredScope: 'inventory',
    icon: ClipboardList,
    iconBoxClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30',
    keywords: 'lich su kho nhat ky nhap xuat sua xoa kiem ke',
  },

  // Group 3: Kênh bán hàng & Đối tác
  {
    id: 'social',
    label: 'Đăng FB / Zalo AI',
    shortLabel: 'FB / Zalo',
    group: 'marketing_partner',
    tab: 'social',
    requiredScope: 'social',
    icon: Megaphone,
    iconBoxClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30',
    keywords: 'facebook zalo dang bai ai ban hang uu dai nhom',
  },
  {
    id: 'google_site',
    label: 'Google Site bán hàng',
    shortLabel: 'Google Site',
    group: 'marketing_partner',
    tab: 'inventory',
    subTab: 'google_site',
    requiredScope: 'google',
    icon: Globe,
    iconBoxClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-400 border-teal-500/30',
    keywords: 'google site web catalog link khach xem qr',
  },
  {
    id: 'doi_tac_sieu_thi',
    label: 'Đối tác siêu thị',
    shortLabel: 'Siêu thị',
    group: 'marketing_partner',
    tab: 'inventory',
    subTab: 'doi_tac_sieu_thi',
    requiredScope: 'inventory',
    icon: Building2,
    iconBoxClass: 'bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30',
    keywords: 'doi tac sieu thi dien may xanh nguyen kim nhan vien',
  },
  {
    id: 'bao_hanh_hang',
    label: 'Tổng đài bảo hành hãng',
    shortLabel: 'BH Hãng',
    group: 'marketing_partner',
    tab: 'inventory',
    subTab: 'bao_hanh_hang',
    requiredScope: 'inventory',
    icon: Award,
    iconBoxClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
    keywords: 'tong dai bao hanh hang hotline samsung lg sony daikin panasonic tcl electrolux xiaomi hafele karofi livotec bluestone sunhouse speedqueen kangaroo aqua toshiba sharp hisense casper coocaa sanaky tefal',
  },
  {
    id: 'cong_tac_vien',
    label: 'Thợ lắp đặt CTV',
    shortLabel: 'Thợ CTV',
    group: 'marketing_partner',
    tab: 'inventory',
    subTab: 'cong_tac_vien',
    requiredScope: 'inventory',
    icon: Wrench,
    iconBoxClass: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
    keywords: 'cong tac vien tho lap dat may lanh dien nuoc',
  },

  // Group 4: Hệ thống, Đồng bộ & Cài đặt
  {
    id: 'backup_chuyen_may',
    label: 'Backup 1 file chuyển máy',
    shortLabel: 'Backup 1 file',
    group: 'system',
    tab: 'inventory',
    subTab: 'backup_chuyen_may',
    icon: FileArchive,
    iconBoxClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    keywords: 'backup 1 file duy nhat chuyen may sang may moi anh du lieu khoi phuc zalo dmpro json',
  },
  {
    id: 'dong_bo_google',
    label: 'Google Drive & Photos',
    shortLabel: 'Đồng bộ',
    group: 'system',
    tab: 'inventory',
    subTab: 'dong_bo_google',
    requiredScope: 'google',
    icon: Cloud,
    iconBoxClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    keywords: 'dong bo google drive photos sao luu khoi phuc dam may',
  },
  {
    id: 'quan_tri_key',
    label: 'Quản trị Key & Bán App',
    shortLabel: 'Quản trị Key',
    group: 'system',
    tab: 'inventory',
    subTab: 'quan_tri_key',
    icon: KeyRound,
    iconBoxClass: 'bg-amber-500/20 dark:bg-[#FACC15]/15 text-amber-700 dark:text-[#FACC15] border-amber-500/45 dark:border-[#FACC15]/40',
    keywords: 'quan tri key ban quyen ban app admin 20041987 dung thu 09101990 gia han go may khoa key device id',
  },
  {
    id: 'cai_dat',
    label: 'Cài đặt, Giao diện & Logo',
    shortLabel: 'Cài đặt',
    group: 'system',
    tab: 'inventory',
    subTab: 'cai_dat',
    icon: ShieldCheck,
    iconBoxClass: 'bg-[#FACC15]/20 dark:bg-[#FACC15]/15 text-amber-700 dark:text-[#FACC15] border-amber-500/40 dark:border-[#FACC15]/30',
    keywords: 'cai dat giao dien sang toi light dark cua hang logo ten shop danh muc pin van tay phan quyen backup json key ban quyen',
  },
  {
    id: 'huong_dan',
    label: 'Hướng dẫn app',
    shortLabel: 'Hướng dẫn',
    group: 'system',
    tab: 'inventory',
    subTab: 'huong_dan',
    icon: BookOpen,
    iconBoxClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    keywords: 'huong dan su dung app giup do dienmaypro',
  },
];

export function resolvePinnedMenuEntries(pinnedIds?: string[]): AppMenuEntry[] {
  const raw = Array.isArray(pinnedIds) && pinnedIds.length === 4 ? pinnedIds : DEFAULT_PINNED_NAV_IDS;
  const resolved: AppMenuEntry[] = [];
  for (const id of raw) {
    const found = APP_MENU_ENTRIES.find((e) => e.id === id);
    if (found && !resolved.some((r) => r.id === found.id)) {
      resolved.push(found);
    }
  }
  for (const fallbackId of DEFAULT_PINNED_NAV_IDS) {
    if (resolved.length >= 4) break;
    const found = APP_MENU_ENTRIES.find((e) => e.id === fallbackId);
    if (found && !resolved.some((r) => r.id === found.id)) {
      resolved.push(found);
    }
  }
  return resolved.slice(0, 4);
}
