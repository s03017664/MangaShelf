import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import type { MangaBook, MigrationProgress } from '../types';
import { computeFileFingerprint } from '../utils/fingerprint';
import {
  deleteBookFileOnly,
  getAllFileKeys,
  getBook,
  getBookFile,
  putBook,
  putBookFile,
} from './db';

const COMICS_DIR = 'comics';
// Exact multiple of 3 bytes (3 MB) so Base64 chunks have zero mid-stream padding
const WRITE_CHUNK_BYTES = 3 * 1024 * 1024;

export type PdfSource =
  | { type: 'url'; url: string }
  | { type: 'blob'; blob: Blob };

export function isNativeFileStorage(): boolean {
  return Capacitor.isNativePlatform();
}

export function getNativeComicPath(bookId: string): string {
  return `${COMICS_DIR}/${bookId}.pdf`;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const step = 0x8000; // 32 KB slice avoids call-stack overflow
  let binary = '';
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode.apply(null, slice as unknown as number[]);
  }
  return btoa(binary);
}

async function ensureComicsDirectory(): Promise<void> {
  try {
    await Filesystem.mkdir({
      path: COMICS_DIR,
      directory: Directory.Data,
      recursive: true,
    });
  } catch {
    // Directory already exists
  }
}

/**
 * Writes a Blob/File to Android Directory.Data/comics/<bookId>.pdf in 3 MB chunks
 * so large PDFs (100 MB - 1 GB+) never spike WebView memory or hit Bridge limits.
 */
async function writeBlobToNativeFile(path: string, blob: Blob): Promise<void> {
  await ensureComicsDirectory();

  const totalSize = blob.size;
  if (totalSize === 0) {
    await Filesystem.writeFile({
      path,
      data: '',
      directory: Directory.Data,
      recursive: true,
    });
    return;
  }

  for (let offset = 0; offset < totalSize; offset += WRITE_CHUNK_BYTES) {
    const end = Math.min(offset + WRITE_CHUNK_BYTES, totalSize);
    const chunkBuf = await blob.slice(offset, end).arrayBuffer();
    const base64 = uint8ToBase64(new Uint8Array(chunkBuf));

    if (offset === 0) {
      await Filesystem.writeFile({
        path,
        data: base64,
        directory: Directory.Data,
        recursive: true,
      });
    } else {
      await Filesystem.appendFile({
        path,
        data: base64,
        directory: Directory.Data,
      });
    }
  }

  // Verify written file integrity before returning
  const stat = await Filesystem.stat({
    path,
    directory: Directory.Data,
  });
  if (typeof stat.size === 'number' && stat.size !== totalSize) {
    throw new Error(`原生檔案寫入校驗失敗（預期 ${totalSize} bytes，實際 ${stat.size} bytes）`);
  }
}

/**
 * Platform-aware PDF binary writer:
 * - Android Native -> Directory.Data/comics/<bookId>.pdf (no WebView quota limit!)
 * - iPad / Web PWA -> IndexedDB `files` store
 */
export async function saveBookBinary(
  bookId: string,
  blob: Blob
): Promise<{ nativeFilePath?: string }> {
  if (isNativeFileStorage()) {
    const path = getNativeComicPath(bookId);
    await writeBlobToNativeFile(path, blob);
    // Ensure no duplicate copy remains in IndexedDB
    await deleteBookFileOnly(bookId);
    return { nativeFilePath: path };
  }

  await putBookFile(bookId, blob);
  return { nativeFilePath: undefined };
}

/**
 * Platform-aware PDF reader source:
 * - Android Native -> Capacitor.convertFileSrc(uri) for streaming/chunked pdf.js reads (zero Base64 OOM!)
 * - iPad / Web PWA -> IndexedDB Blob
 */
export async function resolveBookPdfSource(book: MangaBook): Promise<PdfSource | null> {
  if (isNativeFileStorage()) {
    const candidatePath = book.nativeFilePath || getNativeComicPath(book.id);
    try {
      await Filesystem.stat({
        path: candidatePath,
        directory: Directory.Data,
      });
      const { uri } = await Filesystem.getUri({
        path: candidatePath,
        directory: Directory.Data,
      });
      return { type: 'url', url: Capacitor.convertFileSrc(uri) };
    } catch {
      // Fall back to IndexedDB if migration hasn't completed for this book yet
    }
  }

  const blob = await getBookFile(book.id);
  if (!blob) return null;
  return { type: 'blob', blob };
}

/**
 * Reads a book's binary as Blob (used only for legacy fingerprint backfill if ever needed).
 */
export async function getBookBinaryAsBlob(book: MangaBook): Promise<Blob | undefined> {
  const source = await resolveBookPdfSource(book);
  if (!source) return undefined;
  if (source.type === 'blob') return source.blob;
  try {
    const resp = await fetch(source.url);
    if (!resp.ok) return undefined;
    return await resp.blob();
  } catch {
    return undefined;
  }
}

/**
 * Deletes the physical PDF file from Android Directory.Data/comics/ AND any IndexedDB binary.
 */
export async function deleteBookBinary(bookId: string, nativeFilePath?: string): Promise<void> {
  if (isNativeFileStorage()) {
    const path = nativeFilePath || getNativeComicPath(bookId);
    try {
      await Filesystem.deleteFile({
        path,
        directory: Directory.Data,
      });
    } catch {
      // Ignore if file already absent
    }
  }
  await deleteBookFileOnly(bookId);
}

export async function getNativeStorageInfo(validBookIds: Set<string>): Promise<{
  totalNativeBytes: number;
  orphanNativeFileCount: number;
}> {
  if (!isNativeFileStorage()) {
    return { totalNativeBytes: 0, orphanNativeFileCount: 0 };
  }

  try {
    await ensureComicsDirectory();
    const res = await Filesystem.readdir({
      path: COMICS_DIR,
      directory: Directory.Data,
    });

    let totalNativeBytes = 0;
    let orphanNativeFileCount = 0;

    for (const file of res.files) {
      if (file.type === 'directory') continue;
      const size = typeof file.size === 'number' ? file.size : 0;
      totalNativeBytes += size;
      const id = file.name.replace(/\.pdf$/i, '');
      if (!validBookIds.has(id)) {
        orphanNativeFileCount++;
      }
    }

    return { totalNativeBytes, orphanNativeFileCount };
  } catch {
    return { totalNativeBytes: 0, orphanNativeFileCount: 0 };
  }
}

export async function cleanupOrphanNativeFiles(validBookIds: Set<string>): Promise<number> {
  if (!isNativeFileStorage()) return 0;

  let removed = 0;
  try {
    await ensureComicsDirectory();
    const res = await Filesystem.readdir({
      path: COMICS_DIR,
      directory: Directory.Data,
    });

    for (const file of res.files) {
      if (file.type === 'directory') continue;
      const id = file.name.replace(/\.pdf$/i, '');
      if (!validBookIds.has(id)) {
        try {
          await Filesystem.deleteFile({
            path: `${COMICS_DIR}/${file.name}`,
            directory: Directory.Data,
          });
          removed++;
        } catch {
          // Ignore individual deletion failure
        }
      }
    }
  } catch {
    // Ignore
  }
  return removed;
}

/**
 * Automatic Zero-Loss Background Migration (Android Native only):
 * Moves any legacy PDF blobs stored in IndexedDB `files` store into
 * `Directory.Data/comics/<bookId>.pdf`, verifies written byte size, updates
 * book metadata (`nativeFilePath` & `contentHash`), and ONLY THEN frees IndexedDB.
 */
export async function migrateIdbFilesToNative(
  onProgress: (progress: MigrationProgress) => void
): Promise<{ migratedCount: number; failedCount: number }> {
  if (!isNativeFileStorage()) {
    return { migratedCount: 0, failedCount: 0 };
  }

  const fileKeys = await getAllFileKeys();
  if (fileKeys.length === 0) {
    return { migratedCount: 0, failedCount: 0 };
  }

  await ensureComicsDirectory();

  let migratedCount = 0;
  let failedCount = 0;

  onProgress({
    active: true,
    total: fileKeys.length,
    completed: 0,
    currentTitle: '準備遷移至 Android 原生儲存空間...',
  });

  for (let i = 0; i < fileKeys.length; i++) {
    const bookId = fileKeys[i];
    const book = await getBook(bookId);

    if (!book) {
      // Orphan blob in IndexedDB without metadata -> safe to remove
      await deleteBookFileOnly(bookId);
      onProgress({
        active: true,
        total: fileKeys.length,
        completed: i + 1,
        currentTitle: '清理孤立快取...',
      });
      continue;
    }

    onProgress({
      active: true,
      total: fileKeys.length,
      completed: i,
      currentTitle: book.title,
    });

    try {
      const blob = await getBookFile(bookId);
      if (!blob) {
        continue;
      }

      const nativePath = getNativeComicPath(bookId);
      await writeBlobToNativeFile(nativePath, blob);

      // Compute fingerprint while we still have the blob in hand
      const contentHash = book.contentHash || (await computeFileFingerprint(blob));

      await putBook({
        ...book,
        nativeFilePath: nativePath,
        contentHash,
      });

      // Only release IndexedDB binary AFTER verified write + metadata update
      await deleteBookFileOnly(bookId);
      migratedCount++;
    } catch {
      // Keep original IndexedDB blob untouched so zero data is ever lost
      failedCount++;
    }

    onProgress({
      active: true,
      total: fileKeys.length,
      completed: i + 1,
      currentTitle: book.title,
    });
  }

  onProgress({
    active: false,
    total: fileKeys.length,
    completed: fileKeys.length,
    currentTitle: '',
  });

  return { migratedCount, failedCount };
}
