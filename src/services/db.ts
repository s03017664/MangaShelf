import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  type AppSettings,
  type MangaBook,
  type MangaCategory,
  type MangaFolder,
  type MangaShelfBackup,
} from '../types';
import { APP_VERSION, BACKUP_SCHEMA_VERSION } from '../constants/version';
import { generateId } from '../utils/format';

interface MangaShelfDBSchema extends DBSchema {
  books: {
    key: string;
    value: MangaBook;
    indexes: { 'by-fileName': string; 'by-lastReadAt': number };
  };
  files: {
    key: string;
    value: { id: string; blob: Blob; size: number };
  };
  categories: {
    key: string;
    value: MangaCategory;
    indexes: { 'by-order': number };
  };
  folders: {
    key: string;
    value: MangaFolder;
    indexes: { 'by-parentId': string };
  };
  settings: {
    key: string;
    value: { key: string; value: AppSettings };
  };
  cache: {
    key: string;
    value: { key: string; data: string; updatedAt: number };
  };
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark-gallery',
  gridColumns: 0, // 0 = auto responsive
  sortField: 'lastReadAt',
  sortDirection: 'desc',
  readerMode: 'rtl',
  doublePageMode: 'auto',
  brightness: 1,
  defaultFoldersSeeded: false,
  appLock: {
    enabled: false,
    pinHash: '',
    pinSalt: '',
    biometricEnabled: false,
    webAuthnCredentialId: null,
    privacyShieldEnabled: true,
  },
};

let dbPromise: Promise<IDBPDatabase<MangaShelfDBSchema>> | null = null;

export function getDB(): Promise<IDBPDatabase<MangaShelfDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<MangaShelfDBSchema>('MangaShelfDB', 2, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const bookStore = db.createObjectStore('books', { keyPath: 'id' });
          bookStore.createIndex('by-fileName', 'fileName', { unique: false });
          bookStore.createIndex('by-lastReadAt', 'lastReadAt', { unique: false });

          db.createObjectStore('files', { keyPath: 'id' });

          const catStore = db.createObjectStore('categories', { keyPath: 'id' });
          catStore.createIndex('by-order', 'order', { unique: false });

          db.createObjectStore('settings', { keyPath: 'key' });
          db.createObjectStore('cache', { keyPath: 'key' });
        }

        if (oldVersion < 2) {
          if (!db.objectStoreNames.contains('folders')) {
            const folderStore = db.createObjectStore('folders', { keyPath: 'id' });
            folderStore.createIndex('by-parentId', 'parentId', { unique: false });
          }
        }
      },
    });
  }
  return dbPromise;
}

export async function getAllBooks(): Promise<MangaBook[]> {
  const db = await getDB();
  const list = await db.getAll('books');
  return list.map((b) => ({
    ...b,
    folderId: b.folderId ?? null,
  }));
}

export async function getBook(id: string): Promise<MangaBook | undefined> {
  const db = await getDB();
  const b = await db.get('books', id);
  return b ? { ...b, folderId: b.folderId ?? null } : undefined;
}

export async function putBook(book: MangaBook): Promise<void> {
  const db = await getDB();
  await db.put('books', { ...book, folderId: book.folderId ?? null });
}

export async function putBookFile(id: string, blob: Blob): Promise<void> {
  const db = await getDB();
  await db.put('files', { id, blob, size: blob.size });
}

export async function getBookFile(id: string): Promise<Blob | undefined> {
  const db = await getDB();
  const record = await db.get('files', id);
  return record?.blob;
}

export async function getAllFileKeys(): Promise<string[]> {
  const db = await getDB();
  return db.getAllKeys('files');
}

export async function deleteBookFileOnly(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('files', id);
}

export async function deleteBook(id: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['books', 'files'], 'readwrite');
  await tx.objectStore('books').delete(id);
  await tx.objectStore('files').delete(id);
  await tx.done;
}

/* ==================== FOLDERS (Multi-level Collector's Folders) ==================== */

export async function getAllFolders(): Promise<MangaFolder[]> {
  const db = await getDB();
  const list = await db.getAll('folders');
  const byId = new Map(list.map((f) => [f.id, f]));

  const inferDefaultViewMode = (f: MangaFolder): 'bookshelf' | 'masonry' => {
    if (f.viewMode === 'bookshelf' || f.viewMode === 'masonry') return f.viewMode;
    let cur: MangaFolder | undefined = f;
    let guard = 0;
    while (cur && guard < 20) {
      if (cur.name.trim().toLowerCase().includes('ai')) return 'masonry';
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
      guard++;
    }
    return 'bookshelf';
  };

  return list
    .map((f) => ({
      ...f,
      parentId: f.parentId ?? null,
      accentColor: f.accentColor ?? 'champagne',
      icon: f.icon ?? 'folder',
      viewMode: inferDefaultViewMode(f),
      // Root folders default to locked (isLocked: true) for zero-spoiler privacy
      isLocked: typeof f.isLocked === 'boolean' ? f.isLocked : (f.parentId ?? null) === null,
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);
}

export async function putFolder(folder: MangaFolder): Promise<void> {
  const db = await getDB();
  await db.put('folders', folder);
}

/**
 * Safely seeds two default root folders ("漫畫" and "AI 圖") ONCE after upgrading
 * without touching any existing books, tags, or PDF files.
 */
export async function ensureDefaultFoldersSeeded(): Promise<boolean> {
  const [settings, folders] = await Promise.all([getSettings(), getAllFolders()]);
  if (settings.defaultFoldersSeeded || folders.length > 0) {
    if (!settings.defaultFoldersSeeded) {
      await saveSettings({ ...settings, defaultFoldersSeeded: true });
    }
    return false;
  }

  const now = Date.now();
  const defaults: MangaFolder[] = [
    {
      id: generateId(),
      name: '漫畫',
      parentId: null,
      coverBookId: null,
      customCover: null,
      accentColor: 'champagne',
      icon: 'book-open',
      viewMode: 'bookshelf',
      isLocked: true,
      sortOrder: 0,
      createdAt: now,
    },
    {
      id: generateId(),
      name: 'AI 圖',
      parentId: null,
      coverBookId: null,
      customCover: null,
      accentColor: 'rosewood',
      icon: 'sparkles',
      viewMode: 'masonry',
      isLocked: true,
      sortOrder: 1,
      createdAt: now + 1,
    },
  ];

  const db = await getDB();
  const tx = db.transaction('folders', 'readwrite');
  for (const f of defaults) {
    await tx.store.put(f);
  }
  await tx.done;

  await saveSettings({ ...settings, defaultFoldersSeeded: true });
  return true;
}

export function getDescendantFolderIds(folders: MangaFolder[], rootFolderId: string): Set<string> {
  const result = new Set<string>([rootFolderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        changed = true;
      }
    }
  }
  return result;
}

/**
 * Deletes a folder with two safe modes:
 * - 'keepBooks': moves direct child folders & books up to the deleted folder's parent (or root null).
 * - 'deleteAll': returns the list of books inside the entire subtree so caller can delete native binaries too.
 */
export async function deleteFolderKeepBooks(folderId: string): Promise<void> {
  const db = await getDB();
  const target = await db.get('folders', folderId);
  const fallbackParent = target?.parentId ?? null;

  const tx = db.transaction(['folders', 'books'], 'readwrite');
  await tx.objectStore('folders').delete(folderId);

  const allFolders = await tx.objectStore('folders').getAll();
  for (const f of allFolders) {
    if (f.parentId === folderId) {
      f.parentId = fallbackParent;
      await tx.objectStore('folders').put(f);
    }
  }

  const allBooks = await tx.objectStore('books').getAll();
  for (const b of allBooks) {
    if (b.folderId === folderId) {
      b.folderId = fallbackParent;
      await tx.objectStore('books').put(b);
    }
  }
  await tx.done;
}

export async function deleteFoldersSubtreeRecords(folderIds: Set<string>): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('folders', 'readwrite');
  for (const fid of folderIds) {
    await tx.store.delete(fid);
  }
  await tx.done;
}

/* ==================== CATEGORIES / TAGS ==================== */

export async function getAllCategories(): Promise<MangaCategory[]> {
  const db = await getDB();
  const cats = await db.getAll('categories');
  return cats
    .map((c) => ({
      ...c,
      color: c.color ?? 'amber',
      icon: c.icon ?? 'tag',
    }))
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

export async function putCategory(category: MangaCategory): Promise<void> {
  const db = await getDB();
  await db.put('categories', category);
}

export async function deleteCategory(categoryId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['categories', 'books'], 'readwrite');
  await tx.objectStore('categories').delete(categoryId);
  const allBooks = await tx.objectStore('books').getAll();
  for (const book of allBooks) {
    if (book.categoryIds.includes(categoryId)) {
      book.categoryIds = book.categoryIds.filter((c) => c !== categoryId);
      await tx.objectStore('books').put(book);
    }
  }
  await tx.done;
}

/* ==================== SETTINGS & STORAGE ==================== */

export async function getSettings(): Promise<AppSettings> {
  const db = await getDB();
  const rec = await db.get('settings', 'appSettings');
  if (!rec) return DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...rec.value,
    appLock: {
      ...DEFAULT_SETTINGS.appLock,
      ...(rec.value.appLock ?? {}),
    },
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDB();
  await db.put('settings', { key: 'appSettings', value: settings });
}

export interface StorageStats {
  totalPdfBytes: number;
  browserUsageBytes: number | null;
  browserQuotaBytes: number | null;
  orphanFileCount: number;
  cacheEntryCount: number;
}

export async function getStorageStats(): Promise<StorageStats> {
  const db = await getDB();
  const [books, fileKeys, cacheKeys] = await Promise.all([
    db.getAll('books'),
    db.getAllKeys('files'),
    db.getAllKeys('cache'),
  ]);

  const bookIdSet = new Set(books.map((b) => b.id));
  let orphanFileCount = 0;
  for (const key of fileKeys) {
    if (!bookIdSet.has(key)) {
      orphanFileCount++;
    }
  }

  const totalPdfBytes = books.reduce((sum, b) => sum + (b.missingFile ? 0 : b.fileSize), 0);

  let browserUsageBytes: number | null = null;
  let browserQuotaBytes: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      browserUsageBytes = estimate.usage ?? null;
      browserQuotaBytes = estimate.quota ?? null;
    } catch {
      // Ignore on unsupported browsers
    }
  }

  return {
    totalPdfBytes,
    browserUsageBytes,
    browserQuotaBytes,
    orphanFileCount,
    cacheEntryCount: cacheKeys.length,
  };
}

export async function cleanupOrphanCache(): Promise<{ removedFiles: number; removedCache: number }> {
  const db = await getDB();
  const [books, fileKeys, cacheKeys] = await Promise.all([
    db.getAll('books'),
    db.getAllKeys('files'),
    db.getAllKeys('cache'),
  ]);
  const bookIdSet = new Set(books.map((b) => b.id));

  let removedFiles = 0;
  const tx = db.transaction(['files', 'cache'], 'readwrite');
  for (const key of fileKeys) {
    if (!bookIdSet.has(key)) {
      await tx.objectStore('files').delete(key);
      removedFiles++;
    }
  }
  await tx.objectStore('cache').clear();
  await tx.done;

  return { removedFiles, removedCache: cacheKeys.length };
}

/* ==================== JSON BACKUP & RESTORE (v3 with Folders) ==================== */

export async function exportBackupData(): Promise<MangaShelfBackup> {
  const [folders, categories, books] = await Promise.all([
    getAllFolders(),
    getAllCategories(),
    getAllBooks(),
  ]);
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    folders,
    categories,
    books: books.map((b) => ({
      fileName: b.fileName,
      title: b.title,
      fileSize: b.fileSize,
      contentHash: b.contentHash,
      folderId: b.folderId ?? null,
      pageCount: b.pageCount,
      currentPage: b.currentPage,
      categoryIds: b.categoryIds,
      coverPage: b.coverPage,
      addedAt: b.addedAt,
      lastReadAt: b.lastReadAt,
    })),
  };
}

export async function importBackupData(backup: MangaShelfBackup): Promise<{
  matchedBooks: number;
  restoredPlaceholders: number;
  importedCategories: number;
  importedFolders: number;
}> {
  if (!backup || !Array.isArray(backup.categories) || !Array.isArray(backup.books)) {
    throw new Error('無效的 MangaShelf 備份檔格式');
  }

  const db = await getDB();
  const [existingFolders, existingCats, existingBooks] = await Promise.all([
    getAllFolders(),
    getAllCategories(),
    getAllBooks(),
  ]);

  // 1. Restore folders (preserving hierarchy by id or (parentId, name))
  const folderIdMap = new Map<string, string>();
  const existingFolderById = new Map(existingFolders.map((f) => [f.id, f]));
  const existingFolderByKey = new Map(
    existingFolders.map((f) => [`${f.parentId ?? 'ROOT'}::${f.name}`, f])
  );
  let importedFolders = 0;

  if (Array.isArray(backup.folders)) {
    // Sort parents before children (BFS/topological pass)
    const remaining = [...backup.folders];
    let guard = 0;
    while (remaining.length > 0 && guard < 20) {
      guard++;
      for (let i = remaining.length - 1; i >= 0; i--) {
        const f = remaining[i];
        const parentReady = !f.parentId || folderIdMap.has(f.parentId) || existingFolderById.has(f.parentId);
        if (!parentReady && guard < 15) continue;

        const mappedParent = f.parentId ? (folderIdMap.get(f.parentId) ?? f.parentId) : null;
        const compositeKey = `${mappedParent ?? 'ROOT'}::${f.name}`;

        if (existingFolderById.has(f.id)) {
          folderIdMap.set(f.id, f.id);
        } else if (existingFolderByKey.has(compositeKey)) {
          folderIdMap.set(f.id, existingFolderByKey.get(compositeKey)!.id);
        } else {
          const restoredFolder: MangaFolder = {
            ...f,
            parentId: mappedParent,
            accentColor: f.accentColor ?? 'champagne',
            icon: f.icon ?? 'folder',
          };
          await db.put('folders', restoredFolder);
          folderIdMap.set(f.id, restoredFolder.id);
          existingFolderById.set(restoredFolder.id, restoredFolder);
          existingFolderByKey.set(compositeKey, restoredFolder);
          importedFolders++;
        }
        remaining.splice(i, 1);
      }
    }
  }

  // 2. Restore categories / tags
  const catIdMap = new Map<string, string>();
  const existingCatByName = new Map(existingCats.map((c) => [c.name, c]));
  const existingCatById = new Map(existingCats.map((c) => [c.id, c]));

  let importedCategories = 0;
  for (const cat of backup.categories) {
    if (existingCatById.has(cat.id)) {
      catIdMap.set(cat.id, cat.id);
    } else if (existingCatByName.has(cat.name)) {
      catIdMap.set(cat.id, existingCatByName.get(cat.name)!.id);
    } else {
      await db.put('categories', {
        ...cat,
        color: cat.color ?? 'amber',
        icon: cat.icon ?? 'tag',
      });
      catIdMap.set(cat.id, cat.id);
      importedCategories++;
    }
  }

  // 3. Restore books (matching by contentHash or fileName)
  const existingBookByFileName = new Map(
    existingBooks.map((b) => [b.fileName.toLowerCase(), b])
  );
  const existingBookByHash = new Map(
    existingBooks.filter((b) => b.contentHash).map((b) => [b.contentHash!, b])
  );

  let matchedBooks = 0;
  let restoredPlaceholders = 0;

  for (const item of backup.books) {
    const mappedCats = Array.from(
      new Set(item.categoryIds.map((cid) => catIdMap.get(cid) ?? cid))
    );
    const mappedFolderId = item.folderId ? (folderIdMap.get(item.folderId) ?? item.folderId) : null;
    const existing =
      (item.contentHash ? existingBookByHash.get(item.contentHash) : undefined) ??
      existingBookByFileName.get(item.fileName.toLowerCase());

    if (existing) {
      await db.put('books', {
        ...existing,
        title: item.title,
        folderId: mappedFolderId ?? existing.folderId ?? null,
        categoryIds: mappedCats,
        coverPage: item.coverPage || 1,
        currentPage: Math.min(
          Math.max(1, item.currentPage || 1),
          existing.pageCount || item.pageCount || 1
        ),
        lastReadAt: item.lastReadAt,
      });
      matchedBooks++;
    } else {
      const placeholder: MangaBook = {
        id: generateId(),
        fileName: item.fileName,
        title: item.title,
        fileSize: item.fileSize || 0,
        contentHash: item.contentHash,
        folderId: mappedFolderId,
        pageCount: item.pageCount || 0,
        currentPage: item.currentPage || 1,
        categoryIds: mappedCats,
        coverPage: item.coverPage || 1,
        coverThumb: '',
        addedAt: item.addedAt || Date.now(),
        lastReadAt: item.lastReadAt ?? null,
        missingFile: true,
      };
      await db.put('books', placeholder);
      restoredPlaceholders++;
    }
  }

  return { matchedBooks, restoredPlaceholders, importedCategories, importedFolders };
}
