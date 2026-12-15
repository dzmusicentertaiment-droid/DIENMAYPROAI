import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Check,
  CloudUpload,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Link2,
  Loader2,
  Package,
  QrCode,
  Search,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_GOOGLE_SITE_CONFIG,
  getGoogleSiteConfig,
  getGoogleSyncManifest,
  saveGoogleSiteConfig,
  saveGoogleSyncManifest,
} from '../db/storage';
import {
  getProductConditionLabel,
  GoogleSiteConfig,
  ProductItem,
  PublicCatalogItem,
  PublicCatalogPayload,
  SecuritySettings,
} from '../types/inventory';
import { formatVND } from '../utils/format';
import { getGoogleAccessToken } from '../utils/googleAuth';
import { buildGoogleSiteEmbedHtml, shrinkPhotoForEmbed } from '../utils/googleSiteHtml';
import { ensureDriveFolderHierarchy, uploadHtmlToDrive } from '../utils/googleSync';
import { PublicCatalogView } from './PublicCatalogView';

interface GoogleSiteManagerViewProps {
  products: ProductItem[];
  categories: string[];
  settings: SecuritySettings;
  onGoToGoogleSync: () => void;
}

export const GoogleSiteManagerView: React.FC<GoogleSiteManagerViewProps> = ({
  products,
  categories,
  settings,
  onGoToGoogleSync,
}) => {
  const [config, setConfig] = useState<GoogleSiteConfig>(DEFAULT_GOOGLE_SITE_CONFIG);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [filterCat, setFilterCat] = useState('Tất cả');
  const [searchQuery, setSearchQuery] = useState('');
  const [includeImagesInEmbed, setIncludeImagesInEmbed] = useState(true);

  const [qrDataUrl, setQrDataUrl] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [copyingEmbed, setCopyingEmbed] = useState(false);
  const [savingToDrive, setSavingToDrive] = useState(false);
  const [confirmOverwriteDriveHtml, setConfirmOverwriteDriveHtml] = useState(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [previewPayload, setPreviewPayload] = useState<PublicCatalogPayload | null>(null);

  useEffect(() => {
    getGoogleSiteConfig()
      .then((loaded) => {
        setConfig(loaded);
        setLoadingConfig(false);
      })
      .catch(() => setLoadingConfig(false));
  }, []);

  const catalogUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/?catalog=1';
    return `${window.location.origin}/?catalog=1`;
  }, []);

  const shareTargetUrl = useMemo(() => {
    const trimmed = config.siteUrl.trim();
    return trimmed || catalogUrl;
  }, [config.siteUrl, catalogUrl]);

  useEffect(() => {
    let cancelled = false;
    if (!shareTargetUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(shareTargetUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#09090B', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [shareTargetUrl]);

  const merchandiseProducts = useMemo(
    () => products.filter((p) => p.assetType === 'hang_hoa'),
    [products]
  );

  const eligibleProducts = useMemo(() => {
    const selectedSet = new Set(config.selectedProductIds || []);
    return merchandiseProducts.filter((p) => {
      if (config.onlyInStock && p.quantity <= 0) return false;
      if (config.customSelection) {
        return selectedSet.has(p.id);
      }
      return true;
    });
  }, [merchandiseProducts, config.onlyInStock, config.customSelection, config.selectedProductIds]);

  const filteredMerchandise = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return merchandiseProducts.filter((p) => {
      if (config.onlyInStock && p.quantity <= 0) return false;
      if (filterCat !== 'Tất cả' && p.category !== filterCat) return false;
      if (!q) return true;
      return (
        p.model.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [merchandiseProducts, config.onlyInStock, filterCat, searchQuery]);

  const updateAndSaveConfig = async (next: GoogleSiteConfig) => {
    setConfig(next);
    await saveGoogleSiteConfig(next);
  };

  const copyText = async (key: string, text: string, successText?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      if (successText) {
        setStatusBanner({ kind: 'success', text: successText });
      }
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      setStatusBanner({
        kind: 'error',
        text: 'Trình duyệt không cho phép tự động sao chép. Vui lòng bôi đen và copy thủ công.',
      });
    }
  };

  const buildPublicPayload = async (compressThumbnails: boolean): Promise<PublicCatalogPayload> => {
    const items: PublicCatalogItem[] = [];
    for (const p of eligibleProducts) {
      let photos = p.photos.slice(0, 3);
      if (compressThumbnails && photos[0]) {
        const shrunk = await shrinkPhotoForEmbed(photos[0], 420, 0.64);
        photos = shrunk ? [shrunk] : [];
      }
      items.push({
        id: p.id,
        category: p.category,
        model: p.model,
        description: p.description,
        photos,
        intendedPrice: p.intendedPrice,
        warrantyMonths: p.warrantyMonths,
        condition: p.condition,
        quantity: p.quantity,
      });
    }
    return {
      updatedAt: new Date().toISOString(),
      storeName: settings.storeName || 'Điện máy siêu rẽ',
      storePhone: settings.storePhone || '09.33333.253 - 09.33333.493',
      storeAddress: settings.storeAddress || '334 Phú Định P.Phú Định HCM',
      storeLogo: settings.storeLogo,
      googleSiteUrl: config.siteUrl.trim() || undefined,
      headline: config.headline.trim() || 'Sản Phẩm Điện Máy Chính Hãng — Giá Kho Siêu Rẻ',
      introText: config.introText.trim(),
      showPrices: config.showPrices,
      items,
    };
  };

  const handleSaveSiteLinks = async () => {
    await saveGoogleSiteConfig(config);
    setStatusBanner({
      kind: 'success',
      text: 'Đã lưu cấu hình & link Google Site của cửa hàng.',
    });
  };

  const handlePublishLiveCatalog = async () => {
    if (eligibleProducts.length === 0) {
      setStatusBanner({
        kind: 'error',
        text: 'Chưa có sản phẩm nào được chọn để đưa lên Google Site. Hãy kiểm tra bộ lọc tồn kho hoặc danh sách sản phẩm.',
      });
      return;
    }
    setPublishing(true);
    setStatusBanner(null);
    try {
      const payload = await buildPublicPayload(true);
      const resp = await fetch('/api/public-catalog/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        updatedAt?: string;
        itemCount?: number;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Không thể xuất bản danh mục lên web.');
      }
      const nextCfg: GoogleSiteConfig = {
        ...config,
        lastPublishedAt: data.updatedAt || new Date().toISOString(),
      };
      await updateAndSaveConfig(nextCfg);
      setStatusBanner({
        kind: 'success',
        text: `Đã xuất bản ${data.itemCount ?? eligibleProducts.length} sản phẩm lên trang công khai! Nếu bạn đã nhúng link vào Google Site, khách sẽ thấy ngay danh sách mới nhất.`,
      });
    } catch (err) {
      setStatusBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Lỗi khi xuất bản sản phẩm.',
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleCopyEmbedHtml = async () => {
    if (eligibleProducts.length === 0) {
      setStatusBanner({
        kind: 'error',
        text: 'Chưa có sản phẩm nào để tạo mã nhúng.',
      });
      return;
    }
    setCopyingEmbed(true);
    try {
      const payload = await buildPublicPayload(includeImagesInEmbed);
      const html = buildGoogleSiteEmbedHtml(payload, { includeImages: includeImagesInEmbed });
      await copyText(
        'embed_html',
        html,
        `Đã sao chép mã nhúng HTML (${eligibleProducts.length} sản phẩm). Mở Google Sites > Chèn > Nhúng > Mã nhúng và dán vào là xong!`
      );
    } finally {
      setCopyingEmbed(false);
    }
  };

  const handleDownloadHtmlFile = async () => {
    if (eligibleProducts.length === 0) {
      setStatusBanner({ kind: 'error', text: 'Chưa có sản phẩm nào để xuất file.' });
      return;
    }
    const payload = await buildPublicPayload(includeImagesInEmbed);
    const html = buildGoogleSiteEmbedHtml(payload, { includeImages: includeImagesInEmbed });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Catalogue_DienMaySieuRe_${new Date().toISOString().slice(0, 10)}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveHtmlToDrive = async (confirmedOverwrite = false) => {
    const token = await getGoogleAccessToken();
    if (!token) {
      setStatusBanner({
        kind: 'info',
        text: 'Bạn chưa đăng nhập Google trong phiên này. Hãy vào mục Google Drive & Photos đăng nhập 1 chạm rồi lưu lại.',
      });
      return;
    }
    if (config.driveHtmlFileId && !confirmedOverwrite) {
      setConfirmOverwriteDriveHtml(true);
      return;
    }
    setSavingToDrive(true);
    setConfirmOverwriteDriveHtml(false);
    try {
      const manifest = await getGoogleSyncManifest();
      const ensured = await ensureDriveFolderHierarchy(token, manifest);
      await saveGoogleSyncManifest(ensured);

      const payload = await buildPublicPayload(includeImagesInEmbed);
      const html = buildGoogleSiteEmbedHtml(payload, { includeImages: includeImagesInEmbed });
      const uploaded = await uploadHtmlToDrive(
        token,
        ensured.driveRootFolderId!,
        'Catalogue_GoogleSite_DienMaySieuRe.html',
        html,
        config.driveHtmlFileId
      );
      const nextCfg: GoogleSiteConfig = {
        ...config,
        driveHtmlFileId: uploaded.id,
        driveHtmlWebViewLink: uploaded.webViewLink,
      };
      await updateAndSaveConfig(nextCfg);
      setStatusBanner({
        kind: 'success',
        text: 'Đã lưu file HTML trưng bày sản phẩm vào thư mục DienMaySieuRe_Sync trên Google Drive.',
      });
    } catch (err) {
      setStatusBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể lưu file HTML lên Google Drive.',
      });
    } finally {
      setSavingToDrive(false);
    }
  };

  const handleToggleProductSelection = (id: string) => {
    const current = new Set(config.selectedProductIds || []);
    if (current.has(id)) {
      current.delete(id);
    } else {
      current.add(id);
    }
    updateAndSaveConfig({
      ...config,
      customSelection: true,
      selectedProductIds: Array.from(current),
    });
  };

  const handleOpenPreview = async () => {
    const payload = await buildPublicPayload(false);
    setPreviewPayload(payload);
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = 'QR_GoogleSite_DienMaySieuRe.png';
    a.click();
  };

  const inviteMessage = `Kính mời anh/chị xem bảng sản phẩm & giá kho đang bán tại ${
    settings.storeName || 'Điện máy siêu rẽ'
  }:\n${shareTargetUrl}\n\nHotline / Zalo tư vấn: ${
    settings.storePhone || '09.33333.253 - 09.33333.493'
  }\nĐịa chỉ: ${settings.storeAddress || '334 Phú Định P.Phú Định HCM'}`;

  if (loadingConfig) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center text-xs text-zinc-600 dark:text-zinc-400">
        Đang tải cấu hình Google Site...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Hero Card */}
      <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-amber-700 dark:text-[#FACC15]" />
            <h2 className="text-base sm:text-lg font-extrabold text-zinc-900 dark:text-white">
              Quản lý Google Site &amp; Trang Trưng Bày Sản Phẩm Cho Khách
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
            Đưa toàn bộ sản phẩm đang bán trong kho lên Google Site hoặc link web công khai. Khách hàng chỉ cần mở đúng 1 đường link là xem được hết mặt hàng, hình ảnh, giá bán và liên hệ đặt mua ngay.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleOpenPreview}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-4 py-2 text-xs font-bold text-zinc-900 dark:text-white"
          >
            <Eye className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
            <span>Xem trước giao diện khách</span>
          </button>

          <button
            type="button"
            disabled={publishing}
            onClick={handlePublishLiveCatalog}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2 text-xs sm:text-sm font-extrabold text-zinc-950 disabled:opacity-60"
          >
            {publishing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>Xuất bản lên Google Site ({eligibleProducts.length} SP)</span>
          </button>
        </div>
      </section>

      {statusBanner && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
            statusBanner.kind === 'error'
              ? 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-200'
              : statusBanner.kind === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-yellow-500/10 border-amber-300 dark:border-yellow-500/30 text-amber-800 dark:text-yellow-200'
          }`}
        >
          <span>{statusBanner.text}</span>
          {statusBanner.kind === 'info' && (
            <button
              type="button"
              onClick={onGoToGoogleSync}
              className="shrink-0 rounded-lg bg-[#FACC15] px-3 py-1.5 text-xs font-extrabold text-zinc-950"
            >
              Mở Google Drive
            </button>
          )}
        </div>
      )}

      {/* Main 2-column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Google Site Link + QR + Embed Methods */}
        <div className="lg:col-span-5 space-y-5">
          {/* Store Google Site URL & QR */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                <Link2 className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                <span>Link Google Site gửi khách hàng</span>
              </h3>
              <a
                href="https://sites.google.com/new"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-[#FACC15] hover:underline"
              >
                <span>Mở Google Sites</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Link Google Site công khai của cửa hàng
                </label>
                <input
                  type="url"
                  value={config.siteUrl}
                  onChange={(e) => setConfig({ ...config, siteUrl: e.target.value })}
                  placeholder="VD: https://sites.google.com/view/dienmaysieure"
                  className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-xs sm:text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Link trang quản trị chỉnh sửa Google Site (tùy chọn)
                </label>
                <input
                  type="url"
                  value={config.editUrl || ''}
                  onChange={(e) => setConfig({ ...config, editUrl: e.target.value })}
                  placeholder="VD: https://sites.google.com/d/.../edit"
                  className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSaveSiteLinks}
                  className="min-h-[40px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3.5 py-1.5 text-xs font-extrabold text-zinc-950"
                >
                  Lưu link Google Site
                </button>
                {config.editUrl?.trim() && (
                  <a
                    href={config.editUrl.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200"
                  >
                    <span>Vào sửa Google Site</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>

            {/* Shareable QR & Quick Copy */}
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row items-center gap-4">
              {qrDataUrl ? (
                <div className="bg-white p-2 rounded-xl shrink-0">
                  <img
                    src={qrDataUrl}
                    alt="QR Code xem sản phẩm cửa hàng"
                    className="w-28 h-28 object-contain block"
                  />
                </div>
              ) : (
                <div className="w-28 h-28 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                  <QrCode className="w-8 h-8 text-zinc-400 dark:text-zinc-600" />
                </div>
              )}

              <div className="flex-1 min-w-0 space-y-2 w-full">
                <div className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  Link đang chia sẻ cho khách:
                </div>
                <div className="text-[11px] font-mono text-amber-700 dark:text-[#FACC15] bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 rounded-lg px-2.5 py-2 truncate">
                  {shareTargetUrl}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      copyText('share_url', shareTargetUrl, 'Đã sao chép link gửi khách hàng!')
                    }
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] px-2.5 py-1 text-xs font-bold text-zinc-900 dark:text-white"
                  >
                    {copiedKey === 'share_url' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                    )}
                    <span>Copy link</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        'invite_msg',
                        inviteMessage,
                        'Đã sao chép tin nhắn mời khách kèm link — dán vào Zalo hoặc Facebook ngay!'
                      )
                    }
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] px-2.5 py-1 text-xs font-bold text-zinc-900 dark:text-white"
                  >
                    {copiedKey === 'invite_msg' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <Send className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                    )}
                    <span>Copy tin nhắn gửi khách</span>
                  </button>

                  {qrDataUrl && (
                    <button
                      type="button"
                      onClick={handleDownloadQr}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] px-2.5 py-1 text-xs font-bold text-zinc-800 dark:text-zinc-200"
                    >
                      <Download className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                      <span>Tải mã QR</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* How to connect to Google Sites (3 integration ways) */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
              <Code2 className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
              <span>Đưa sản phẩm vào trang Google Sites</span>
            </h3>

            {/* Method 1: Live Embed URL */}
            <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-amber-700 dark:text-[#FACC15]">
                  Cách 1: Nhúng URL Tự Động Cập Nhật (Khuyên dùng)
                </div>
                {config.lastPublishedAt && (
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
                    Đã xuất bản
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Trong Google Sites, chọn <strong className="text-zinc-800 dark:text-zinc-200">Chèn → Nhúng → Theo URL</strong> và dán đường dẫn dưới đây 1 lần. Sau này khi có hàng mới, chỉ cần bấm <strong className="text-zinc-800 dark:text-zinc-200">Xuất bản lên Google Site</strong> là trang tự cập nhật.
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={catalogUrl}
                  className="flex-1 min-h-[38px] rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-[11px] font-mono text-zinc-800 dark:text-zinc-200"
                />
                <button
                  type="button"
                  onClick={() =>
                    copyText('catalog_url', catalogUrl, 'Đã sao chép URL nhúng Google Site!')
                  }
                  className="min-h-[38px] rounded-lg bg-[#FACC15] hover:bg-yellow-300 px-3 py-1 text-xs font-extrabold text-zinc-950 shrink-0"
                >
                  {copiedKey === 'catalog_url' ? 'Đã copy' : 'Copy URL'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={catalogUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-[#FACC15] hover:underline"
                >
                  <span>Mở trang trưng bày công khai</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            {/* Method 2: Standalone HTML Embed Code */}
            <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2.5">
              <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
                Cách 2: Dán Mã Nhúng HTML Trực Tiếp (Chèn → Nhúng → Mã nhúng)
              </div>
              <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeImagesInEmbed}
                  onChange={(e) => setIncludeImagesInEmbed(e.target.checked)}
                  className="w-4 h-4 accent-[#FACC15] rounded"
                />
                <span>Kèm ảnh sản phẩm thu nhỏ trong mã nhúng HTML</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={copyingEmbed}
                  onClick={handleCopyEmbedHtml}
                  className="min-h-[42px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] px-3 py-2 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center justify-center gap-1.5"
                >
                  {copyingEmbed ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-700 dark:text-[#FACC15]" />
                  ) : copiedKey === 'embed_html' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                  )}
                  <span>Copy Mã Nhúng HTML</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadHtmlFile}
                  className="min-h-[42px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] px-3 py-2 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                  <span>Tải file HTML</span>
                </button>
              </div>

              <button
                type="button"
                disabled={savingToDrive}
                onClick={() => handleSaveHtmlToDrive(false)}
                className="w-full min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] px-3 py-2 text-xs font-bold text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1.5"
              >
                {savingToDrive ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-700 dark:text-[#FACC15]" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                )}
                <span>Lưu file Catalogue HTML lên Google Drive</span>
              </button>

              {config.driveHtmlWebViewLink && (
                <a
                  href={config.driveHtmlWebViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <span>Mở file Catalogue đã lưu trên Google Drive</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Storefront Display Settings & Product Selector */}
        <div className="lg:col-span-7 space-y-5">
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white">
              Nội dung &amp; Tùy chọn hiển thị cho khách
            </h3>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Tiêu đề trang trưng bày
                </label>
                <input
                  type="text"
                  value={config.headline}
                  onChange={(e) => setConfig({ ...config, headline: e.target.value })}
                  onBlur={() => saveGoogleSiteConfig(config)}
                  className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm font-semibold text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Lời giới thiệu ngắn cho khách
                </label>
                <textarea
                  rows={2}
                  value={config.introText}
                  onChange={(e) => setConfig({ ...config, introText: e.target.value })}
                  onBlur={() => saveGoogleSiteConfig(config)}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-xs sm:text-sm text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <label className="flex items-center justify-between gap-2 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 cursor-pointer">
                  <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Chỉ đưa hàng còn tồn kho
                  </span>
                  <input
                    type="checkbox"
                    checked={config.onlyInStock}
                    onChange={(e) =>
                      updateAndSaveConfig({ ...config, onlyInStock: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#FACC15]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 cursor-pointer">
                  <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Hiển thị giá bán công khai
                  </span>
                  <input
                    type="checkbox"
                    checked={config.showPrices}
                    onChange={(e) =>
                      updateAndSaveConfig({ ...config, showPrices: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#FACC15]"
                  />
                </label>
              </div>
            </div>
          </section>

          {/* Product Picker */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white">
                  Sản phẩm đưa lên Google Site ({eligibleProducts.length} / {merchandiseProducts.length})
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Mặc định lấy tất cả hàng hóa phù hợp, hoặc chuyển sang chọn từng mã riêng.
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => updateAndSaveConfig({ ...config, customSelection: false })}
                  className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition ${
                    !config.customSelection
                      ? 'bg-[#FACC15] text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  Tự động tất cả
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const currentIds =
                      config.selectedProductIds && config.selectedProductIds.length > 0
                        ? config.selectedProductIds
                        : merchandiseProducts
                            .filter((p) => !config.onlyInStock || p.quantity > 0)
                            .map((p) => p.id);
                    updateAndSaveConfig({
                      ...config,
                      customSelection: true,
                      selectedProductIds: currentIds,
                    });
                  }}
                  className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition ${
                    config.customSelection
                      ? 'bg-[#FACC15] text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  Chọn thủ công
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Lọc theo tên máy, hãng..."
                  className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 pl-9 pr-3 py-1.5 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <select
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                aria-label="Lọc danh mục sản phẩm"
                className="min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
              >
                <option value="Tất cả">Tất cả danh mục</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {config.customSelection && (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    updateAndSaveConfig({
                      ...config,
                      customSelection: true,
                      selectedProductIds: filteredMerchandise.map((p) => p.id),
                    })
                  }
                  className="text-amber-700 dark:text-[#FACC15] font-bold hover:underline"
                >
                  Chọn tất cả đang lọc ({filteredMerchandise.length})
                </button>
                <span className="text-zinc-400 dark:text-zinc-600">·</span>
                <button
                  type="button"
                  onClick={() =>
                    updateAndSaveConfig({
                      ...config,
                      customSelection: true,
                      selectedProductIds: [],
                    })
                  }
                  className="text-zinc-600 dark:text-zinc-400 font-semibold hover:text-zinc-900 dark:hover:text-white"
                >
                  Bỏ chọn tất cả
                </button>
              </div>
            )}

            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {filteredMerchandise.length === 0 ? (
                <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-6 text-center text-xs text-zinc-600 dark:text-zinc-400">
                  Không có sản phẩm hàng hóa nào khớp với bộ lọc hiện tại.
                </div>
              ) : (
                filteredMerchandise.map((p) => {
                  const isIncluded = !config.customSelection
                    ? true
                    : (config.selectedProductIds || []).includes(p.id);
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        if (config.customSelection) {
                          handleToggleProductSelection(p.id);
                        }
                      }}
                      className={`rounded-xl border p-2.5 flex items-center gap-3 transition ${
                        config.customSelection ? 'cursor-pointer' : ''
                      } ${
                        isIncluded
                          ? 'bg-zinc-50 dark:bg-[#1C1C22] border-zinc-300 dark:border-zinc-700'
                          : 'bg-white dark:bg-[#141418] border-zinc-200/70 dark:border-zinc-800/70 opacity-55'
                      }`}
                    >
                      {config.customSelection && (
                        <input
                          type="checkbox"
                          checked={isIncluded}
                          onChange={() => {}}
                          className="w-4 h-4 accent-[#FACC15] shrink-0"
                        />
                      )}
                      <div className="w-12 h-12 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 overflow-hidden shrink-0">
                        {p.photos[0] ? (
                          <img
                            src={p.photos[0]}
                            alt={p.model}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-400 dark:text-zinc-600">
                            <Package className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                          {p.category} · {getProductConditionLabel(p.condition)} · Tồn {p.quantity}
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-white truncate">
                          {p.model}
                        </div>
                      </div>
                      <div className="text-xs sm:text-sm font-extrabold text-amber-700 dark:text-[#FACC15] tabular-nums shrink-0">
                        {formatVND(p.intendedPrice)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Confirmation dialog before overwriting Drive HTML file */}
      {confirmOverwriteDriveHtml && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-yellow-500/15 border border-amber-300 dark:border-yellow-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-[#FACC15]" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-zinc-900 dark:text-white">
                  Cập nhật đè file HTML trên Google Drive?
                </h3>
                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                  File <strong>Catalogue_GoogleSite_DienMaySieuRe.html</strong> đã tồn tại trên Google Drive của bạn. Xác nhận để cập nhật nội dung sản phẩm mới nhất vào file này.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmOverwriteDriveHtml(false)}
                className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] px-4 py-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={() => handleSaveHtmlToDrive(true)}
                className="min-h-[40px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-1.5 text-xs font-extrabold text-zinc-950"
              >
                Xác nhận cập nhật
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customer Storefront Preview Overlay */}
      {previewPayload && (
        <div className="fixed inset-0 z-50 bg-white overflow-y-auto">
          <PublicCatalogView
            previewCatalog={previewPayload}
            onClosePreview={() => setPreviewPayload(null)}
          />
        </div>
      )}
    </div>
  );
};
