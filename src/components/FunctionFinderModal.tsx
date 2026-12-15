import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Boxes,
  Building2,
  Cloud,
  Database,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Globe,
  History,
  KeyRound,
  LayoutGrid,
  Megaphone,
  PackagePlus,
  Receipt,
  Search,
  ShieldCheck,
  TrendingUp,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { ActiveTab, APP_VERSION, InventorySubTab } from '../types/inventory';
import { normalizeVietnameseText } from '../utils/format';

interface FunctionFinderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (tab: ActiveTab, subTab?: InventorySubTab) => void;
}

interface AppFunctionItem {
  id: string;
  title: string;
  description: string;
  keywords: string;
  tab: ActiveTab;
  subTab?: InventorySubTab;
  icon: React.ComponentType<{ className?: string }>;
}

const APP_FUNCTIONS: AppFunctionItem[] = [
  {
    id: 'menu_hub',
    title: 'Kho chức năng (Menu Icon) & Sửa thanh điều hướng',
    description: 'Xem toàn bộ chức năng dạng lưới biểu tượng trực quan và tùy chỉnh 4 nút ghim dưới đáy',
    keywords: 'menu chinh kho ung dung icon sua thanh dieu huong',
    tab: 'menu',
    icon: LayoutGrid,
  },
  {
    id: 'import',
    title: 'Nhập hàng vào kho (5 ảnh & AI)',
    description: 'Chụp ảnh máy, AI lấy thông số Google, nhập giá vốn, serial và chụp bill nhập',
    keywords: 'nhap kho hang hoa chup anh ai serial imei bill nhap',
    tab: 'import',
    icon: PackagePlus,
  },
  {
    id: 'sale',
    title: 'Bán hàng & Xuất hóa đơn PDF / WiFi',
    description: 'Chọn sản phẩm, gắn phụ kiện, chọn Serial, tạo VietQR và in hóa đơn',
    keywords: 'ban hang xuat hoa don pdf in wifi bao gia tam phu kien vietqr cong no',
    tab: 'sale',
    icon: Receipt,
  },
  {
    id: 'inventory_goods',
    title: 'Kho hàng hóa cửa hàng',
    description: 'Lọc còn hàng/đã bán/đang giao/bảo hành/lỗi, xem tồn kho thực tế của cửa hàng',
    keywords: 'kho hang ton kho hang hoa cua hang sua san pham serial loc trang thai',
    tab: 'inventory',
    subTab: 'hang_hoa',
    icon: Boxes,
  },
  {
    id: 'inventory_partner_goods',
    title: 'Hàng hóa của đối tác (Tách riêng kho)',
    description: 'Quản lý các mặt hàng gửi bán của đối tác, không tính vào hàng tồn của shop',
    keywords: 'hang hoa doi tac ky gui gui ban khong phai cua hang tach kho',
    tab: 'inventory',
    subTab: 'hang_doi_tac',
    icon: Users,
  },
  {
    id: 'revenue',
    title: 'Quản lý Doanh thu & Check lời bằng tay',
    description: 'Xem doanh thu Tuần / Tháng / Năm, trừ ship/sai số check lãi thực và xuất PDF',
    keywords: 'doanh thu loi nhuan lai rong check loi bang tay bao cao pdf tuan thang nam',
    tab: 'inventory',
    subTab: 'doanh_thu',
    icon: TrendingUp,
  },
  {
    id: 'orders_warranty',
    title: 'Đơn khách đã mua, Sửa hóa đơn & Bảo hành',
    description: 'Tìm hóa đơn cũ, sửa đơn đã bán, tra cứu Serial và cảnh báo sắp hết hạn bảo hành',
    keywords: 'hoa don da ban sua hoa don don khach mua bao hanh serial',
    tab: 'inventory',
    subTab: 'lich_su',
    icon: History,
  },
  {
    id: 'customers',
    title: 'Database Khách hàng đã mua',
    description: 'Danh sách khách hàng, số lần mua, tổng chi tiêu, lịch sử đơn và lên đơn mới',
    keywords: 'khach hang database lich su mua hang ghi chu khach quen',
    tab: 'inventory',
    subTab: 'khach_hang',
    icon: Users,
  },
  {
    id: 'supermarket_partners',
    title: 'Nhân viên đối tác siêu thị',
    description: 'Lưu thông tin nhân viên ĐMX, Nguyễn Kim, Chợ Lớn... để trao đổi nguồn hàng',
    keywords: 'doi tac sieu thi nhan vien dien may xanh nguyen kim cho lon',
    tab: 'inventory',
    subTab: 'doi_tac_sieu_thi',
    icon: Building2,
  },
  {
    id: 'installers',
    title: 'Cộng tác viên lắp đặt máy lạnh',
    description: 'Quản lý thợ lắp đặt máy lạnh để tự động in liên hệ trên bill máy lạnh',
    keywords: 'cong tac vien tho lap dat may lanh dieu hoa',
    tab: 'inventory',
    subTab: 'cong_tac_vien',
    icon: Wrench,
  },
  {
    id: 'social',
    title: 'AI Đăng bài Facebook / Zalo',
    description: 'Tìm tất cả sản phẩm kho, chọn list ưu đãi quà tặng và tạo bài đăng Zalo / FB',
    keywords: 'dang bai facebook zalo ai viet bai uu dai qua tang nhom facebook',
    tab: 'social',
    icon: Megaphone,
  },
  {
    id: 'quotes',
    title: 'Bảng giá đại lý (Excel & Ảnh)',
    description: 'Mở file Excel và ảnh bảng giá nhà phân phối, tính nhanh giá bán theo % lời',
    keywords: 'bang gia dai ly excel anh nha phan phoi',
    tab: 'quotes',
    icon: FileSpreadsheet,
  },
  {
    id: 'import_bills',
    title: 'Kho lưu Bill nhập hàng',
    description: 'Tra cứu ảnh hóa đơn nhập từ nhà cung cấp theo mã bill hoặc ngày nhập',
    keywords: 'bill nhap hang phieu nhap nha cung cap',
    tab: 'inventory',
    subTab: 'bill_nhap',
    icon: FileText,
  },
  {
    id: 'assets',
    title: 'Tài sản cửa hàng',
    description: 'Quản lý tài sản nội bộ, ghi nhận lịch sử sửa chữa và khấu hao',
    keywords: 'tai san cua hang sua chua khau hao',
    tab: 'inventory',
    subTab: 'tai_san',
    icon: Database,
  },
  {
    id: 'stock_audit',
    title: 'Lịch sử nhập / xuất / điều chỉnh kho',
    description: 'Nhật ký người thao tác, sửa giá, xuất đơn, chỉnh sửa hoặc hủy hóa đơn',
    keywords: 'lich su kho nhat ky thao tac kiem ke',
    tab: 'inventory',
    subTab: 'lich_su_kho',
    icon: History,
  },
  {
    id: 'brand_warranties',
    title: 'Tổng đài & Chính sách bảo hành hãng',
    description: 'Tra cứu & gọi nhanh 23 tổng đài hãng (Samsung, LG, Electrolux, Aqua, Casper, Karofi...)',
    keywords: 'tong dai bao hanh hang hotline samsung lg sony daikin panasonic tcl electrolux xiaomi hafele karofi livotec bluestone sunhouse speedqueen kangaroo aqua toshiba sharp hisense casper coocaa sanaky tefal',
    tab: 'inventory',
    subTab: 'bao_hanh_hang',
    icon: Award,
  },
  {
    id: 'google_site',
    title: 'Quản lý Google Site bán hàng',
    description: 'Đăng danh mục sản phẩm lên link web công khai & mã QR cho khách xem hàng',
    keywords: 'google site web ban hang catalog link khach xem',
    tab: 'inventory',
    subTab: 'google_site',
    icon: Globe,
  },
  {
    id: 'backup_chuyen_may',
    title: 'Backup 1 file duy nhất (Chuyển máy + Toàn bộ ảnh)',
    description: 'Gom toàn bộ kho, hóa đơn, báo giá, logo và ảnh sản phẩm vào 1 file duy nhất để chuyển sang máy mới',
    keywords: 'backup 1 file duy nhat chuyen may sang may moi anh du lieu khoi phuc zalo dmpro json',
    tab: 'inventory',
    subTab: 'backup_chuyen_may',
    icon: FileArchive,
  },
  {
    id: 'google_sync',
    title: 'Đồng bộ Google Drive & Google Photos',
    description: 'Sao lưu toàn bộ dữ liệu kho và ảnh sản phẩm lên tài khoản Google cá nhân',
    keywords: 'dong bo google drive photos sao luu khoi phuc backup',
    tab: 'inventory',
    subTab: 'dong_bo_google',
    icon: Cloud,
  },
  {
    id: 'guide',
    title: `Hướng dẫn sử dụng app (${APP_VERSION})`,
    description: 'Hướng dẫn từng bước nhập kho, bán hàng, sửa đơn, check lời và sao lưu an toàn',
    keywords: 'huong dan su dung app giup do mat du lieu dienmaypro',
    tab: 'inventory',
    subTab: 'huong_dan',
    icon: BookOpen,
  },
  {
    id: 'quan_tri_key',
    title: 'Trang Quản trị Key & Bán App (Admin)',
    description: 'Tạo Key bán App, xem mã máy (Device ID), gia hạn, gỡ máy, khóa Key hoặc nhập Key Admin 20041987',
    keywords: 'quan tri key ban quyen ban app admin 20041987 dung thu 09101990 gia han go may khoa key device id key full',
    tab: 'inventory',
    subTab: 'quan_tri_key',
    icon: KeyRound,
  },
  {
    id: 'settings',
    title: 'Giao diện Sáng/Tối, Logo, Tên shop & Bảo mật',
    description: 'Chuyển giao diện Sáng / Tối, đổi Logo, tên cửa hàng, Key bán App, danh mục và PIN',
    keywords: 'cai dat giao dien sang toi light dark theme che do nen cua hang logo doi ten shop rename cua hang loi cam on pin van tay phan quyen an gia von danh muc sua danh muc xoa danh muc backup key ban quyen ban app kich hoat',
    tab: 'inventory',
    subTab: 'cai_dat',
    icon: ShieldCheck,
  },
];

export const FunctionFinderModal: React.FC<FunctionFinderModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = normalizeVietnameseText(query.trim());
    if (!q) return APP_FUNCTIONS;
    return APP_FUNCTIONS.filter((fn) =>
      normalizeVietnameseText(`${fn.title} ${fn.description} ${fn.keywords}`).includes(q)
    );
  }, [query]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 dark:bg-black/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4 pt-10"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col max-h-[84vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-3.5 sm:p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-2.5">
          <Search className="w-5 h-5 text-amber-600 dark:text-[#FACC15] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm nhanh chức năng (VD: doanh thu, sửa đơn, siêu thị, hướng dẫn...)"
            className="flex-1 bg-transparent text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none"
          />
          <span className="hidden sm:inline text-[11px] font-mono text-zinc-500 dark:text-zinc-400 shrink-0">
            {APP_VERSION}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white shrink-0"
            aria-label="Đóng tìm chức năng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-600 dark:text-zinc-400">
              Không tìm thấy chức năng khớp với &ldquo;{query}&rdquo;.
            </div>
          ) : (
            results.map((fn) => {
              const Icon = fn.icon;
              return (
                <button
                  key={fn.id}
                  type="button"
                  onClick={() => {
                    onNavigate(fn.tab, fn.subTab);
                    setQuery('');
                    onClose();
                  }}
                  className="w-full text-left rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 hover:border-[#FACC15] p-3 flex items-center gap-3 transition min-h-[58px]"
                >
                  <div className="w-10 h-10 rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 flex items-center justify-center text-amber-600 dark:text-[#FACC15] shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-zinc-900 dark:text-white truncate">{fn.title}</div>
                    <div className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-1 mt-0.5">{fn.description}</div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
