import React, { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { BookMarked, HardDrive, Loader2, Moon, Settings, Sun, Upload } from 'lucide-react';
import { APP_NAME, APP_VERSION } from './constants/version';
import {
  DEFAULT_SETTINGS,
  deleteBook,
  deleteCategory,
  getAllBooks,
  getAllCategories,
  getSettings,
  putBook,
  putCategory,
  saveSettings,
} from './services/db';
import {
  deleteBookBinary,
  getBookBinaryAsBlob,
  isNativeFileStorage,
  migrateIdbFilesToNative,
  saveBookBinary,
} from './services/fileStorage';
import { extractPdfMetaAndCover } from './services/pdfEngine';
import type {
  AppSettings,
  CategoryColorId,
  CategoryIconId,
  DuplicateCandidate,
  DuplicateResolution,
  ImportProgress,
  MangaBook,
  MangaCategory,
  MigrationProgress,
  SortDirection,
  SortField,
} from './types';
import { computeFileFingerprint } from './utils/fingerprint';
import { generateId, stripPdfExtension } from './utils/format';
import { BookshelfView } from './components/BookshelfView';
import { BookDetailModal } from './components/BookDetailModal';
import { CategoryManagerModal } from './components/CategoryManagerModal';
import { CoverPickerModal } from './components/CoverPickerModal';
import { DuplicateWarningModal } from './components/DuplicateWarningModal';
import { ImportModal } from './components/ImportModal';
import { LockScreen } from './components/LockScreen';
import { MangaReader } from './components/MangaReader';
import { PrivacyShield } from './components/PrivacyShield';
import { QuickCategorizeSheet } from './components/QuickCategorizeSheet';
import { SettingsModal } from './components/SettingsModal';

export function App() {
  const [books, setBooks] = useState<MangaBook[]>([]);
  const [categories, setCategories] = useState<MangaCategory[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  // Security states
  const [locked, setLocked] = useState(false);
  const [resumeSignal, setResumeSignal] = useState(0);
  const [privacyShieldVisible, setPrivacyShieldVisible] = useState(false);

  // Active modals / reader
  const [readingBook, setReadingBook] = useState<MangaBook | null>(null);
  const [menuBook, setMenuBook] = useState<MangaBook | null>(null);
  const [quickCategorizeBook, setQuickCategorizeBook] = useState<MangaBook | null>(null);
  const [coverPickerBook, setCoverPickerBook] = useState<MangaBook | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showCategoriesModal, setShowCategoriesModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  // Pending target category for "匯入即歸類"
  const pendingImportCategoryRef = useRef<string | null>(null);

  // Pending duplicate resolution session
  const [pendingDuplicateSession, setPendingDuplicateSession] = useState<{
    newItems: Array<{ file: File; contentHash: string; restoreBook?: MangaBook }>;
    duplicates: DuplicateCandidate[];
    targetCategoryId: string | null;
  } | null>(null);

  const [importProgress, setImportProgress] = useState<ImportProgress>({
    active: false,
    total: 0,
    completed: 0,
    currentFileName: '',
    errors: [],
  });

  const [migrationProgress, setMigrationProgress] = useState<MigrationProgress>({
    active: false,
    total: 0,
    completed: 0,
    currentTitle: '',
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshLibrary = useCallback(async () => {
    const [allBooks, allCats] = await Promise.all([getAllBooks(), getAllCategories()]);
    setBooks(allBooks);
    setCategories(allCats);
  }, []);

  // Initial hydration
  useEffect(() => {
    void (async () => {
      const [loadedSettings, allBooks, allCats] = await Promise.all([
        getSettings(),
        getAllBooks(),
        getAllCategories(),
      ]);
      setSettings(loadedSettings);
      setBooks(allBooks);
      setCategories(allCats);
      if (loadedSettings.appLock.enabled) {
        setLocked(true);
      }
      setReady(true);

      // Android Native: seamlessly migrate any legacy IndexedDB PDFs into Directory.Data/comics/
      if (isNativeFileStorage()) {
        const result = await migrateIdbFilesToNative((prog) => {
          setMigrationProgress(prog);
        });
        if (result.migratedCount > 0) {
          await refreshLibrary();
        }
      }
    })();
  }, [refreshLibrary]);

  // Sync theme color meta tag
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', settings.theme === 'dark-gallery' ? '#111114' : '#f5efe6');
    }
  }, [settings.theme]);

  // Multi-tasking Anti-Peeping Privacy Shield & Auto-Biometric Prompt on Foreground Resume
  useEffect(() => {
    const shieldEnabled = settings.appLock.privacyShieldEnabled;
    const lockEnabled = settings.appLock.enabled;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (shieldEnabled) setPrivacyShieldVisible(true);
        if (lockEnabled) setLocked(true);
      } else {
        setPrivacyShieldVisible(false);
        if (lockEnabled) {
          setResumeSignal((n) => n + 1);
        }
      }
    };

    const handleBlur = () => {
      if (shieldEnabled) setPrivacyShieldVisible(true);
    };

    const handleFocus = () => {
      setPrivacyShieldVisible(false);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);

    let capListener: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          if (shieldEnabled) setPrivacyShieldVisible(true);
          if (lockEnabled) setLocked(true);
        } else {
          setPrivacyShieldVisible(false);
          if (lockEnabled) {
            setResumeSignal((n) => n + 1);
          }
        }
      }).then((handle) => {
        capListener = handle;
      });
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      if (capListener) void capListener.remove();
    };
  }, [settings.appLock.privacyShieldEnabled, settings.appLock.enabled]);

  const handleUpdateSettings = useCallback(async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  }, []);

  const handlePickFilesForCategory = (categoryId: string | null) => {
    pendingImportCategoryRef.current = categoryId;
    fileInputRef.current?.click();
  };

  // Execute final import queue sequentially (keeps iPad / mobile RAM low)
  const executeImportQueue = async (
    tasks: Array<{
      file: File;
      contentHash: string;
      mode: 'new' | 'restore' | 'overwrite' | 'keepBoth';
      existingBook?: MangaBook;
    }>,
    targetCategoryId: string | null
  ) => {
    if (tasks.length === 0) return;

    setImportProgress({
      active: true,
      total: tasks.length,
      completed: 0,
      currentFileName: tasks[0].file.name,
      errors: [],
    });

    const errors: string[] = [];

    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      const { file, contentHash, mode, existingBook } = task;
      setImportProgress({
        active: true,
        total: tasks.length,
        completed: i,
        currentFileName: file.name,
        errors,
      });

      try {
        if ((mode === 'overwrite' || mode === 'restore') && existingBook) {
          const targetCoverPage = existingBook.coverPage || 1;
          const { pageCount, coverThumb } = await extractPdfMetaAndCover(file, targetCoverPage);
          const mergedCats =
            mode === 'restore' &&
            targetCategoryId &&
            !existingBook.categoryIds.includes(targetCategoryId)
              ? [...existingBook.categoryIds, targetCategoryId]
              : existingBook.categoryIds;

          const { nativeFilePath } = await saveBookBinary(existingBook.id, file);
          const updatedBook: MangaBook = {
            ...existingBook,
            fileSize: file.size,
            contentHash,
            nativeFilePath: nativeFilePath ?? existingBook.nativeFilePath,
            pageCount,
            coverThumb,
            categoryIds: mergedCats,
            currentPage: Math.min(Math.max(1, existingBook.currentPage || 1), pageCount),
            missingFile: false,
          };
          await putBook(updatedBook);
        } else {
          const { pageCount, coverThumb } = await extractPdfMetaAndCover(file, 1);
          const bookId = generateId();
          const baseTitle = stripPdfExtension(file.name);
          const finalTitle =
            mode === 'keepBoth' && existingBook && baseTitle === existingBook.title
              ? `${baseTitle} (副本)`
              : baseTitle;

          const { nativeFilePath } = await saveBookBinary(bookId, file);
          const bookRecord: MangaBook = {
            id: bookId,
            fileName: file.name,
            title: finalTitle,
            fileSize: file.size,
            contentHash,
            nativeFilePath,
            pageCount,
            currentPage: 1,
            categoryIds: targetCategoryId ? [targetCategoryId] : [],
            coverPage: 1,
            coverThumb,
            addedAt: Date.now() + i,
            lastReadAt: null,
            missingFile: false,
          };
          await putBook(bookRecord);
        }
      } catch {
        errors.push(file.name);
      }
    }

    await refreshLibrary();
    setImportProgress({
      active: false,
      total: tasks.length,
      completed: tasks.length,
      currentFileName: '',
      errors,
    });

    if (errors.length > 0) {
      window.alert(`有 ${errors.length} 個 PDF 匯入失敗：\n${errors.slice(0, 5).join('\n')}`);
    }
  };

  // Batch import 50+ PDFs with automatic fileSize + SHA-256 fingerprint duplicate detection
  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    e.target.value = '';
    if (files.length === 0) return;

    const targetCategoryId = pendingImportCategoryRef.current;
    pendingImportCategoryRef.current = null;

    setImportProgress({
      active: true,
      total: files.length,
      completed: 0,
      currentFileName: `正在掃描指紋：${files[0].name}`,
      errors: [],
    });

    const existingBooks = await getAllBooks();
    const byHash = new Map<string, MangaBook>();
    const bySizeNoHash = new Map<number, MangaBook[]>();
    const missingByFileName = new Map<string, MangaBook>();

    for (const b of existingBooks) {
      if (b.missingFile) {
        missingByFileName.set(b.fileName.toLowerCase(), b);
        continue;
      }
      if (b.contentHash) {
        byHash.set(b.contentHash, b);
      } else {
        const list = bySizeNoHash.get(b.fileSize) ?? [];
        list.push(b);
        bySizeNoHash.set(b.fileSize, list);
      }
    }

    const newItems: Array<{ file: File; contentHash: string; restoreBook?: MangaBook }> = [];
    const duplicates: DuplicateCandidate[] = [];
    const seenBatchHashes = new Map<string, MangaBook>();

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setImportProgress({
        active: true,
        total: files.length,
        completed: i,
        currentFileName: `正在比對指紋：${file.name}`,
        errors: [],
      });

      const contentHash = await computeFileFingerprint(file);

      // 1. JSON-restored placeholder matching by fileName -> seamlessly restore without duplicate warning
      const missingMatch = missingByFileName.get(file.name.toLowerCase());
      if (missingMatch) {
        newItems.push({ file, contentHash, restoreBook: missingMatch });
        missingByFileName.delete(file.name.toLowerCase());
        continue;
      }

      // 2. Lazily compute fingerprint for older books that share the exact same fileSize
      const legacyCandidates = bySizeNoHash.get(file.size);
      if (legacyCandidates && legacyCandidates.length > 0) {
        for (const legacy of legacyCandidates) {
          const blob = await getBookBinaryAsBlob(legacy);
          if (blob) {
            const legacyHash = await computeFileFingerprint(blob);
            legacy.contentHash = legacyHash;
            await putBook(legacy);
            byHash.set(legacyHash, legacy);
          }
        }
        bySizeNoHash.delete(file.size);
      }

      // 3. Check fingerprint match against existing library or earlier file in this batch
      const matchedExisting = byHash.get(contentHash) ?? seenBatchHashes.get(contentHash);
      if (matchedExisting) {
        duplicates.push({
          id: generateId(),
          file,
          contentHash,
          existingBook: matchedExisting,
          matchType: 'fingerprint',
        });
      } else {
        newItems.push({ file, contentHash });
        seenBatchHashes.set(contentHash, {
          id: `batch-${i}`,
          fileName: file.name,
          title: stripPdfExtension(file.name),
          fileSize: file.size,
          contentHash,
          pageCount: 0,
          currentPage: 1,
          categoryIds: [],
          coverPage: 1,
          coverThumb: '',
          addedAt: Date.now(),
          lastReadAt: null,
        });
      }
    }

    setImportProgress({
      active: false,
      total: files.length,
      completed: files.length,
      currentFileName: '',
      errors: [],
    });

    if (duplicates.length > 0) {
      setPendingDuplicateSession({
        newItems,
        duplicates,
        targetCategoryId,
      });
    } else {
      await executeImportQueue(
        newItems.map((item) => ({
          file: item.file,
          contentHash: item.contentHash,
          mode: item.restoreBook ? 'restore' : 'new',
          existingBook: item.restoreBook,
        })),
        targetCategoryId
      );
    }
  };

  const handleResolveDuplicates = async (resolutions: Record<string, DuplicateResolution>) => {
    const session = pendingDuplicateSession;
    setPendingDuplicateSession(null);
    if (!session) return;

    const tasks: Array<{
      file: File;
      contentHash: string;
      mode: 'new' | 'restore' | 'overwrite' | 'keepBoth';
      existingBook?: MangaBook;
    }> = session.newItems.map((item) => ({
      file: item.file,
      contentHash: item.contentHash,
      mode: item.restoreBook ? 'restore' : 'new',
      existingBook: item.restoreBook,
    }));

    for (const dup of session.duplicates) {
      const action = resolutions[dup.id] ?? 'skip';
      if (action === 'skip') continue;
      if (action === 'overwrite' && !dup.existingBook.id.startsWith('batch-')) {
        tasks.push({
          file: dup.file,
          contentHash: dup.contentHash,
          mode: 'overwrite',
          existingBook: dup.existingBook,
        });
      } else if (action === 'keepBoth') {
        tasks.push({
          file: dup.file,
          contentHash: dup.contentHash,
          mode: 'keepBoth',
          existingBook: dup.existingBook,
        });
      }
    }

    await executeImportQueue(tasks, session.targetCategoryId);
  };

  const handleOpenBook = (book: MangaBook) => {
    if (book.missingFile) {
      window.alert(
        `「${book.title}」為 JSON 還原記錄，請點擊「匯入 PDF」重新選取檔名為「${book.fileName}」的檔案即可自動配對並恢復進度。`
      );
      return;
    }
    setReadingBook(book);
  };

  const handleProgressChange = useCallback((bookId: string, page: number) => {
    const now = Date.now();
    setBooks((prev) =>
      prev.map((b) => {
        if (b.id !== bookId) return b;
        const updated: MangaBook = { ...b, currentPage: page, lastReadAt: now };
        void putBook(updated);
        return updated;
      })
    );
  }, []);

  const handleSaveBook = async (updated: MangaBook) => {
    await putBook(updated);
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  };

  const handleDeleteBook = async (bookId: string) => {
    const target = books.find((b) => b.id === bookId);
    await deleteBookBinary(bookId, target?.nativeFilePath);
    await deleteBook(bookId);
    setBooks((prev) => prev.filter((b) => b.id !== bookId));
  };

  const handleQuickApplyCategory = async (book: MangaBook, categoryId: string | null) => {
    const updated: MangaBook = {
      ...book,
      categoryIds: categoryId ? [categoryId] : [],
    };
    await handleSaveBook(updated);
  };

  const handleBatchMoveToCategory = async (bookIds: string[], categoryId: string | null) => {
    const idSet = new Set(bookIds);
    const updatedBooks = books.map((b) => {
      if (!idSet.has(b.id)) return b;
      const nextBook: MangaBook = {
        ...b,
        categoryIds: categoryId ? [categoryId] : [],
      };
      void putBook(nextBook);
      return nextBook;
    });
    setBooks(updatedBooks);
  };

  const handleBatchDelete = async (bookIds: string[]) => {
    for (const id of bookIds) {
      const target = books.find((b) => b.id === id);
      await deleteBookBinary(id, target?.nativeFilePath);
      await deleteBook(id);
    }
    const idSet = new Set(bookIds);
    setBooks((prev) => prev.filter((b) => !idSet.has(b.id)));
  };

  const handleAddCategory = async (
    name: string,
    color: CategoryColorId,
    icon: CategoryIconId
  ): Promise<MangaCategory> => {
    const newCat: MangaCategory = {
      id: generateId(),
      name,
      color,
      icon,
      order: categories.length,
      createdAt: Date.now(),
    };
    await putCategory(newCat);
    setCategories((prev) => [...prev, newCat]);
    return newCat;
  };

  const handleUpdateCategory = async (
    id: string,
    name: string,
    color: CategoryColorId,
    icon: CategoryIconId
  ) => {
    const target = categories.find((c) => c.id === id);
    if (!target) return;
    const updated: MangaCategory = { ...target, name, color, icon };
    await putCategory(updated);
    setCategories((prev) => prev.map((c) => (c.id === id ? updated : c)));
  };

  const handleDeleteCategory = async (id: string) => {
    await deleteCategory(id);
    await refreshLibrary();
  };

  const isDark = settings.theme === 'dark-gallery';

  if (!ready) {
    return (
      <div className="flex h-full items-center justify-center bg-[#111114] text-amber-400">
        <span className="text-sm font-medium tracking-wider">正在開啟 MangaShelf 漫畫書閣...</span>
      </div>
    );
  }

  return (
    <div
      className={`min-h-full transition-colors duration-300 ${
        isDark ? 'theme-dark-gallery' : 'theme-warm-wood'
      }`}
    >
      {/* Hidden multi-PDF file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        onChange={handleFilesSelected}
        className="hidden"
      />

      {/* Top Navigation Bar */}
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-xl pt-safe ${
          isDark
            ? 'border-white/8 bg-[#111114]/85 text-zinc-100'
            : 'border-amber-900/15 bg-[#f6efe4]/90 text-stone-900'
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 sm:px-5 py-3">
          {/* App Brand & Version */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-zinc-950 shadow-md shadow-amber-500/25">
              <BookMarked className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base sm:text-lg font-extrabold tracking-tight">
                  {APP_NAME}
                </h1>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    isDark
                      ? 'bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30'
                      : 'bg-amber-600/15 text-amber-900 ring-1 ring-amber-700/25'
                  }`}
                >
                  {APP_VERSION}
                </span>
              </div>
              <p className="hidden sm:block text-[11px] opacity-60">
                私人離線 PDF 漫畫美術館 ・ 共 {books.length} 本藏書
              </p>
            </div>
          </div>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              disabled={importProgress.active}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 sm:px-4 py-2 text-xs sm:text-sm font-bold text-zinc-950 shadow-md shadow-amber-500/20 transition hover:bg-amber-400 active:scale-95 disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              <span>匯入 PDF</span>
            </button>

            <button
              type="button"
              onClick={() =>
                void handleUpdateSettings({
                  ...settings,
                  theme: isDark ? 'warm-wood' : 'dark-gallery',
                })
              }
              title={isDark ? '切換至溫潤木紋書架' : '切換至深色美術館書架'}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                isDark
                  ? 'border-white/10 bg-zinc-900 text-amber-400 hover:bg-zinc-800'
                  : 'border-stone-300 bg-white text-amber-700 hover:bg-stone-100'
              }`}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              title="設定、隱私鎖與 JSON 備份"
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                isDark
                  ? 'border-white/10 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                  : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Android Native Auto-Migration Progress Banner */}
      {migrationProgress.active && (
        <div className="mx-auto max-w-7xl px-3 sm:px-5 pt-3">
          <div
            className={`rounded-2xl border p-3.5 shadow-lg ${
              isDark
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200'
                : 'border-emerald-600/35 bg-emerald-100/85 text-emerald-950'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
                <HardDrive className="h-4 w-4 text-emerald-500" />
                正在無痛升級本機原生儲存（{migrationProgress.completed} / {migrationProgress.total}）
              </span>
              <span>
                {Math.round(
                  (migrationProgress.completed / Math.max(1, migrationProgress.total)) * 100
                )}
                %
              </span>
            </div>
            <p className="mt-1 truncate text-[11px] opacity-80">
              正在搬移：{migrationProgress.currentTitle}（完整保留分類、封面與閱讀進度，請勿關閉 App）
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/20">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{
                  width: `${(migrationProgress.completed / Math.max(1, migrationProgress.total)) * 100}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Main Bookshelf */}
      <BookshelfView
        books={books}
        categories={categories}
        isDark={isDark}
        gridColumns={settings.gridColumns}
        sortField={settings.sortField}
        sortDirection={settings.sortDirection}
        importProgress={importProgress}
        onChangeGridColumns={(cols) =>
          void handleUpdateSettings({ ...settings, gridColumns: cols })
        }
        onChangeSort={(field: SortField, direction: SortDirection) =>
          void handleUpdateSettings({ ...settings, sortField: field, sortDirection: direction })
        }
        onTriggerImport={() => setShowImportModal(true)}
        onOpenBook={handleOpenBook}
        onOpenBookMenu={(book) => setMenuBook(book)}
        onOpenQuickCategorize={(book) => setQuickCategorizeBook(book)}
        onOpenCategoryManager={() => setShowCategoriesModal(true)}
        onBatchMoveToCategory={handleBatchMoveToCategory}
        onBatchDelete={handleBatchDelete}
      />

      {/* Duplicate File Warning Modal */}
      {pendingDuplicateSession && (
        <DuplicateWarningModal
          duplicates={pendingDuplicateSession.duplicates}
          newFileCount={pendingDuplicateSession.newItems.length}
          isDark={isDark}
          onCancel={() => setPendingDuplicateSession(null)}
          onResolve={(resolutions) => void handleResolveDuplicates(resolutions)}
        />
      )}

      {/* Import-and-Categorize Modal */}
      {showImportModal && (
        <ImportModal
          categories={categories}
          isDark={isDark}
          onClose={() => setShowImportModal(false)}
          onPickFilesForCategory={handlePickFilesForCategory}
          onQuickCreateCategory={handleAddCategory}
        />
      )}

      {/* One-Tap Quick Categorize Bottom Sheet */}
      {quickCategorizeBook && (
        <QuickCategorizeSheet
          book={books.find((b) => b.id === quickCategorizeBook.id) ?? quickCategorizeBook}
          categories={categories}
          isDark={isDark}
          onClose={() => setQuickCategorizeBook(null)}
          onApplyCategory={handleQuickApplyCategory}
          onCreateAndApply={async (book, name, color, icon) => {
            const created = await handleAddCategory(name, color, icon);
            await handleQuickApplyCategory(book, created.id);
          }}
        />
      )}

      {/* Book Detail Modal */}
      {menuBook && (
        <BookDetailModal
          book={menuBook}
          categories={categories}
          isDark={isDark}
          onClose={() => setMenuBook(null)}
          onSave={handleSaveBook}
          onOpenCoverPicker={() => setCoverPickerBook(menuBook)}
          onDelete={handleDeleteBook}
        />
      )}

      {/* Cover Picker Modal */}
      {coverPickerBook && (
        <CoverPickerModal
          book={coverPickerBook}
          isDark={isDark}
          onClose={() => setCoverPickerBook(null)}
          onSelectCover={async (pageNumber, coverThumb) => {
            await handleSaveBook({
              ...coverPickerBook,
              coverPage: pageNumber,
              coverThumb,
            });
          }}
        />
      )}

      {/* Category Manager Modal */}
      {showCategoriesModal && (
        <CategoryManagerModal
          categories={categories}
          isDark={isDark}
          onClose={() => setShowCategoriesModal(false)}
          onAdd={async (name, color, icon) => {
            await handleAddCategory(name, color, icon);
          }}
          onUpdate={handleUpdateCategory}
          onDelete={handleDeleteCategory}
        />
      )}

      {/* Settings Modal */}
      {showSettingsModal && (
        <SettingsModal
          settings={settings}
          books={books}
          isDark={isDark}
          onUpdateSettings={handleUpdateSettings}
          onLibraryChanged={refreshLibrary}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {/* Fullscreen Immersive Manga Reader */}
      {readingBook && (
        <MangaReader
          book={books.find((b) => b.id === readingBook.id) ?? readingBook}
          readerMode={settings.readerMode}
          doublePageMode={settings.doublePageMode}
          brightness={settings.brightness}
          onUpdateReaderPrefs={(prefs) =>
            void handleUpdateSettings({ ...settings, ...prefs })
          }
          onProgressChange={handleProgressChange}
          onClose={() => setReadingBook(null)}
        />
      )}

      {/* Fingerprint-First App Lock Screen */}
      {locked && settings.appLock.enabled && (
        <LockScreen
          config={settings.appLock}
          resumeSignal={resumeSignal}
          onUnlock={() => setLocked(false)}
        />
      )}

      {/* Anti-Peeping Privacy Shield */}
      <PrivacyShield visible={privacyShieldVisible} />
    </div>
  );
}

export default App;
