import React, { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { BookMarked, Moon, Settings, Sun, Upload } from 'lucide-react';
import { APP_NAME, APP_VERSION } from './constants/version';
import {
  DEFAULT_SETTINGS,
  deleteBook,
  deleteCategory,
  getAllBooks,
  getAllCategories,
  getSettings,
  putBook,
  putBookFile,
  putCategory,
  saveSettings,
} from './services/db';
import { extractPdfMetaAndCover } from './services/pdfEngine';
import type {
  AppSettings,
  CategoryColorId,
  CategoryIconId,
  ImportProgress,
  MangaBook,
  MangaCategory,
  SortDirection,
  SortField,
} from './types';
import { generateId, stripPdfExtension } from './utils/format';
import { BookshelfView } from './components/BookshelfView';
import { BookDetailModal } from './components/BookDetailModal';
import { CategoryManagerModal } from './components/CategoryManagerModal';
import { CoverPickerModal } from './components/CoverPickerModal';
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

  const [importProgress, setImportProgress] = useState<ImportProgress>({
    active: false,
    total: 0,
    completed: 0,
    currentFileName: '',
    errors: [],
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
    })();
  }, []);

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

  // Batch import 50+ PDFs sequentially with automatic target category assignment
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
      currentFileName: files[0].name,
      errors: [],
    });

    const existingBooks = await getAllBooks();
    const byFileName = new Map(existingBooks.map((b) => [b.fileName.toLowerCase(), b]));
    const errors: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setImportProgress({
        active: true,
        total: files.length,
        completed: i,
        currentFileName: file.name,
        errors,
      });

      try {
        const existing = byFileName.get(file.name.toLowerCase());
        const targetCoverPage = existing?.coverPage || 1;
        const { pageCount, coverThumb } = await extractPdfMetaAndCover(file, targetCoverPage);

        const bookId = existing?.id || generateId();
        const mergedCats = existing
          ? targetCategoryId && !existing.categoryIds.includes(targetCategoryId)
            ? [...existing.categoryIds, targetCategoryId]
            : existing.categoryIds
          : targetCategoryId
            ? [targetCategoryId]
            : [];

        const bookRecord: MangaBook = existing
          ? {
              ...existing,
              fileSize: file.size,
              pageCount,
              coverThumb,
              categoryIds: mergedCats,
              currentPage: Math.min(Math.max(1, existing.currentPage || 1), pageCount),
              missingFile: false,
            }
          : {
              id: bookId,
              fileName: file.name,
              title: stripPdfExtension(file.name),
              fileSize: file.size,
              pageCount,
              currentPage: 1,
              categoryIds: mergedCats,
              coverPage: 1,
              coverThumb,
              addedAt: Date.now() + i,
              lastReadAt: null,
              missingFile: false,
            };

        await putBookFile(bookId, file);
        await putBook(bookRecord);
        byFileName.set(file.name.toLowerCase(), bookRecord);
      } catch {
        errors.push(file.name);
      }
    }

    await refreshLibrary();
    setImportProgress({
      active: false,
      total: files.length,
      completed: files.length,
      currentFileName: '',
      errors,
    });

    if (errors.length > 0) {
      window.alert(`有 ${errors.length} 個 PDF 匯入失敗：\n${errors.slice(0, 5).join('\n')}`);
    }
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
