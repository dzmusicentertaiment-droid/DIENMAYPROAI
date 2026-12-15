import React from 'react';
import {
  BookOpen,
  Boxes,
  Building2,
  Cloud,
  Globe,
  Megaphone,
  PackagePlus,
  Receipt,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { ActiveTab, APP_VERSION, InventorySubTab } from '../types/inventory';

interface UserGuideViewProps {
  onNavigate: (tab: ActiveTab, subTab?: InventorySubTab) => void;
}

export const UserGuideView: React.FC<UserGuideViewProps> = ({ onNavigate }) => {
  const sections: Array<{
    title: string;
    icon: React.ComponentType<{ className?: string }>;
    steps: string[];
    actionLabel: string;
    tab: ActiveTab;
    subTab?: InventorySubTab;
  }> = [
    {
      title: '1. Nhập hàng vào kho (5 ảnh + AI + Serial + Bill nhập)',
      icon: PackagePlus,
      steps: [
        'Chụp tối đa 5 ảnh sản phẩm (ảnh #1 làm ảnh đại diện khi bán và đăng bài).',
        'Chọn rõ "Hàng của cửa hàng" (cộng vào tồn kho shop) hoặc "Hàng của đối tác" (lưu riêng ở mục Hàng hóa đối tác để không lẫn với tồn kho của mình).',
        'Gõ mã Model rồi bấm "AI Lấy Thông Số Google" để tự điền mô tả cấu hình và gợi ý bảo hành, kiểm tra lại rồi bấm Lưu.',
        'Nhập hoặc dùng nút Quét mã vạch camera để thêm nhiều số Serial/IMEI cùng lúc.',
        'Chụp ảnh hóa đơn/phiếu nhập nhà cung cấp ở mục 6 để lưu đối chiếu lâu dài.',
      ],
      actionLabel: 'Mở Nhập kho',
      tab: 'import',
    },
    {
      title: '2. Bán hàng, Phụ kiện & Xuất hóa đơn PDF / WiFi',
      icon: Receipt,
      steps: [
        'Chọn tab "Tất cả" hoặc lọc theo chủng loại để thấy toàn bộ sản phẩm đang còn tồn trong kho.',
        'Có thể bán 1 máy hoặc bấm "Thêm máy vào đơn" để gom nhiều sản phẩm vào chung 1 hóa đơn.',
        'Mục Phụ kiện cho phép thêm/bớt/chỉnh giá và lưu sẵn mẫu phụ kiện dùng lại cho các lần sau.',
        'Chọn phương thức thanh toán (Tiền mặt, Chuyển khoản, Thẻ hoặc tách nhiều phương thức); VietQR cuối bill tự tính theo số tiền còn phải thu.',
        'Với máy lạnh, hóa đơn tự động in lưu ý công lắp đặt & vật tư kèm SĐT thợ cộng tác viên.',
      ],
      actionLabel: 'Mở Bán hàng',
      tab: 'sale',
    },
    {
      title: '3. Sửa hóa đơn đã bán, Khách hàng & Bảo hành',
      icon: Boxes,
      steps: [
        'Vào "Đơn hàng & Bảo hành" hoặc "Khách hàng đã mua" -> bấm "Sửa đơn" để cập nhật tên/SĐT, đổi giá, thêm/bớt phụ kiện hoặc đổi Serial.',
        'Khi sửa hoặc hủy đơn có lý do, tồn kho và trạng thái Serial tự động hoàn/trừ chính xác và ghi vào Lịch sử kho.',
        'Hệ thống tự hiển thị cảnh báo các sản phẩm sắp hết hạn bảo hành (≤ 30 ngày) để tiện chăm sóc khách.',
      ],
      actionLabel: 'Xem Đơn & Bảo hành',
      tab: 'inventory',
      subTab: 'lich_su',
    },
    {
      title: '4. Quản lý Doanh thu & Check lời bằng tay',
      icon: TrendingUp,
      steps: [
        'Lọc doanh thu tổng theo Tuần, Tháng, Năm hoặc Toàn bộ.',
        'Bấm "Check lời bằng tay" trên từng hóa đơn để nhập tiền thực thu, phí ship thực tế, chi phí phát sinh/sai số và chốt số lãi ròng.',
        'Bấm "Xem & Xuất Báo Cáo PDF" để tải file PDF báo cáo doanh thu hoặc in qua máy in WiFi.',
      ],
      actionLabel: 'Mở Doanh thu',
      tab: 'inventory',
      subTab: 'doanh_thu',
    },
    {
      title: '5. Nhân viên đối tác siêu thị & Thợ cộng tác viên',
      icon: Building2,
      steps: [
        'Lưu danh bạ nhân viên đối tác các siêu thị (ĐMX, Nguyễn Kim, Chợ Lớn...) để gọi điện hoặc nhắn Zalo nhanh.',
        'Lưu thợ cộng tác viên lắp đặt máy lạnh để tự động in liên hệ trên bill máy lạnh.',
      ],
      actionLabel: 'Mở Đối tác siêu thị',
      tab: 'inventory',
      subTab: 'doi_tac_sieu_thi',
    },
    {
      title: '6. AI Đăng Facebook / Zalo & List Ưu Đãi',
      icon: Megaphone,
      steps: [
        'AI viết bài lẻ và Đăng Nhóm Facebook đều tìm được toàn bộ sản phẩm trong kho (không giới hạn 8–10 sản phẩm).',
        'Chọn nhanh các ưu đãi / quà tặng từ checklist có sẵn (hoặc thêm mới ưu đãi riêng của shop) để tự chèn vào bài viết.',
      ],
      actionLabel: 'Mở Đăng FB/Zalo',
      tab: 'social',
    },
    {
      title: '7. Google Site, Google Drive & An toàn dữ liệu',
      icon: Cloud,
      steps: [
        'Dữ liệu nhập kho, ảnh và hóa đơn được lưu ngay trong bộ nhớ trình duyệt (IndexedDB) trên thiết bị — tắt mạng hay đóng app mở lại không bị mất.',
        'Tuy nhiên, nếu xóa dữ liệu trình duyệt, gỡ app hoặc đổi điện thoại, dữ liệu cục bộ sẽ mất nếu chưa sao lưu.',
        'Nên vào mục "Google Drive & Photos" định kỳ để đồng bộ toàn bộ database & ảnh lên Google Drive/Photos cá nhân hoặc tải file dự phòng .json.',
      ],
      actionLabel: 'Mở Google Drive & Photos',
      tab: 'inventory',
      subTab: 'dong_bo_google',
    },
  ];

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-amber-700 dark:text-[#FACC15]" />
            <span>Hướng Dẫn Sử Dụng Ứng Dụng</span>
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
            Phiên bản phần mềm: <strong className="text-amber-700 dark:text-[#FACC15] font-mono">{APP_VERSION}</strong> · Cửa hàng Điện máy siêu rẽ
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('inventory', 'google_site')}
            className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1.5"
          >
            <Globe className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
            <span>Google Site</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('inventory', 'cai_dat')}
            className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1.5"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
            <span>Bảo mật &amp; Phân quyền</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {sections.map((sec) => {
          const Icon = sec.icon;
          return (
            <section
              key={sec.title}
              className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white flex items-center gap-2">
                  <Icon className="w-4 h-4 text-amber-700 dark:text-[#FACC15] shrink-0" />
                  <span>{sec.title}</span>
                </h3>
                <ul className="space-y-1.5 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                  {sec.steps.map((step, i) => (
                    <li key={i}>• {step}</li>
                  ))}
                </ul>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => onNavigate(sec.tab, sec.subTab)}
                  className="min-h-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3.5 py-1.5 text-xs font-bold text-amber-700 dark:text-[#FACC15]"
                >
                  {sec.actionLabel}
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
