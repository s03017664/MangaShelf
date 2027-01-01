import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  type AppSettings,
  type MangaBook,
  type MangaCategory,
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
    dbPromise = openDB<MangaShelfDBSchema>('MangaShelfDB', 1, {
      upgrade(db) {
        const bookStore = db.createObjectStore('books', { keyPath: 'id' });
        bookStore.createIndex('by-fileName', 'fileName', { unique: false });
        bookStore.createIndex('by-lastReadAt', 'lastReadAt', { unique: false });

        db.createObjectStore('files', { keyPath: 'id' });

        const catStore = db.createObjectStore('categories', { keyPath: 'id' });
        catStore.createIndex('by-order', 'order', { unique: false });

        db.createObjectStore('settings', { keyPath: 'key' });
        db.createObjectStore('cache', { keyPath: 'key' });
      },
    });
  }
  return dbPromise;
}

export async function getAllBooks(): Promise<MangaBook[]> {
  const db = await getDB();
  return db.getAll('books');
}

export async function getBook(id: string): Promise<MangaBook | undefined> {
  const db = await getDB();
  return db.get('books', id);
}

export async function putBook(book: MangaBook): Promise<void> {
  const db = await getDB();
  await db.put('books', book);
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

export async function exportBackupData(): Promise<MangaShelfBackup> {
  const [categories, books] = await Promise.all([getAllCategories(), getAllBooks()]);
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    categories,
    books: books.map((b) => ({
      fileName: b.fileName,
      title: b.title,
      fileSize: b.fileSize,
      contentHash: b.contentHash,
      pageCount: b.pageCount,
      currentPage: b.currentPage,
      categoryIds: b.categoryIds,
      coverPage: b.coverPage,
      addedAt: b.addedAt,
      lastReadAt: b.lastReadAt,
    })),
  };
}

export async function importBackupData(
  backup: MangaShelfBackup
): Promise<{ matchedBooks: number; restoredPlaceholders: number; importedCategories: number }> {
  if (!backup || !Array.isArray(backup.categories) || !Array.isArray(backup.books)) {
    throw new Error('無效的 MangaShelf 備份檔格式');
  }

  const db = await getDB();
  const existingCats = await getAllCategories();
  const existingBooks = await getAllBooks();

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
      await db.put('categories', cat);
      catIdMap.set(cat.id, cat.id);
      importedCategories++;
    }
  }

  const existingBookByFileName = new Map(
    existingBooks.map((b) => [b.fileName.toLowerCase(), b])
  );

  let matchedBooks = 0;
  let restoredPlaceholders = 0;

  for (const item of backup.books) {
    const mappedCats = Array.from(
      new Set(item.categoryIds.map((cid) => catIdMap.get(cid) ?? cid))
    );
    const key = item.fileName.toLowerCase();
    const existing = existingBookByFileName.get(key);

    if (existing) {
      await db.put('books', {
        ...existing,
        title: item.title,
        categoryIds: mappedCats,
        coverPage: item.coverPage || 1,
        currentPage: Math.min(Math.max(1, item.currentPage || 1), existing.pageCount || item.pageCount || 1),
        lastReadAt: item.lastReadAt,
      });
      matchedBooks++;
    } else {
      const placeholder: MangaBook = {
        id: generateId(),
        fileName: item.fileName,
        title: item.title,
        fileSize: item.fileSize || 0,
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

  return { matchedBooks, restoredPlaceholders, importedCategories };
}
