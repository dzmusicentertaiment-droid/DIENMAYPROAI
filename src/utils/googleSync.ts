import {
  DealerQuoteFile,
  GoogleSyncManifest,
  ProductItem,
} from '../types/inventory';

export interface DriveFileSummary {
  id: string;
  name: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  mimeType?: string;
}

export interface GooglePhotosAlbum {
  id: string;
  title: string;
  productUrl?: string;
  mediaItemsCount?: string;
  coverPhotoBaseUrl?: string;
}

export interface GooglePhotosMediaItem {
  id: string;
  description?: string;
  productUrl?: string;
  baseUrl?: string;
  mimeType?: string;
  filename?: string;
  mediaMetadata?: {
    creationTime?: string;
    width?: string;
    height?: string;
  };
}

export function sanitizeFileName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (m) => (m === 'đ' ? 'd' : 'D'))
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'image';
}

export function hashString(str: string): string {
  let h = 2166136261;
  const len = str.length;
  // Sample uniformly if string is very large data URL
  const step = len > 4096 ? Math.floor(len / 2048) : 1;
  for (let i = 0; i < len; i += step) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${len}_${(h >>> 0).toString(16)}`;
}

export function buildImageSyncKey(kind: 'product' | 'bill' | 'quote', ownerId: string, photoData: string): string {
  return `${kind}:${ownerId}:${hashString(photoData)}`;
}

export async function imageSrcToBlob(src: string): Promise<{ blob: Blob; mimeType: string; ext: string }> {
  if (src.startsWith('data:')) {
    const match = src.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      const resp = await fetch(src);
      const blob = await resp.blob();
      const mimeType = blob.type || 'image/jpeg';
      return { blob, mimeType, ext: mimeType.includes('png') ? 'png' : 'jpg' };
    }
    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
    return {
      blob: new Blob([bytes], { type: mimeType }),
      mimeType,
      ext,
    };
  }

  const resp = await fetch(src);
  if (!resp.ok) {
    throw new Error(`Không đọc được ảnh nguồn (${resp.status})`);
  }
  const blob = await resp.blob();
  const mimeType = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
  const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
  return { blob, mimeType, ext };
}

async function parseDriveError(resp: Response, fallback: string): Promise<string> {
  try {
    const data = await resp.json();
    const msg = data?.error?.message;
    if (resp.status === 401) {
      return 'Phiên Google đã hết hạn. Vui lòng nhấn Đăng nhập lại với Google.';
    }
    if (msg) return `${fallback}: ${msg}`;
  } catch {
    // ignore json parse failure
  }
  if (resp.status === 401) {
    return 'Phiên Google đã hết hạn. Vui lòng nhấn Đăng nhập lại với Google.';
  }
  return fallback;
}

async function verifyOrFindDriveFolder(
  accessToken: string,
  folderName: string,
  parentId?: string,
  cachedId?: string
): Promise<string> {
  if (cachedId) {
    const checkResp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cachedId)}?fields=id,trashed`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (checkResp.ok) {
      const meta = (await checkResp.json()) as { id?: string; trashed?: boolean };
      if (meta.id && !meta.trashed) {
        return meta.id;
      }
    }
  }

  const escapedName = folderName.replace(/'/g, "\\'");
  const qParts = [
    `name='${escapedName}'`,
    `mimeType='application/vnd.google-apps.folder'`,
    `trashed=false`,
  ];
  if (parentId) {
    qParts.push(`'${parentId}' in parents`);
  }
  const q = encodeURIComponent(qParts.join(' and '));
  const listResp = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (listResp.ok) {
    const listData = (await listResp.json()) as { files?: Array<{ id: string }> };
    if (listData.files && listData.files.length > 0) {
      return listData.files[0].id;
    }
  }

  const createBody: Record<string, unknown> = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) {
    createBody.parents = [parentId];
  }
  const createResp = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(createBody),
    }
  );
  if (!createResp.ok) {
    throw new Error(await parseDriveError(createResp, `Không thể tạo thư mục "${folderName}" trên Google Drive`));
  }
  const created = (await createResp.json()) as { id: string };
  return created.id;
}

export async function ensureDriveFolderHierarchy(
  accessToken: string,
  manifest: GoogleSyncManifest
): Promise<GoogleSyncManifest> {
  const rootId = await verifyOrFindDriveFolder(
    accessToken,
    'DienMaySieuRe_Sync',
    undefined,
    manifest.driveRootFolderId
  );
  const [backupsId, productsId, billsId, quotesId] = await Promise.all([
    verifyOrFindDriveFolder(accessToken, 'Data_Backups', rootId, manifest.driveBackupsFolderId),
    verifyOrFindDriveFolder(accessToken, 'Anh_San_Pham', rootId, manifest.driveProductPhotosFolderId),
    verifyOrFindDriveFolder(accessToken, 'Bill_Nhap_Hang', rootId, manifest.driveImportBillsFolderId),
    verifyOrFindDriveFolder(accessToken, 'Bao_Gia_Doi_Tac', rootId, manifest.driveDealerQuotesFolderId),
  ]);

  return {
    ...manifest,
    driveRootFolderId: rootId,
    driveBackupsFolderId: backupsId,
    driveProductPhotosFolderId: productsId,
    driveImportBillsFolderId: billsId,
    driveDealerQuotesFolderId: quotesId,
  };
}

async function multipartUploadToDrive(
  accessToken: string,
  metadata: Record<string, unknown>,
  contentBlob: Blob,
  contentType: string,
  existingFileId?: string
): Promise<DriveFileSummary> {
  const boundary = `-------dmsr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const metaPart = JSON.stringify(metadata);

  const multipartBody = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
      metaPart,
      `\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
      contentBlob,
      `\r\n--${boundary}--`,
    ],
    { type: `multipart/related; boundary=${boundary}` }
  );

  const endpoint = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,size,modifiedTime,webViewLink,mimeType`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime,webViewLink,mimeType';

  const resp = await fetch(endpoint, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (!resp.ok) {
    throw new Error(await parseDriveError(resp, 'Lỗi tải file lên Google Drive'));
  }
  return (await resp.json()) as DriveFileSummary;
}

export async function uploadJsonBackupToDrive(
  accessToken: string,
  backupsFolderId: string,
  fileName: string,
  jsonStr: string,
  existingFileId?: string
): Promise<DriveFileSummary> {
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const metadata: Record<string, unknown> = {
    name: fileName,
    mimeType: 'application/json',
  };
  if (!existingFileId) {
    metadata.parents = [backupsFolderId];
  }
  return multipartUploadToDrive(accessToken, metadata, blob, 'application/json', existingFileId);
}

export async function uploadImageToDrive(
  accessToken: string,
  folderId: string,
  fileName: string,
  blob: Blob,
  mimeType: string
): Promise<DriveFileSummary> {
  return multipartUploadToDrive(
    accessToken,
    {
      name: fileName,
      mimeType,
      parents: [folderId],
    },
    blob,
    mimeType
  );
}

export async function uploadHtmlToDrive(
  accessToken: string,
  folderId: string,
  fileName: string,
  htmlStr: string,
  existingFileId?: string
): Promise<DriveFileSummary> {
  const blob = new Blob([htmlStr], { type: 'text/html' });
  const metadata: Record<string, unknown> = {
    name: fileName,
    mimeType: 'text/html',
  };
  if (!existingFileId) {
    metadata.parents = [folderId];
  }
  return multipartUploadToDrive(accessToken, metadata, blob, 'text/html', existingFileId);
}

export async function listDriveBackups(
  accessToken: string,
  backupsFolderId: string
): Promise<DriveFileSummary[]> {
  const q = encodeURIComponent(`'${backupsFolderId}' in parents and trashed=false`);
  const resp = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=30&fields=files(id,name,size,modifiedTime,webViewLink,mimeType)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!resp.ok) {
    throw new Error(await parseDriveError(resp, 'Không tải được danh sách bản sao lưu trên Drive'));
  }
  const data = (await resp.json()) as { files?: DriveFileSummary[] };
  return data.files || [];
}

export async function downloadDriveFileText(accessToken: string, fileId: string): Promise<string> {
  const resp = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!resp.ok) {
    throw new Error(await parseDriveError(resp, 'Không tải được file sao lưu từ Google Drive'));
  }
  return resp.text();
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  const resp = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!resp.ok && resp.status !== 204) {
    throw new Error(await parseDriveError(resp, 'Không thể xóa file trên Google Drive'));
  }
}

export async function listGooglePhotosAlbums(accessToken: string): Promise<GooglePhotosAlbum[]> {
  const resp = await fetch('/api/google-photos/albums', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || data?.error || 'Không tải được album Google Photos.');
  }
  return Array.isArray(data.albums) ? (data.albums as GooglePhotosAlbum[]) : [];
}

export async function ensureGooglePhotosAlbum(
  accessToken: string,
  title: string,
  cachedAlbumId?: string
): Promise<GooglePhotosAlbum> {
  const albums = await listGooglePhotosAlbums(accessToken);
  if (cachedAlbumId) {
    const byId = albums.find((a) => a.id === cachedAlbumId);
    if (byId) return byId;
  }
  const byTitle = albums.find((a) => a.title.trim().toLowerCase() === title.trim().toLowerCase());
  if (byTitle) return byTitle;

  const resp = await fetch('/api/google-photos/albums', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.id) {
    throw new Error(data?.error?.message || data?.error || `Không thể tạo album "${title}" trên Google Photos.`);
  }
  return data as GooglePhotosAlbum;
}

export async function uploadImageBytesToGooglePhotos(
  accessToken: string,
  blob: Blob,
  mimeType: string
): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const resp = await fetch('/api/google-photos/upload-bytes', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/octet-stream',
      'X-File-Mime': mimeType,
    },
    body: buffer,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.uploadToken) {
    throw new Error(data?.error || 'Lỗi tải ảnh lên Google Photos.');
  }
  return data.uploadToken as string;
}

export async function batchCreateGooglePhotosItems(
  accessToken: string,
  albumId: string,
  items: Array<{ fileName: string; uploadToken: string; description?: string }>
): Promise<Array<{ mediaItem?: GooglePhotosMediaItem; error?: string }>> {
  const resp = await fetch('/api/google-photos/batch-create', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      albumId,
      newMediaItems: items.map((it) => ({
        description: it.description || '',
        simpleMediaItem: {
          fileName: it.fileName,
          uploadToken: it.uploadToken,
        },
      })),
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || data?.error || 'Không thể lưu ảnh vào album Google Photos.');
  }
  const results = Array.isArray(data.newMediaItemResults) ? data.newMediaItemResults : [];
  return results.map((r: { status?: { code?: number; message?: string }; mediaItem?: GooglePhotosMediaItem }) => {
    const code = r?.status?.code;
    if (typeof code === 'number' && code !== 0) {
      return { error: r?.status?.message || 'Lỗi tạo ảnh' };
    }
    return { mediaItem: r?.mediaItem };
  });
}

export async function fetchGooglePhotosMediaItems(
  accessToken: string,
  albumId?: string
): Promise<GooglePhotosMediaItem[]> {
  const resp = await fetch('/api/google-photos/media-items', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      albumId: albumId || undefined,
      pageSize: 60,
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || data?.error || 'Không tải được ảnh từ Google Photos.');
  }
  return Array.isArray(data.mediaItems) ? (data.mediaItems as GooglePhotosMediaItem[]) : [];
}

export interface SyncableImageTask {
  key: string;
  kind: 'product' | 'bill' | 'quote';
  src: string;
  fileName: string;
  description: string;
  driveFolderKey: 'driveProductPhotosFolderId' | 'driveImportBillsFolderId' | 'driveDealerQuotesFolderId';
  photosAlbumKind: 'product' | 'bill';
}

export function collectAllSyncableImages(
  products: ProductItem[],
  quotes: DealerQuoteFile[]
): SyncableImageTask[] {
  const tasks: SyncableImageTask[] = [];

  for (const prod of products) {
    const safeModel = sanitizeFileName(`${prod.category}_${prod.model}`);
    prod.photos.forEach((src, idx) => {
      if (!src) return;
      tasks.push({
        key: buildImageSyncKey('product', prod.id, src),
        kind: 'product',
        src,
        fileName: `${safeModel}_anh_${idx + 1}.jpg`,
        description: `${prod.category}: ${prod.model} | Giá: ${prod.intendedPrice.toLocaleString('vi-VN')}đ | BH ${prod.warrantyMonths}T`,
        driveFolderKey: 'driveProductPhotosFolderId',
        photosAlbumKind: 'product',
      });
    });

    (prod.importBillPhotos || []).forEach((src, idx) => {
      if (!src) return;
      const billTag = sanitizeFileName(prod.importBillCode || prod.importDate || prod.id);
      tasks.push({
        key: buildImageSyncKey('bill', prod.id, src),
        kind: 'bill',
        src,
        fileName: `Bill_${billTag}_${safeModel}_${idx + 1}.jpg`,
        description: `Bill nhập hàng ${prod.importBillCode || ''} | NCC: ${prod.supplier} | Ngày: ${prod.importDate} | ${prod.model}`.trim(),
        driveFolderKey: 'driveImportBillsFolderId',
        photosAlbumKind: 'bill',
      });
    });
  }

  for (const q of quotes) {
    if (q.fileType === 'image' && Array.isArray(q.images)) {
      const safeQuote = sanitizeFileName(q.supplierName || q.fileName);
      q.images.forEach((src, idx) => {
        if (!src) return;
        tasks.push({
          key: buildImageSyncKey('quote', q.id, src),
          kind: 'quote',
          src,
          fileName: `BaoGia_${safeQuote}_${idx + 1}.jpg`,
          description: `Bảng báo giá đại lý: ${q.supplierName} (${q.fileName})`,
          driveFolderKey: 'driveDealerQuotesFolderId',
          photosAlbumKind: 'bill',
        });
      });
    }
  }

  return tasks;
}
