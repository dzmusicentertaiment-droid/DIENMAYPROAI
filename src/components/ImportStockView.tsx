import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  ImagePlus,
  Loader2,
  Plus,
  QrCode,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { CategoryActionResult, CategoryManagerPanel } from './CategoryManagerPanel';
import { compressImageFile } from '../db/storage';
import {
  AssetType,
  getProductConditionLabel,
  GroundingSource,
  PRODUCT_CONDITION_OPTIONS,
  ProductCondition,
  ProductItem,
  SerialRecord,
} from '../types/inventory';
import {
  formatDateVN,
  formatNumberInput,
  generateId,
  getTodayISO,
  parseVNDInput,
} from '../utils/format';

interface ImportStockViewProps {
  categories: string[];
  suppliers: string[];
  partnerSuggestions?: string[];
  existingProducts?: ProductItem[];
  onAddProduct: (product: ProductItem, newSupplier?: string, newCategory?: string) => Promise<void>;
  onAddCategory?: (name: string) => Promise<CategoryActionResult>;
  onRenameCategory?: (oldName: string, newName: string) => Promise<CategoryActionResult>;
  onDeleteCategory?: (catName: string, moveToCategory?: string) => Promise<CategoryActionResult>;
  onGoToInventory: () => void;
  onGoToPartnerInventory?: () => void;
}

export const ImportStockView: React.FC<ImportStockViewProps> = ({
  categories,
  suppliers,
  partnerSuggestions = [],
  existingProducts = [],
  onAddProduct,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onGoToInventory,
  onGoToPartnerInventory,
}) => {
  const [photos, setPhotos] = useState<string[]>([]);
  const [category, setCategory] = useState<string>(categories[0] || 'Tivi');
  const [customCategory, setCustomCategory] = useState('');
  const [showCustomCategory, setShowCustomCategory] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [assetType, setAssetType] = useState<AssetType>('hang_hoa');

  useEffect(() => {
    if (!showCustomCategory && categories.length > 0 && !categories.includes(category)) {
      setCategory(categories[0]);
    }
  }, [categories, category, showCustomCategory]);
  const [partnerName, setPartnerName] = useState('');
  const [condition, setCondition] = useState<ProductCondition>('moi');
  const [model, setModel] = useState('');
  const [description, setDescription] = useState('');
  const [aiSources, setAiSources] = useState<GroundingSource[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const [intendedPriceInput, setIntendedPriceInput] = useState('');
  const [importPriceInput, setImportPriceInput] = useState('');
  const [warrantyMonths, setWarrantyMonths] = useState(24);

  const [useToday, setUseToday] = useState(true);
  const [importDate, setImportDate] = useState(getTodayISO());

  const [serialInput, setSerialInput] = useState('');
  const [serialList, setSerialList] = useState<string[]>([]);
  const [manualQuantity, setManualQuantity] = useState(1);

  const [supplier, setSupplier] = useState('');
  const [importBillCode, setImportBillCode] = useState('');
  const [importBillPhotos, setImportBillPhotos] = useState<string[]>([]);
  const [lastSavedBill, setLastSavedBill] = useState<{
    billCode: string;
    photos: string[];
    supplier: string;
  } | null>(null);
  const [previewBillPhoto, setPreviewBillPhoto] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [successProduct, setSuccessProduct] = useState<ProductItem | null>(null);

  const [scannerMode, setScannerMode] = useState<'barcode' | null>(null);
  const [scannerHint, setScannerHint] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const activeSlotInputRef = useRef<HTMLInputElement | null>(null);
  const multiPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const billCameraInputRef = useRef<HTMLInputElement | null>(null);
  const billGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const targetSlotRef = useRef<number>(0);

  const handleOpenCameraSlot = (slotIndex: number) => {
    targetSlotRef.current = slotIndex;
    activeSlotInputRef.current?.click();
  };

  const handleSlotFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    try {
      const compressed = await compressImageFile(files[0]);
      setPhotos((prev) => {
        const next = [...prev];
        if (targetSlotRef.current < next.length) {
          next[targetSlotRef.current] = compressed;
        } else {
          next.push(compressed);
        }
        return next.slice(0, 5);
      });
    } catch {
      setFormError('Không thể xử lý ảnh vừa chụp. Vui lòng thử lại.');
    } finally {
      e.target.value = '';
    }
  };

  const handleMultiPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    try {
      const remaining = 5 - photos.length;
      const toProcess = files.slice(0, remaining);
      const compressedAll = await Promise.all(toProcess.map((f) => compressImageFile(f)));
      setPhotos((prev) => [...prev, ...compressedAll].slice(0, 5));
    } catch {
      setFormError('Có lỗi khi đọc ảnh từ thư viện.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSetPrimaryPhoto = (idx: number) => {
    if (idx === 0 || idx >= photos.length) return;
    setPhotos((prev) => {
      const next = [...prev];
      const chosen = next[idx];
      next.splice(idx, 1);
      next.unshift(chosen);
      return next;
    });
  };

  const handleRemovePhoto = (idx: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleBillPhotoFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    try {
      const remaining = 4 - importBillPhotos.length;
      const toProcess = files.slice(0, remaining);
      const compressedAll = await Promise.all(
        toProcess.map((f) => compressImageFile(f, 1400, 0.82))
      );
      setImportBillPhotos((prev) => [...prev, ...compressedAll].slice(0, 4));
    } catch {
      setFormError('Không thể đọc ảnh bill nhập vừa chọn. Vui lòng thử lại.');
    } finally {
      e.target.value = '';
    }
  };

  const handleRemoveBillPhoto = (idx: number) => {
    setImportBillPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAILookup = async () => {
    const targetCategory = showCustomCategory ? customCategory.trim() || category : category;
    if (!model.trim()) {
      setAiError('Vui lòng nhập mã Model trước để AI tìm thông số trên Google.');
      return;
    }
    setAiLoading(true);
    setAiError('');
    try {
      const res = await fetch('/api/ai/lookup-model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: model.trim(), category: targetCategory }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || 'Không tra cứu được thông số từ Google.');
        return;
      }
      setDescription((prev) => (prev.trim() ? `${prev.trim()}\n\n${data.description}` : data.description));
      setAiSources(Array.isArray(data.sources) ? data.sources : []);
      if (typeof data.suggestedWarrantyMonths === 'number' && data.suggestedWarrantyMonths > 0) {
        setWarrantyMonths(data.suggestedWarrantyMonths);
      }
    } catch {
      setAiError('Không kết nối được máy chủ AI. Kiểm tra mạng hoặc tự nhập mô tả.');
    } finally {
      setAiLoading(false);
    }
  };

  const findDuplicateProductForSerial = (code: string): ProductItem | undefined => {
    const upper = code.trim().toUpperCase();
    if (!upper) return undefined;
    return existingProducts.find((p) =>
      p.serials.some((s) => s.serial.toUpperCase() === upper)
    );
  };

  const liveSerialDuplicate = serialInput.trim()
    ? findDuplicateProductForSerial(serialInput)
    : undefined;

  const handleAddSerial = () => {
    const clean = serialInput.trim().toUpperCase();
    if (!clean) return;
    if (serialList.includes(clean)) {
      setFormError(`Serial ${clean} đã có trong danh sách nhập bên dưới.`);
      setSerialInput('');
      return;
    }
    const dupProd = findDuplicateProductForSerial(clean);
    if (dupProd) {
      setFormError(
        `Cảnh báo trùng Serial: Mã ${clean} đã tồn tại ở sản phẩm "${dupProd.category} ${dupProd.model}".`
      );
      return;
    }
    setFormError('');
    const next = [...serialList, clean];
    setSerialList(next);
    setManualQuantity(next.length);
    setSerialInput('');
  };

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerMode(null);
  };

  const startBarcodeScanner = async () => {
    setScannerMode('barcode');
    setScannerHint('Đưa mã vạch Serial/IMEI vào khung camera...');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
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
          if (!videoRef.current || !streamRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              const code = codes[0].rawValue.trim().toUpperCase();
              const dupProd = findDuplicateProductForSerial(code);
              if (dupProd) {
                setFormError(
                  `Cảnh báo trùng Serial: Mã ${code} đã tồn tại ở sản phẩm "${dupProd.category} ${dupProd.model}".`
                );
                stopCameraStream();
                return;
              }
              setSerialList((prev) => (prev.includes(code) ? prev : [...prev, code]));
              setManualQuantity((q) => Math.max(q, serialList.length + 1));
              stopCameraStream();
              return;
            }
          } catch {
            // ignore
          }
          if (streamRef.current) {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      } else {
        setScannerHint('Trình duyệt hiện tại chưa bật quét mã tự động — vui lòng gõ Serial thủ công bên dưới.');
      }
    } catch {
      setScannerHint('Không mở được camera. Vui lòng cấp quyền camera hoặc nhập Serial trực tiếp.');
    }
  };

  const adjustPrice = (delta: number) => {
    const current = parseVNDInput(intendedPriceInput);
    const next = Math.max(0, current + delta);
    setIntendedPriceInput(formatNumberInput(String(next)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const finalCategory = showCustomCategory ? customCategory.trim() : category;
    if (!finalCategory) {
      setFormError('Vui lòng chọn mặt hàng / chủng loại.');
      return;
    }
    if (!model.trim()) {
      setFormError('Vui lòng nhập tên / mã Model sản phẩm.');
      return;
    }
    const intendedPrice = parseVNDInput(intendedPriceInput);
    if (intendedPrice <= 0) {
      setFormError('Vui lòng nhập giá bán dự định.');
      return;
    }

    const pendingSerial = serialInput.trim().toUpperCase();
    const finalSerialStrings = pendingSerial && !serialList.includes(pendingSerial)
      ? [...serialList, pendingSerial]
      : serialList;

    const finalSerials: SerialRecord[] = finalSerialStrings.map((s) => ({
      serial: s,
      status: 'in_stock',
    }));

    const finalQty = Math.max(manualQuantity, finalSerials.length, 1);
    const finalDate = useToday ? getTodayISO() : importDate || getTodayISO();
    const resolvedPartner = partnerName.trim() || supplier.trim();
    if (assetType === 'hang_doi_tac' && !resolvedPartner) {
      setFormError('Vui lòng nhập Tên đối tác chủ hàng để quản lý riêng biệt với kho cửa hàng.');
      return;
    }
    const finalSupplier =
      assetType === 'hang_doi_tac'
        ? supplier.trim() || resolvedPartner
        : supplier.trim() || 'Nhập lẻ / Chưa rõ nguồn';

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const newItem: ProductItem = {
        id: generateId('prod'),
        category: finalCategory,
        model: model.trim(),
        description: description.trim() || `${finalCategory} ${model.trim()}`,
        aiSources: aiSources.length > 0 ? aiSources : undefined,
        photos,
        intendedPrice,
        importPrice: parseVNDInput(importPriceInput) || undefined,
        importDate: finalDate,
        supplier: finalSupplier,
        warrantyMonths: Math.max(0, Number(warrantyMonths) || 0),
        serials: finalSerials,
        quantity: finalQty,
        assetType,
        partnerName: assetType === 'hang_doi_tac' ? resolvedPartner : undefined,
        condition,
        importBillCode: importBillCode.trim() || undefined,
        importBillPhotos: importBillPhotos.length > 0 ? importBillPhotos : undefined,
        createdAt: now,
        updatedAt: now,
      };

      await onAddProduct(
        newItem,
        assetType === 'hang_hoa' && supplier.trim() ? supplier.trim() : undefined,
        showCustomCategory ? finalCategory : undefined
      );
      setSuccessProduct(newItem);

      if (importBillPhotos.length > 0 || importBillCode.trim()) {
        setLastSavedBill({
          billCode: importBillCode.trim(),
          photos: importBillPhotos,
          supplier: finalSupplier,
        });
      }

      setPhotos([]);
      setCondition('moi');
      setPartnerName('');
      setModel('');
      setDescription('');
      setAiSources([]);
      setIntendedPriceInput('');
      setImportPriceInput('');
      setSerialInput('');
      setSerialList([]);
      setManualQuantity(1);
      setSupplier('');
      setImportBillCode('');
      setImportBillPhotos([]);
      setUseToday(true);
      setImportDate(getTodayISO());
    } catch {
      setFormError('Không thể lưu sản phẩm vào bộ nhớ. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <input
        ref={activeSlotInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleSlotFileChange}
        className="hidden"
      />
      <input
        ref={multiPhotoInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleMultiPhotos}
        className="hidden"
      />
      <input
        ref={billCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleBillPhotoFiles}
        className="hidden"
      />
      <input
        ref={billGalleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleBillPhotoFiles}
        className="hidden"
      />

      {successProduct && (
        <div className="rounded-2xl bg-amber-50 dark:bg-yellow-500/10 border border-amber-300 dark:border-yellow-500/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FACC15] text-zinc-950 flex items-center justify-center shrink-0">
              <Check className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div>
              <div className="text-sm font-bold text-zinc-900 dark:text-white">
                {successProduct.assetType === 'hang_doi_tac'
                  ? `Đã lưu vào Hàng hóa của đối tác (${successProduct.partnerName || successProduct.supplier}): ${successProduct.category} ${successProduct.model}`
                  : successProduct.assetType === 'tai_san'
                  ? `Đã lưu vào Tài sản cửa hàng: ${successProduct.category} ${successProduct.model}`
                  : `Đã nhập kho cửa hàng mục ${successProduct.category}: ${successProduct.model}`}
              </div>
              <div className="text-xs text-zinc-700 dark:text-zinc-300 mt-0.5 tabular-nums">
                {successProduct.assetType === 'hang_doi_tac' && (
                  <span className="text-amber-700 dark:text-amber-300 font-semibold">
                    Không cộng vào tồn kho cửa hàng ·{' '}
                  </span>
                )}
                Tình trạng: <strong className="text-amber-700 dark:text-[#FACC15]">{getProductConditionLabel(successProduct.condition)}</strong> · Số lượng: {successProduct.quantity} · Giá dự định: {formatNumberInput(String(successProduct.intendedPrice))} ₫ · Ngày: {formatDateVN(successProduct.importDate)}
                {(successProduct.importBillCode || (successProduct.importBillPhotos && successProduct.importBillPhotos.length > 0)) && (
                  <>
                    {' '}· Bill nhập:{' '}
                    <strong className="text-emerald-700 dark:text-emerald-300">
                      {successProduct.importBillCode || `${successProduct.importBillPhotos?.length || 0} ảnh đã lưu`}
                    </strong>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              successProduct.assetType === 'hang_doi_tac' && onGoToPartnerInventory
                ? onGoToPartnerInventory()
                : onGoToInventory()
            }
            className="rounded-xl bg-[#FACC15] px-4 py-2.5 text-xs font-extrabold text-zinc-950 hover:bg-yellow-300 whitespace-nowrap shrink-0 min-h-[44px]"
          >
            {successProduct.assetType === 'hang_doi_tac'
              ? 'Xem Hàng hóa đối tác'
              : 'Xem trong Kho hàng'}
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column */}
        <div className="lg:col-span-5 space-y-5">
          {/* 5 Photos */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div>
                <h2 className="text-base font-bold text-zinc-900 dark:text-white">1. Chụp 5 ảnh sản phẩm</h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                  Ảnh số 1 tự động làm ảnh đại diện hiển thị khi bán hàng
                </p>
              </div>
              <span className="text-xs font-bold text-amber-700 dark:text-[#FACC15] tabular-nums whitespace-nowrap">
                {photos.length}/5 ảnh
              </span>
            </div>

            <div className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden mb-3">
              <div
                className="h-full bg-[#FACC15] transition-all duration-200"
                style={{ width: `${(photos.length / 5) * 100}%` }}
              />
            </div>

            <div className="mb-3">
              {photos[0] ? (
                <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900">
                  <img
                    src={photos[0]}
                    alt="Ảnh đại diện sản phẩm"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-3 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-900 dark:text-white">
                      <Star className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15] fill-[#FACC15]" />
                      Ảnh đại diện chính (#1)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenCameraSlot(0)}
                        className="rounded-lg bg-[#FACC15] px-2.5 py-1.5 text-xs font-bold text-zinc-950"
                      >
                        Chụp lại
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(0)}
                        className="rounded-lg bg-red-600/90 p-1.5 text-white"
                        aria-label="Xóa ảnh đại diện"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => handleOpenCameraSlot(0)}
                  className="w-full aspect-[4/3] rounded-xl border-2 border-dashed border-amber-300 dark:border-yellow-500/40 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] flex flex-col items-center justify-center gap-2 text-center p-4 transition active:scale-[0.99]"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#FACC15] text-zinc-950 flex items-center justify-center shadow-sm">
                    <Camera className="w-6 h-6" />
                  </div>
                  <div className="text-sm font-bold text-zinc-900 dark:text-white">Chụp Ảnh #1 (Ảnh đại diện)</div>
                  <div className="text-xs text-zinc-600 dark:text-zinc-400">Chạm để mở camera Xiaomi 17 Pro Max</div>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((slot) => {
                const src = photos[slot];
                return (
                  <div
                    key={slot}
                    className="relative aspect-square rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1C1C22] overflow-hidden"
                  >
                    {src ? (
                      <>
                        <img
                          src={src}
                          alt={`Ảnh sản phẩm ${slot + 1}`}
                          className="w-full h-full object-cover"
                          onClick={() => handleSetPrimaryPhoto(slot)}
                        />
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(slot)}
                          className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/80 text-white flex items-center justify-center"
                          aria-label={`Xóa ảnh ${slot + 1}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetPrimaryPhoto(slot)}
                          className="absolute bottom-1 left-1 right-1 rounded bg-black/75 py-0.5 text-[10px] font-semibold text-[#FACC15] text-center truncate"
                        >
                          Đặt làm #1
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenCameraSlot(slot)}
                        className="w-full h-full flex flex-col items-center justify-center gap-1 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 transition"
                      >
                        <Camera className="w-4 h-4" />
                        <span className="text-[11px] font-medium">Ảnh {slot + 1}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => multiPhotoInputRef.current?.click()}
                disabled={photos.length >= 5}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:bg-zinc-200 dark:hover:bg-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 disabled:opacity-50 min-h-[40px]"
              >
                <ImagePlus className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                Chọn nhiều ảnh từ máy
              </button>
              {photos.length > 0 && photos.length < 5 && (
                <span className="text-xs text-amber-700 dark:text-[#FACC15] font-medium">
                  Còn thiếu {5 - photos.length} ảnh
                </span>
              )}
            </div>
          </section>

          {/* Category & Asset Type */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">2. Mặt hàng &amp; Phân mục kho</h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                Chọn Tivi sẽ lưu vào mục Tivi, Máy giặt lưu vào mục Máy giặt
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setAssetType('hang_hoa')}
                className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-bold border transition ${
                  assetType === 'hang_hoa'
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600'
                }`}
              >
                Hàng của cửa hàng
              </button>
              <button
                type="button"
                onClick={() => setAssetType('hang_doi_tac')}
                className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-bold border transition ${
                  assetType === 'hang_doi_tac'
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600'
                }`}
              >
                Hàng của đối tác
              </button>
              <button
                type="button"
                onClick={() => setAssetType('tai_san')}
                className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-bold border transition ${
                  assetType === 'tai_san'
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600'
                }`}
              >
                Tài sản cửa hàng
              </button>
            </div>

            {assetType === 'hang_doi_tac' && (
              <div className="rounded-xl bg-sky-50 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-700/50 p-3 space-y-2.5">
                <div className="text-xs text-sky-800 dark:text-sky-200 leading-relaxed">
                  Mặt hàng này sẽ <strong className="text-zinc-900 dark:text-white">KHÔNG cập nhật vào tồn kho cửa hàng</strong>, mà lưu riêng vào mục <strong className="text-amber-700 dark:text-[#FACC15]">Hàng hóa đối tác</strong> để tách bạch tồn kho thực của shop.
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                    Tên đối tác / Chủ hàng *
                  </label>
                  <input
                    type="text"
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                    placeholder="VD: Anh Hùng ĐMX, Kho bạn Minh, Siêu thị đối tác..."
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                  />
                  {partnerSuggestions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {partnerSuggestions.slice(0, 8).map((pName) => (
                        <button
                          key={pName}
                          type="button"
                          onClick={() => setPartnerName(pName)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition ${
                            partnerName === pName
                              ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                              : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                          }`}
                        >
                          {pName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Tình trạng hàng khi nhập
              </label>
              <div className="grid grid-cols-3 gap-2">
                {PRODUCT_CONDITION_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setCondition(opt.value)}
                    className={`min-h-[44px] rounded-xl px-2.5 py-2 text-xs font-bold border transition whitespace-nowrap ${
                      condition === opt.value
                        ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                        : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategory(cat);
                    setShowCustomCategory(false);
                  }}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold border transition whitespace-nowrap ${
                    !showCustomCategory && category === cat
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                      : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                  }`}
                >
                  {cat}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowCustomCategory(true)}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1 whitespace-nowrap ${
                  showCustomCategory
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-dashed border-zinc-300 dark:border-zinc-600 hover:border-zinc-400'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                Mục mới
              </button>
              {onAddCategory && onRenameCategory && onDeleteCategory && (
                <button
                  type="button"
                  onClick={() => setShowCategoryModal(true)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold border border-dashed border-amber-500/70 dark:border-[#FACC15]/60 bg-white dark:bg-[#141418] hover:bg-[#FACC15]/10 text-amber-700 dark:text-[#FACC15] transition inline-flex items-center gap-1.5 whitespace-nowrap"
                  title="Thêm, sửa tên hoặc xóa danh mục"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Sửa / Xóa mục
                </button>
              )}
            </div>

            {showCustomCategory && (
              <input
                type="text"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="Nhập tên mục mới (VD: Bếp từ, Máy lọc nước)"
                className="w-full rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
            )}

            <div className="text-xs text-zinc-600 dark:text-zinc-400 pt-1 border-t border-zinc-200 dark:border-zinc-800">
              Lưu vào mục: <strong className="text-amber-700 dark:text-[#FACC15]">{showCustomCategory ? customCategory || '...' : category}</strong>
            </div>
          </section>
        </div>

        {/* Right Column */}
        <div className="lg:col-span-7 space-y-5">
          {/* Model & AI Google */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">3. Mã Model &amp; Mô tả tự động từ Google</h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                Chỉ cần gõ mã Model, bấm nút AI để tự lấy thông số tính năng từ Google chèn vào mô tả
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="VD: Samsung QA55Q60D hoặc LG FV1410S4W1"
                  className="w-full min-h-[46px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 pl-10 pr-3.5 py-2.5 text-sm font-semibold text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleAILookup}
                disabled={aiLoading}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2.5 text-xs font-extrabold text-zinc-950 whitespace-nowrap shrink-0 min-h-[46px] disabled:opacity-60 active:scale-[0.98] transition"
              >
                {aiLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang tìm Google...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>AI Lấy Thông Số Google</span>
                  </>
                )}
              </button>
            </div>

            {aiError && (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200">
                {aiError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Mô tả sản phẩm &amp; tính năng
              </label>
              <textarea
                rows={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Thông số kỹ thuật sẽ tự động chèn vào đây sau khi bấm AI tìm từ Google, hoặc bạn có thể gõ thêm ghi chú tình trạng máy..."
                className="w-full rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 leading-relaxed focus:border-[#FACC15] focus:outline-none"
              />
            </div>

            {aiSources.length > 0 && (
              <div className="text-xs text-zinc-600 dark:text-zinc-400 space-y-1">
                <div className="font-semibold text-zinc-700 dark:text-zinc-300">Nguồn tham khảo từ Google:</div>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {aiSources.map((src, i) => (
                    <a
                      key={i}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-amber-700 dark:text-[#FACC15] hover:underline truncate max-w-[260px]"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{src.title}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Price & Date */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
            <h2 className="text-base font-bold text-zinc-900 dark:text-white">4. Giá bán dự định &amp; Ngày nhập kho</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Giá bán dự định (VNĐ) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={intendedPriceInput}
                  onChange={(e) => setIntendedPriceInput(formatNumberInput(e.target.value))}
                  placeholder="VD: 12.500.000"
                  className="w-full min-h-[46px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2.5 text-base font-extrabold text-amber-700 dark:text-[#FACC15] placeholder:text-zinc-500 tabular-nums focus:border-[#FACC15] focus:outline-none"
                />
                <div className="mt-2 flex gap-1.5 flex-wrap">
                  {[500000, 1000000, 5000000].map((step) => (
                    <button
                      key={step}
                      type="button"
                      onClick={() => adjustPrice(step)}
                      className="rounded-lg bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:text-zinc-200 tabular-nums"
                    >
                      +{step >= 1000000 ? `${step / 1000000}tr` : `${step / 1000}k`}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Giá vốn nhập (nếu muốn lưu nội bộ)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={importPriceInput}
                  onChange={(e) => setImportPriceInput(formatNumberInput(e.target.value))}
                  placeholder="Không bắt buộc"
                  className="w-full min-h-[46px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2.5 text-sm font-semibold text-zinc-900 dark:text-white placeholder:text-zinc-500 tabular-nums focus:border-[#FACC15] focus:outline-none"
                />
                <div className="mt-2 flex items-center gap-2">
                  <label className="text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap">Bảo hành (tháng):</label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={warrantyMonths}
                    onChange={(e) => setWarrantyMonths(Number(e.target.value))}
                    className="w-20 rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs font-semibold text-zinc-900 dark:text-white tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">Ngày nhập hàng</label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setUseToday(true);
                    setImportDate(getTodayISO());
                  }}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold border transition ${
                    useToday
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                      : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                  }`}
                >
                  Hôm nay ({formatDateVN(getTodayISO())})
                </button>
                <button
                  type="button"
                  onClick={() => setUseToday(false)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5 ${
                    !useToday
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                      : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                  }`}
                >
                  <Calendar className="w-4 h-4" />
                  Chọn ngày khác trên lịch
                </button>
              </div>
              {!useToday && (
                <div className="mt-3 max-w-xs">
                  <input
                    type="date"
                    value={importDate}
                    onChange={(e) => setImportDate(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm font-medium text-zinc-900 dark:text-white tabular-nums focus:border-[#FACC15] focus:outline-none"
                  />
                </div>
              )}
            </div>
          </section>

          {/* Serial / IMEI & Supplier */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">5. Serial / IMEI &amp; Đơn vị nhập</h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                Lưu số Serial/IMEI để tự động in phiếu bảo hành cho khách khi xuất bán
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={serialInput}
                  onChange={(e) => setSerialInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSerial();
                    }
                  }}
                  placeholder="Nhập hoặc quét số Serial / IMEI máy"
                  className="flex-1 min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm font-mono uppercase text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={startBarcodeScanner}
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:bg-zinc-200 dark:hover:bg-zinc-800 px-3 flex items-center justify-center text-amber-700 dark:text-[#FACC15]"
                  title="Quét mã vạch bằng camera"
                  aria-label="Quét mã vạch Serial/IMEI"
                >
                  <QrCode className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={handleAddSerial}
                  className="min-h-[44px] rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 px-3.5 text-xs font-bold text-zinc-900 dark:text-white whitespace-nowrap"
                >
                  Thêm mã
                </button>
              </div>

              {liveSerialDuplicate && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/70 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                  Cảnh báo trùng Serial/IMEI: mã{' '}
                  <strong className="font-mono">{serialInput.trim().toUpperCase()}</strong> đã có
                  ở sản phẩm{' '}
                  <strong>
                    {liveSerialDuplicate.category} {liveSerialDuplicate.model}
                  </strong>
                  .
                </div>
              )}

              {serialList.length > 0 && (
                <div className="space-y-1.5">
                  {serialList.map((s) => (
                    <div
                      key={s}
                      className="flex items-center justify-between rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs"
                    >
                      <span className="font-mono font-semibold text-amber-700 dark:text-[#FACC15]">{s}</span>
                      <button
                        type="button"
                        onClick={() => setSerialList((prev) => prev.filter((x) => x !== s))}
                        className="text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 p-1"
                        aria-label={`Xóa serial ${s}`}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-3 pt-1">
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">Số lượng nhập kho:</label>
                <div className="inline-flex items-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22]">
                  <button
                    type="button"
                    onClick={() => setManualQuantity((q) => Math.max(1, serialList.length, q - 1))}
                    className="w-10 h-10 flex items-center justify-center text-base font-bold text-zinc-900 dark:text-white"
                  >
                    -
                  </button>
                  <span className="w-10 text-center text-sm font-bold text-amber-700 dark:text-[#FACC15] tabular-nums">
                    {Math.max(manualQuantity, serialList.length)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setManualQuantity((q) => Math.max(q, serialList.length) + 1)}
                    className="w-10 h-10 flex items-center justify-center text-base font-bold text-zinc-900 dark:text-white"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Đơn vị nhập hàng (Nhà phân phối / Đại lý)
              </label>
              <input
                type="text"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="VD: NPP Điện Máy Minh Phát, Nguyễn Kim Sỉ..."
                className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
              {suppliers.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {suppliers.slice(0, 6).map((sup) => (
                    <button
                      key={sup}
                      type="button"
                      onClick={() => setSupplier(sup)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold border transition ${
                        supplier === sup
                          ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                          : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                      }`}
                    >
                      {sup}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Section 6: Import Bill Capture */}
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                    <span>6. Chụp Bill Nhập Hàng (Lưu đối chiếu)</span>
                  </h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                    Chụp ảnh phiếu nhập / hóa đơn nhà cung cấp để sau này tra lại bill gốc
                  </p>
                </div>
                <span className="text-xs font-bold text-amber-700 dark:text-[#FACC15] tabular-nums shrink-0">
                  {importBillPhotos.length}/4 ảnh
                </span>
              </div>

              {lastSavedBill && importBillPhotos.length === 0 && !importBillCode && (
                <button
                  type="button"
                  onClick={() => {
                    setImportBillPhotos(lastSavedBill.photos);
                    if (lastSavedBill.billCode) setImportBillCode(lastSavedBill.billCode);
                    if (!supplier && lastSavedBill.supplier && lastSavedBill.supplier !== 'Nhập lẻ / Chưa rõ nguồn') {
                      setSupplier(lastSavedBill.supplier);
                    }
                  }}
                  className="w-full min-h-[42px] rounded-xl border border-dashed border-amber-500/70 dark:border-[#FACC15]/60 bg-amber-50 dark:bg-yellow-500/10 hover:bg-amber-100 dark:hover:bg-yellow-500/15 px-3.5 py-2 text-xs font-bold text-amber-700 dark:text-[#FACC15] flex items-center justify-center gap-2 transition"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>
                    Dùng lại bill vừa chụp ({lastSavedBill.billCode || lastSavedBill.supplier})
                  </span>
                </button>
              )}

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Số bill / Mã phiếu nhập (nếu có)
                </label>
                <input
                  type="text"
                  value={importBillCode}
                  onChange={(e) => setImportBillCode(e.target.value)}
                  placeholder="VD: PN-281126 hoặc Số HĐ nhà cung cấp..."
                  className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => billCameraInputRef.current?.click()}
                  disabled={importBillPhotos.length >= 4}
                  className="min-h-[46px] rounded-xl border border-amber-400 dark:border-yellow-500/50 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-4 py-2.5 text-xs font-extrabold text-amber-700 dark:text-[#FACC15] inline-flex items-center justify-center gap-2 disabled:opacity-50 transition"
                >
                  <Camera className="w-4 h-4" />
                  <span>Chụp ảnh Bill nhập</span>
                </button>
                <button
                  type="button"
                  onClick={() => billGalleryInputRef.current?.click()}
                  disabled={importBillPhotos.length >= 4}
                  className="min-h-[46px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-zinc-400 dark:hover:border-zinc-500 px-4 py-2.5 text-xs font-bold text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-2 disabled:opacity-50 transition"
                >
                  <ImagePlus className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                  <span>Chọn ảnh bill từ máy</span>
                </button>
              </div>

              {importBillPhotos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {importBillPhotos.map((src, idx) => (
                    <div
                      key={idx}
                      className="relative aspect-[3/4] rounded-xl overflow-hidden border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 group"
                    >
                      <img
                        src={src}
                        alt={`Ảnh bill nhập ${idx + 1}`}
                        onClick={() => setPreviewBillPhoto(src)}
                        className="w-full h-full object-cover cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveBillPhoto(idx)}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/80 text-white flex items-center justify-center hover:bg-red-600"
                        aria-label={`Xóa ảnh bill ${idx + 1}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewBillPhoto(src)}
                        className="absolute bottom-1.5 left-1.5 right-1.5 rounded-lg bg-black/80 py-1 text-[11px] font-bold text-[#FACC15] inline-flex items-center justify-center gap-1"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Trang {idx + 1}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {formError && (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-200">
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[52px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-zinc-950 text-sm font-extrabold shadow-sm active:scale-[0.99] transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {saving
                ? 'Đang lưu...'
                : assetType === 'hang_doi_tac'
                ? 'Lưu Vào Mục Hàng Hóa Đối Tác'
                : assetType === 'tai_san'
                ? 'Lưu Vào Tài Sản Cửa Hàng'
                : 'Hoàn Tất & Lưu Vào Kho Cửa Hàng'}
            </button>
          </section>
        </div>
      </form>

      {previewBillPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex flex-col p-4"
          onClick={() => setPreviewBillPhoto(null)}
        >
          <div className="flex items-center justify-between pb-3 text-white">
            <span className="text-sm font-bold">Xem ảnh Bill nhập kho</span>
            <button
              type="button"
              onClick={() => setPreviewBillPhoto(null)}
              className="min-h-[40px] rounded-xl bg-zinc-800 px-3.5 text-xs font-bold text-white inline-flex items-center gap-1.5"
            >
              <X className="w-4 h-4" />
              <span>Đóng</span>
            </button>
          </div>
          <div
            className="flex-1 min-h-0 flex items-center justify-center overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={previewBillPhoto}
              alt="Xem trước bill nhập"
              className="max-w-full max-h-full object-contain rounded-xl border border-zinc-800"
            />
          </div>
        </div>
      )}

      {scannerMode === 'barcode' && (
        <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#141418] border border-zinc-800 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 text-white">
              <span className="text-sm font-semibold">Quét mã vạch Serial / IMEI</span>
              <button
                type="button"
                onClick={stopCameraStream}
                className="p-2 rounded-lg text-zinc-300 hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="relative aspect-[4/3] bg-black">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              <div className="absolute inset-8 border-2 border-[#FACC15]/80 rounded-xl pointer-events-none" />
            </div>
            <div className="p-4 text-xs text-zinc-300 text-center">{scannerHint}</div>
          </div>
        </div>
      )}

      {showCategoryModal && onAddCategory && onRenameCategory && onDeleteCategory && (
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
              products={existingProducts}
              onAddCategory={onAddCategory}
              onRenameCategory={onRenameCategory}
              onDeleteCategory={onDeleteCategory}
              onCategoryAdded={(newName) => {
                setCategory(newName);
                setShowCustomCategory(false);
              }}
              onCategoryRenamed={(oldName, newName) => {
                if (category === oldName) setCategory(newName);
              }}
              onCategoryDeleted={(deletedName, movedTo) => {
                if (category === deletedName) {
                  setCategory(movedTo || categories.find((c) => c !== deletedName) || '');
                }
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
