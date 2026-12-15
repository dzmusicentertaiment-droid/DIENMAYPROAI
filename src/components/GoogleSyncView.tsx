import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Download,
  ExternalLink,
  FileArchive,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  exportFullBackupJson,
  getGoogleSyncManifest,
  importFullBackupJson,
  saveGoogleSyncManifest,
} from '../db/storage';
import {
  DealerQuoteFile,
  GoogleSyncManifest,
  ProductItem,
  SaleInvoice,
} from '../types/inventory';
import { formatDateVN } from '../utils/format';
import {
  clearCachedGoogleToken,
  getGoogleAccessToken,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
} from '../utils/googleAuth';
import {
  batchCreateGooglePhotosItems,
  collectAllSyncableImages,
  deleteDriveFile,
  downloadDriveFileText,
  DriveFileSummary,
  ensureDriveFolderHierarchy,
  ensureGooglePhotosAlbum,
  fetchGooglePhotosMediaItems,
  GooglePhotosAlbum,
  GooglePhotosMediaItem,
  imageSrcToBlob,
  listDriveBackups,
  listGooglePhotosAlbums,
  uploadImageBytesToGooglePhotos,
  uploadImageToDrive,
  uploadJsonBackupToDrive,
} from '../utils/googleSync';

interface GoogleSyncViewProps {
  products: ProductItem[];
  invoices: SaleInvoice[];
  quotes: DealerQuoteFile[];
  onReloadDatabase: () => Promise<void>;
  onOpenSingleFileBackup?: () => void;
}

type ConfirmModalState =
  | {
      type: 'restore_drive';
      file: DriveFileSummary;
    }
  | {
      type: 'overwrite_drive';
      file: DriveFileSummary;
    }
  | {
      type: 'delete_drive';
      file: DriveFileSummary;
    }
  | {
      type: 'reset_manifest';
    };

function formatBytes(bytesStr?: string): string {
  const bytes = Number(bytesStr || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTimeVN(iso?: string): string {
  if (!iso) return 'Chưa có';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const GoogleSyncView: React.FC<GoogleSyncViewProps> = ({
  products,
  invoices,
  quotes,
  onReloadDatabase,
  onOpenSingleFileBackup,
}) => {
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [manifest, setManifest] = useState<GoogleSyncManifest>({ syncedItems: {} });
  const [driveBackups, setDriveBackups] = useState<DriveFileSummary[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);

  const [photosAlbums, setPhotosAlbums] = useState<GooglePhotosAlbum[]>([]);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>('');
  const [photosItems, setPhotosItems] = useState<GooglePhotosMediaItem[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<GooglePhotosMediaItem | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{
    label: string;
    current: number;
    total: number;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    getGoogleSyncManifest().then(setManifest).catch(() => {});
  }, []);

  useEffect(() => {
    const unsub = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        setNeedsAuth(false);
      },
      (user) => {
        setGoogleUser(user);
        setAccessToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsub();
  }, []);

  const allSyncableImages = useMemo(
    () => collectAllSyncableImages(products, quotes),
    [products, quotes]
  );

  const syncStats = useMemo(() => {
    let syncedDriveCount = 0;
    let syncedPhotosCount = 0;
    for (const task of allSyncableImages) {
      const rec = manifest.syncedItems[task.key];
      if (rec?.driveFileId) syncedDriveCount += 1;
      if (rec?.photosMediaItemId) syncedPhotosCount += 1;
    }
    return {
      totalImages: allSyncableImages.length,
      syncedDriveCount,
      pendingDriveCount: Math.max(0, allSyncableImages.length - syncedDriveCount),
      syncedPhotosCount,
      pendingPhotosCount: Math.max(0, allSyncableImages.length - syncedPhotosCount),
      productCount: products.length,
      invoiceCount: invoices.length,
    };
  }, [allSyncableImages, manifest.syncedItems, products.length, invoices.length]);

  const handleAuthExpired = useCallback((err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes('401') ||
      msg.toLowerCase().includes('hết hạn') ||
      msg.toLowerCase().includes('unauthorized') ||
      msg.toLowerCase().includes('invalid authentication')
    ) {
      clearCachedGoogleToken();
      setAccessToken(null);
      setNeedsAuth(true);
    }
  }, []);

  const refreshCloudViews = useCallback(
    async (token: string, currentManifest: GoogleSyncManifest) => {
      setLoadingBackups(true);
      setLoadingPhotos(true);
      try {
        const ensured = await ensureDriveFolderHierarchy(token, currentManifest);
        setManifest(ensured);
        await saveGoogleSyncManifest(ensured);

        if (ensured.driveBackupsFolderId) {
          const files = await listDriveBackups(token, ensured.driveBackupsFolderId);
          setDriveBackups(files);
        }
      } catch (err) {
        handleAuthExpired(err);
        setStatusMessage({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Không tải được thư mục Google Drive.',
        });
      } finally {
        setLoadingBackups(false);
      }

      try {
        const albums = await listGooglePhotosAlbums(token);
        setPhotosAlbums(albums);
        const preferredAlbum =
          albums.find((a) => a.id === currentManifest.photosProductAlbumId) ||
          albums.find((a) => a.title.toLowerCase().includes('sản phẩm')) ||
          albums[0];
        if (preferredAlbum) {
          setSelectedAlbumId(preferredAlbum.id);
          const items = await fetchGooglePhotosMediaItems(token, preferredAlbum.id);
          setPhotosItems(items);
        } else {
          setPhotosItems([]);
        }
      } catch (err) {
        handleAuthExpired(err);
        setStatusMessage((prev) =>
          prev || {
            kind: 'info',
            text:
              err instanceof Error
                ? err.message
                : 'Chưa tải được album Google Photos. Nhấn Đồng bộ ảnh để tạo album mới.',
          }
        );
      } finally {
        setLoadingPhotos(false);
      }
    },
    [handleAuthExpired]
  );

  const handleGoogleSignIn = async () => {
    setIsLoggingIn(true);
    setStatusMessage(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setGoogleUser(result.user);
        setAccessToken(result.accessToken);
        setNeedsAuth(false);
        setStatusMessage({
          kind: 'success',
          text: `Đã kết nối tài khoản ${result.user.email || result.user.displayName || 'Google'}.`,
        });
        const latestManifest = await getGoogleSyncManifest();
        await refreshCloudViews(result.accessToken, latestManifest);
      }
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Đăng nhập Google không thành công.',
      });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await googleSignOut();
    setAccessToken(null);
    setNeedsAuth(true);
    setDriveBackups([]);
    setPhotosAlbums([]);
    setPhotosItems([]);
    setStatusMessage({
      kind: 'info',
      text: 'Đã ngắt kết nối phiên Google Drive & Google Photos.',
    });
  };

  const requireValidToken = async (): Promise<string | null> => {
    const token = accessToken || (await getGoogleAccessToken());
    if (!token) {
      setNeedsAuth(true);
      setStatusMessage({
        kind: 'error',
        text: 'Vui lòng nhấn "Sign in with Google" để kết nối trước khi đồng bộ.',
      });
      return null;
    }
    return token;
  };

  const handleSelectAlbum = async (albumId: string) => {
    setSelectedAlbumId(albumId);
    const token = await requireValidToken();
    if (!token) return;
    setLoadingPhotos(true);
    try {
      const items = await fetchGooglePhotosMediaItems(token, albumId);
      setPhotosItems(items);
    } catch (err) {
      handleAuthExpired(err);
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không tải được ảnh trong album.',
      });
    } finally {
      setLoadingPhotos(false);
    }
  };

  const runDataBackupSync = async (token: string, workingManifest: GoogleSyncManifest) => {
    setSyncProgress({ label: 'Đang chuẩn bị thư mục Google Drive...', current: 0, total: 2 });
    const ensured = await ensureDriveFolderHierarchy(token, workingManifest);
    const jsonStr = await exportFullBackupJson();
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(
      now.getHours()
    )}${pad(now.getMinutes())}`;
    const fileName = `DienMaySieuRe_Backup_${stamp}.json`;

    setSyncProgress({ label: `Đang tải file sao lưu ${fileName} lên Google Drive...`, current: 1, total: 2 });
    await uploadJsonBackupToDrive(token, ensured.driveBackupsFolderId!, fileName, jsonStr);

    const nextManifest: GoogleSyncManifest = {
      ...ensured,
      lastDataSyncAt: new Date().toISOString(),
    };
    await saveGoogleSyncManifest(nextManifest);
    setManifest(nextManifest);
    setSyncProgress({ label: 'Đã sao lưu dữ liệu lên Google Drive', current: 2, total: 2 });
    return nextManifest;
  };

  const runDriveImagesSync = async (token: string, workingManifest: GoogleSyncManifest) => {
    const ensured = await ensureDriveFolderHierarchy(token, workingManifest);
    const pending = allSyncableImages.filter((t) => !ensured.syncedItems[t.key]?.driveFileId);
    if (pending.length === 0) {
      return { manifest: ensured, uploaded: 0 };
    }

    const nextSynced = { ...ensured.syncedItems };
    let uploaded = 0;

    for (let i = 0; i < pending.length; i++) {
      const task = pending[i];
      setSyncProgress({
        label: `Đang tải ảnh lên Google Drive (${i + 1}/${pending.length}): ${task.fileName}`,
        current: i + 1,
        total: pending.length,
      });
      const folderId = ensured[task.driveFolderKey] || ensured.driveProductPhotosFolderId!;
      const { blob, mimeType } = await imageSrcToBlob(task.src);
      const uploadedFile = await uploadImageToDrive(token, folderId, task.fileName, blob, mimeType);
      nextSynced[task.key] = {
        ...nextSynced[task.key],
        key: task.key,
        driveFileId: uploadedFile.id,
        driveWebViewLink: uploadedFile.webViewLink,
        syncedAt: new Date().toISOString(),
      };
      uploaded += 1;

      if (uploaded % 3 === 0 || i === pending.length - 1) {
        const interim: GoogleSyncManifest = {
          ...ensured,
          syncedItems: nextSynced,
          lastDataSyncAt: new Date().toISOString(),
        };
        await saveGoogleSyncManifest(interim);
        setManifest(interim);
      }
    }

    const finalManifest: GoogleSyncManifest = {
      ...ensured,
      syncedItems: nextSynced,
      lastDataSyncAt: new Date().toISOString(),
    };
    await saveGoogleSyncManifest(finalManifest);
    setManifest(finalManifest);
    return { manifest: finalManifest, uploaded };
  };

  const runGooglePhotosSync = async (token: string, workingManifest: GoogleSyncManifest) => {
    const pending = allSyncableImages.filter((t) => !workingManifest.syncedItems[t.key]?.photosMediaItemId);
    if (pending.length === 0) {
      return { manifest: workingManifest, uploaded: 0 };
    }

    setSyncProgress({ label: 'Đang kiểm tra album trên Google Photos...', current: 0, total: pending.length });

    const needProductAlbum = pending.some((p) => p.photosAlbumKind === 'product');
    const needBillAlbum = pending.some((p) => p.photosAlbumKind === 'bill');

    let nextManifest = { ...workingManifest };
    if (needProductAlbum) {
      const productAlbum = await ensureGooglePhotosAlbum(
        token,
        'Điện máy siêu rẽ - Sản phẩm',
        nextManifest.photosProductAlbumId
      );
      nextManifest.photosProductAlbumId = productAlbum.id;
      nextManifest.photosProductAlbumUrl = productAlbum.productUrl;
    }
    if (needBillAlbum) {
      const billAlbum = await ensureGooglePhotosAlbum(
        token,
        'Điện máy siêu rẽ - Bill & Báo giá',
        nextManifest.photosBillAlbumId
      );
      nextManifest.photosBillAlbumId = billAlbum.id;
      nextManifest.photosBillAlbumUrl = billAlbum.productUrl;
    }
    await saveGoogleSyncManifest(nextManifest);

    const nextSynced = { ...nextManifest.syncedItems };
    let uploaded = 0;

    const syncGroup = async (
      groupTasks: typeof pending,
      albumId: string | undefined,
      offset: number
    ) => {
      if (!albumId || groupTasks.length === 0) return;
      const chunkSize = 5;
      for (let start = 0; start < groupTasks.length; start += chunkSize) {
        const chunk = groupTasks.slice(start, start + chunkSize);
        const prepared: Array<{
          task: (typeof pending)[number];
          uploadToken: string;
        }> = [];

        for (let idx = 0; idx < chunk.length; idx++) {
          const task = chunk[idx];
          setSyncProgress({
            label: `Đang tải ảnh lên Google Photos (${offset + start + idx + 1}/${pending.length}): ${task.fileName}`,
            current: offset + start + idx + 1,
            total: pending.length,
          });
          const { blob, mimeType } = await imageSrcToBlob(task.src);
          const uploadToken = await uploadImageBytesToGooglePhotos(token, blob, mimeType);
          prepared.push({ task, uploadToken });
        }

        const results = await batchCreateGooglePhotosItems(
          token,
          albumId,
          prepared.map((p) => ({
            fileName: p.task.fileName,
            uploadToken: p.uploadToken,
            description: p.task.description,
          }))
        );

        results.forEach((res, idx) => {
          const task = prepared[idx]?.task;
          if (task && res.mediaItem?.id) {
            nextSynced[task.key] = {
              ...nextSynced[task.key],
              key: task.key,
              photosMediaItemId: res.mediaItem.id,
              photosProductUrl: res.mediaItem.productUrl,
              syncedAt: new Date().toISOString(),
            };
            uploaded += 1;
          }
        });

        nextManifest = {
          ...nextManifest,
          syncedItems: nextSynced,
          lastPhotosSyncAt: new Date().toISOString(),
        };
        await saveGoogleSyncManifest(nextManifest);
        setManifest(nextManifest);
      }
    };

    const productTasks = pending.filter((p) => p.photosAlbumKind === 'product');
    const billTasks = pending.filter((p) => p.photosAlbumKind === 'bill');

    await syncGroup(productTasks, nextManifest.photosProductAlbumId, 0);
    await syncGroup(billTasks, nextManifest.photosBillAlbumId, productTasks.length);

    return { manifest: nextManifest, uploaded };
  };

  const handleSyncAll = async () => {
    const token = await requireValidToken();
    if (!token) return;
    setSyncing(true);
    setStatusMessage(null);
    try {
      let current = await getGoogleSyncManifest();
      current = await runDataBackupSync(token, current);
      const driveImgRes = await runDriveImagesSync(token, current);
      current = driveImgRes.manifest;
      const photosRes = await runGooglePhotosSync(token, current);
      current = photosRes.manifest;

      await refreshCloudViews(token, current);
      setStatusMessage({
        kind: 'success',
        text: `Đồng bộ hoàn tất! Đã sao lưu toàn bộ dữ liệu lên Google Drive, tải thêm ${driveImgRes.uploaded} ảnh lên Drive và ${photosRes.uploaded} ảnh lên Google Photos.`,
      });
    } catch (err) {
      handleAuthExpired(err);
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Đồng bộ gặp sự cố. Vui lòng thử lại.',
      });
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  };

  const handleSyncDataOnly = async () => {
    const token = await requireValidToken();
    if (!token) return;
    setSyncing(true);
    setStatusMessage(null);
    try {
      const current = await getGoogleSyncManifest();
      const next = await runDataBackupSync(token, current);
      if (next.driveBackupsFolderId) {
        setDriveBackups(await listDriveBackups(token, next.driveBackupsFolderId));
      }
      setStatusMessage({
        kind: 'success',
        text: 'Đã sao lưu bản dữ liệu mới nhất lên thư mục Data_Backups trên Google Drive.',
      });
    } catch (err) {
      handleAuthExpired(err);
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể sao lưu dữ liệu lên Drive.',
      });
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  };

  const handleSyncDriveImagesOnly = async () => {
    const token = await requireValidToken();
    if (!token) return;
    setSyncing(true);
    setStatusMessage(null);
    try {
      const current = await getGoogleSyncManifest();
      const res = await runDriveImagesSync(token, current);
      setStatusMessage({
        kind: 'success',
        text:
          res.uploaded > 0
            ? `Đã tải thêm ${res.uploaded} ảnh mới vào thư mục trên Google Drive.`
            : 'Tất cả ảnh sản phẩm, bill nhập và báo giá đều đã được đồng bộ lên Google Drive.',
      });
    } catch (err) {
      handleAuthExpired(err);
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Lỗi tải ảnh lên Google Drive.',
      });
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  };

  const handleSyncPhotosOnly = async () => {
    const token = await requireValidToken();
    if (!token) return;
    setSyncing(true);
    setStatusMessage(null);
    try {
      const current = await getGoogleSyncManifest();
      const res = await runGooglePhotosSync(token, current);
      await refreshCloudViews(token, res.manifest);
      setStatusMessage({
        kind: 'success',
        text:
          res.uploaded > 0
            ? `Đã tải thêm ${res.uploaded} ảnh vào album Google Photos.`
            : 'Tất cả ảnh sản phẩm và bill đều đã có trên Google Photos.',
      });
    } catch (err) {
      handleAuthExpired(err);
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Lỗi đồng bộ ảnh lên Google Photos.',
      });
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  };

  const handleExecuteConfirmedAction = async () => {
    if (!confirmModal) return;
    setConfirmBusy(true);
    try {
      if (confirmModal.type === 'reset_manifest') {
        const resetManifest: GoogleSyncManifest = { syncedItems: {} };
        await saveGoogleSyncManifest(resetManifest);
        setManifest(resetManifest);
        setStatusMessage({
          kind: 'info',
          text: 'Đã đặt lại lịch sử theo dõi đồng bộ. Lần đồng bộ tới sẽ tải lại ảnh lên Drive & Photos.',
        });
        setConfirmModal(null);
        return;
      }

      const token = await requireValidToken();
      if (!token) {
        setConfirmModal(null);
        return;
      }

      if (confirmModal.type === 'restore_drive') {
        const jsonText = await downloadDriveFileText(token, confirmModal.file.id);
        await importFullBackupJson(jsonText);
        await onReloadDatabase();
        setStatusMessage({
          kind: 'success',
          text: `Đã khôi phục dữ liệu từ "${confirmModal.file.name}" trên Google Drive thành công.`,
        });
      } else if (confirmModal.type === 'overwrite_drive') {
        const jsonText = await exportFullBackupJson();
        const ensured = await ensureDriveFolderHierarchy(token, manifest);
        await uploadJsonBackupToDrive(
          token,
          ensured.driveBackupsFolderId!,
          confirmModal.file.name,
          jsonText,
          confirmModal.file.id
        );
        if (ensured.driveBackupsFolderId) {
          setDriveBackups(await listDriveBackups(token, ensured.driveBackupsFolderId));
        }
        setStatusMessage({
          kind: 'success',
          text: `Đã cập nhật đè bản sao lưu "${confirmModal.file.name}" trên Google Drive.`,
        });
      } else if (confirmModal.type === 'delete_drive') {
        await deleteDriveFile(token, confirmModal.file.id);
        setDriveBackups((prev) => prev.filter((f) => f.id !== confirmModal.file.id));
        setStatusMessage({
          kind: 'info',
          text: `Đã xóa file "${confirmModal.file.name}" khỏi Google Drive.`,
        });
      }
      setConfirmModal(null);
    } catch (err) {
      handleAuthExpired(err);
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Thao tác không thành công.',
      });
      setConfirmModal(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const renderGoogleSignInButton = (label = 'Sign in with Google') => (
    <button
      type="button"
      onClick={handleGoogleSignIn}
      disabled={isLoggingIn}
      className="min-h-[44px] inline-flex items-center justify-center gap-3 rounded-xl bg-white hover:bg-zinc-100 active:scale-[0.99] text-zinc-900 border border-zinc-300 px-4 py-2.5 text-sm font-semibold shadow-sm transition disabled:opacity-60"
    >
      {isLoggingIn ? (
        <Loader2 className="w-5 h-5 animate-spin text-zinc-700" />
      ) : (
        <svg
          version="1.1"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          className="w-5 h-5 shrink-0 block"
          aria-hidden="true"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
          <path fill="none" d="M0 0h48v48H0z" />
        </svg>
      )}
      <span>{isLoggingIn ? 'Đang kết nối Google...' : label}</span>
    </button>
  );

  return (
    <div className="space-y-5">
      {/* Connection Header Card */}
      <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-amber-700 dark:text-[#FACC15]" />
            <h2 className="text-base sm:text-lg font-extrabold text-zinc-900 dark:text-white">
              Đồng bộ Google Drive &amp; Google Photos
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
            Lưu trữ an toàn dữ liệu kho hàng, hóa đơn, báo giá vào thư mục{' '}
            <strong className="text-zinc-800 dark:text-zinc-200">DienMaySieuRe_Sync</strong> trên Google Drive và đồng bộ
            album ảnh sản phẩm, bill nhập hàng lên Google Photos để tra cứu mọi lúc.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!needsAuth && accessToken && googleUser ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2.5 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2">
                {googleUser.photoURL ? (
                  <img
                    src={googleUser.photoURL}
                    alt={googleUser.displayName || 'Google'}
                    className="w-7 h-7 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-zinc-900 dark:text-white truncate max-w-[180px]">
                    {googleUser.displayName || 'Tài khoản Google'}
                  </div>
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate max-w-[180px]">
                    {googleUser.email || 'Đã kết nối'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleGoogleSignOut}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-red-500/60 px-3.5 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
              >
                <LogOut className="w-4 h-4 text-zinc-600 dark:text-zinc-400" />
                <span>Ngắt kết nối</span>
              </button>
            </div>
          ) : (
            renderGoogleSignInButton('Sign in with Google')
          )}
        </div>
      </section>

      {/* Status Alert */}
      {statusMessage && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm font-medium flex items-start justify-between gap-3 ${
            statusMessage.kind === 'error'
              ? 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-200'
              : statusMessage.kind === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-yellow-500/10 border-amber-300 dark:border-yellow-500/30 text-amber-800 dark:text-yellow-200'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-current opacity-70 hover:opacity-100 shrink-0"
            aria-label="Đóng thông báo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sync Overview Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">Dữ liệu hiện có</div>
          <div className="text-lg sm:text-xl font-extrabold text-zinc-900 dark:text-white mt-1 tabular-nums">
            {syncStats.productCount} SP · {syncStats.invoiceCount} đơn
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
            Sao lưu Drive: {formatDateTimeVN(manifest.lastDataSyncAt)}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">Ảnh trên Google Drive</div>
          <div className="text-lg sm:text-xl font-extrabold text-amber-700 dark:text-[#FACC15] mt-1 tabular-nums">
            {syncStats.syncedDriveCount} / {syncStats.totalImages} ảnh
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
            {syncStats.pendingDriveCount > 0
              ? `Còn ${syncStats.pendingDriveCount} ảnh chưa tải lên Drive`
              : 'Đã đồng bộ đủ lên Drive'}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">Ảnh trên Google Photos</div>
          <div className="text-lg sm:text-xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
            {syncStats.syncedPhotosCount} / {syncStats.totalImages} ảnh
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
            Cập nhật: {formatDateTimeVN(manifest.lastPhotosSyncAt)}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4 flex flex-col justify-between gap-2">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">Thư mục lưu trữ đám mây</div>
          <div className="flex flex-wrap gap-2">
            {manifest.driveRootFolderId ? (
              <a
                href={`https://drive.google.com/drive/folders/${manifest.driveRootFolderId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-[#FACC15]"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Mở Drive</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : (
              <span className="text-xs text-zinc-500">Tạo tự động khi đồng bộ</span>
            )}
            {manifest.photosProductAlbumUrl && (
              <a
                href={manifest.photosProductAlbumUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] px-2.5 py-1 text-xs font-bold text-zinc-800 dark:text-zinc-200"
              >
                <ImageIcon className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                <span>Mở Photos</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Sync Actions Bar */}
      <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white">
              Bảng điều khiển đồng bộ nhanh
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Hệ thống tự nhận diện ảnh đã tải lên để không bị trùng lặp khi đồng bộ lại.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onOpenSingleFileBackup && (
              <button
                type="button"
                onClick={onOpenSingleFileBackup}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 px-4 py-2.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 transition"
              >
                <FileArchive className="w-4 h-4" />
                <span>Backup 1 file chuyển máy (Kèm ảnh)</span>
              </button>
            )}
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncAll}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-zinc-950 disabled:opacity-60"
            >
              {syncing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4" />
              )}
              <span>Đồng bộ tất cả (Data + Drive + Photos)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncDataOnly}
            className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3.5 py-2 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <HardDrive className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
            <span>Sao lưu Data JSON lên Drive</span>
          </button>

          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncDriveImagesOnly}
            className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3.5 py-2 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <FolderOpen className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
            <span>Đồng bộ Ảnh lên Drive ({syncStats.pendingDriveCount})</span>
          </button>

          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncPhotosOnly}
            className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3.5 py-2 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <ImageIcon className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
            <span>Đồng bộ lên Google Photos ({syncStats.pendingPhotosCount})</span>
          </button>

          <button
            type="button"
            disabled={syncing}
            onClick={() => setConfirmModal({ type: 'reset_manifest' })}
            className="min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] hover:border-zinc-400 dark:hover:border-zinc-600 px-3.5 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <RotateCcw className="w-4 h-4 text-zinc-600 dark:text-zinc-400" />
            <span>Đặt lại dấu đồng bộ ảnh</span>
          </button>
        </div>

        {syncProgress && (
          <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-zinc-800 dark:text-zinc-200 truncate">{syncProgress.label}</span>
              <span className="font-mono font-bold text-amber-700 dark:text-[#FACC15] tabular-nums shrink-0">
                {syncProgress.current}/{syncProgress.total}
              </span>
            </div>
            <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-[#FACC15] transition-all duration-200"
                style={{
                  width: `${
                    syncProgress.total > 0
                      ? Math.min(100, Math.round((syncProgress.current / syncProgress.total) * 100))
                      : 100
                  }%`,
                }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Two-column Cloud Browser: Google Drive Backups + Google Photos Albums */}
      {needsAuth || !accessToken ? (
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center space-y-4">
          <Cloud className="w-10 h-10 text-amber-700 dark:text-[#FACC15] mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-zinc-900 dark:text-white">
              Kết nối tài khoản Google để xem dữ liệu đã đồng bộ
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
              Sau khi đăng nhập Google, bạn có thể sao lưu &amp; khôi phục file dữ liệu trên Drive cũng
              như xem lại toàn bộ album ảnh sản phẩm, bill nhập trên Google Photos.
            </p>
          </div>
          <div className="flex justify-center">{renderGoogleSignInButton('Sign in with Google')}</div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Google Drive Backups List */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white">
                  Bản sao lưu dữ liệu trên Google Drive
                </h3>
              </div>
              <button
                type="button"
                disabled={loadingBackups}
                onClick={() => refreshCloudViews(accessToken, manifest)}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingBackups ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>

            {loadingBackups ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin text-amber-700 dark:text-[#FACC15]" />
                <span>Đang tải danh sách bản sao lưu từ Google Drive...</span>
              </div>
            ) : driveBackups.length === 0 ? (
              <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-6 text-center text-xs text-zinc-600 dark:text-zinc-400">
                Chưa có file sao lưu nào trong thư mục <strong className="text-zinc-800 dark:text-zinc-200">Data_Backups</strong>.
                Nhấn <strong className="text-amber-700 dark:text-[#FACC15]">Sao lưu Data JSON lên Drive</strong> ở trên để tạo bản đầu tiên.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                {driveBackups.map((file) => (
                  <div
                    key={file.id}
                    className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-white truncate">
                          {file.name}
                        </div>
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-nums">
                          Cập nhật: {formatDateTimeVN(file.modifiedTime)} · Dung lượng:{' '}
                          {formatBytes(file.size)}
                        </div>
                      </div>
                      {file.webViewLink && (
                        <a
                          href={file.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-[#FACC15] hover:underline"
                        >
                          <span>Drive</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmModal({ type: 'restore_drive', file })}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[#FACC15] hover:bg-yellow-300 px-3 py-1 text-xs font-extrabold text-zinc-950"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Khôi phục về máy</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmModal({ type: 'overwrite_drive', file })}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                      >
                        <CloudUpload className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                        <span>Ghi đè bản mới</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmModal({ type: 'delete_drive', file })}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] hover:border-red-500/60 px-2.5 py-1 text-xs font-semibold text-red-600 dark:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Google Photos Gallery */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white">
                  Thư viện ảnh trên Google Photos
                </h3>
              </div>

              {photosAlbums.length > 0 && (
                <select
                  value={selectedAlbumId}
                  onChange={(e) => handleSelectAlbum(e.target.value)}
                  aria-label="Chọn album Google Photos"
                  className="min-h-[36px] rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs font-semibold text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none max-w-[230px]"
                >
                  {photosAlbums.map((alb) => (
                    <option key={alb.id} value={alb.id}>
                      {alb.title} {alb.mediaItemsCount ? `(${alb.mediaItemsCount})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {loadingPhotos ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin text-amber-700 dark:text-[#FACC15]" />
                <span>Đang tải ảnh từ album Google Photos...</span>
              </div>
            ) : photosItems.length === 0 ? (
              <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-6 text-center text-xs text-zinc-600 dark:text-zinc-400 space-y-1">
                <p>Chưa có ảnh nào trong album Google Photos của ứng dụng.</p>
                <p>
                  Nhấn <strong className="text-amber-700 dark:text-[#FACC15]">Đồng bộ lên Google Photos</strong> ở trên để
                  tạo album và tải ảnh sản phẩm, bill nhập lên.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[460px] overflow-y-auto pr-1">
                {photosItems.map((item) => (
                  <div
                    key={item.id}
                    className="group rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxPhoto(item)}
                      className="aspect-square w-full bg-zinc-100 dark:bg-zinc-900 overflow-hidden relative"
                    >
                      {item.baseUrl ? (
                        <img
                          src={`${item.baseUrl}=w400-h400-c`}
                          alt={item.description || item.filename || 'Ảnh sản phẩm'}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-zinc-400 dark:text-zinc-600">
                          <ImageIcon className="w-6 h-6" />
                        </div>
                      )}
                    </button>
                    <div className="p-2 space-y-1 flex-1 flex flex-col justify-between">
                      <div className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 line-clamp-2">
                        {item.description || item.filename || 'Ảnh đồng bộ'}
                      </div>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-zinc-500 pt-1">
                        <span className="truncate tabular-nums">
                          {item.mediaMetadata?.creationTime
                            ? formatDateVN(item.mediaMetadata.creationTime.slice(0, 10))
                            : ''}
                        </span>
                        {item.productUrl && (
                          <a
                            href={item.productUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-amber-700 dark:text-[#FACC15] font-bold hover:underline shrink-0"
                          >
                            <span>Mở</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Confirmation Dialog for Mutating / Destructive Operations */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-yellow-500/15 border border-amber-300 dark:border-yellow-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-[#FACC15]" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-zinc-900 dark:text-white">
                  {confirmModal.type === 'restore_drive'
                    ? 'Xác nhận khôi phục dữ liệu từ Google Drive?'
                    : confirmModal.type === 'overwrite_drive'
                    ? 'Xác nhận ghi đè bản sao lưu trên Drive?'
                    : confirmModal.type === 'delete_drive'
                    ? 'Xác nhận xóa file trên Google Drive?'
                    : 'Xác nhận đặt lại lịch sử đồng bộ ảnh?'}
                </h3>
                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                  {confirmModal.type === 'restore_drive' && (
                    <>
                      Hệ thống sẽ tải file <strong>{confirmModal.file.name}</strong> từ Google Drive và
                      cập nhật lại danh sách sản phẩm, hóa đơn, báo giá và cài đặt trên thiết bị này.
                    </>
                  )}
                  {confirmModal.type === 'overwrite_drive' && (
                    <>
                      Nội dung dữ liệu hiện tại của cửa hàng sẽ thay thế toàn bộ nội dung bên trong file{' '}
                      <strong>{confirmModal.file.name}</strong> trên Google Drive. Hành động này không thể
                      hoàn tác.
                    </>
                  )}
                  {confirmModal.type === 'delete_drive' && (
                    <>
                      File <strong>{confirmModal.file.name}</strong> sẽ bị xóa khỏi Google Drive của bạn.
                      Hành động này không thể hoàn tác.
                    </>
                  )}
                  {confirmModal.type === 'reset_manifest' && (
                    <>
                      Thao tác này chỉ xóa dấu vết đồng bộ trên máy để cho phép tải lại toàn bộ ảnh hiện có
                      lên Google Drive &amp; Google Photos (không xóa ảnh đã lưu trên Google).
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmModal(null)}
                className="min-h-[42px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] px-4 py-2 text-xs font-bold text-zinc-800 dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-500"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={handleExecuteConfirmedAction}
                className={`min-h-[42px] rounded-xl px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 ${
                  confirmModal.type === 'delete_drive'
                    ? 'bg-red-500 hover:bg-red-400 text-white'
                    : 'bg-[#FACC15] hover:bg-yellow-300 text-zinc-950'
                }`}
              >
                {confirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {confirmModal.type === 'delete_drive'
                    ? 'Xác nhận xóa'
                    : confirmModal.type === 'overwrite_drive'
                    ? 'Xác nhận ghi đè'
                    : 'Xác nhận thực hiện'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Modal for Google Photos */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 gap-3">
              <div className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-white truncate">
                {lightboxPhoto.description || lightboxPhoto.filename || 'Ảnh Google Photos'}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {lightboxPhoto.productUrl && (
                  <a
                    href={lightboxPhoto.productUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-[#FACC15] px-3 py-1 text-xs font-extrabold text-zinc-950"
                  >
                    <span>Mở trong Google Photos</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxPhoto(null)}
                  className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[75vh] overflow-auto p-3">
              {lightboxPhoto.baseUrl && (
                <img
                  src={`${lightboxPhoto.baseUrl}=w1600-h1600`}
                  alt={lightboxPhoto.description || 'Google Photos'}
                  className="max-w-full max-h-[70vh] object-contain rounded-lg"
                  referrerPolicy="no-referrer"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
