import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { BookMarked, HardDrive, Loader2, Moon, Settings, Sun, Upload } from 'lucide-react';
import { APP_NAME, APP_VERSION } from './constants/version';
import {
  DEFAULT_SETTINGS,
  deleteBook,
  deleteCategory,
  deleteFolderKeepBooks,
  deleteFoldersSubtreeRecords,
  ensureDefaultFoldersSeeded,
  getAllBooks,
  getAllCategories,
  getAllFolders,
  getDescendantFolderIds,
  getSettings,
  putBook,
  putCategory,
  putFolder,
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
  FolderAccentColor,
  FolderIconId,
  FolderViewMode,
  ImportProgress,
  MangaBook,
  MangaCategory,
  MangaFolder,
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
import { FolderEditorModal } from './components/FolderEditorModal';
import { FolderUnlockModal } from './components/FolderUnlockModal';
import { GalleryLightbox } from './components/GalleryLightbox';
import { ImportModal } from './components/ImportModal';
import { LockScreen } from './components/LockScreen';
import { MangaReader } from './components/MangaReader';
import { MoveToFolderSheet } from './components/MoveToFolderSheet';
import { PrivacyShield } from './components/PrivacyShield';
import { QuickCategorizeSheet } from './components/QuickCategorizeSheet';
import { SettingsModal } from './components/SettingsModal';

export function App() {
  const [books, setBooks] = useState<MangaBook[]>([]);
  const [folders, setFolders] = useState<MangaFolder[]>([]);
  const [categories, setCategories] = useState<MangaCategory[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  // Active folder navigation (null = Root Collector's Home)
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  // In-memory unlocked folder IDs (cleared on returning to Root Home or app background!)
  const [unlockedFolderIds, setUnlockedFolderIds] = useState<Set<string>>(new Set());
  const [pendingUnlockFolder, setPendingUnlockFolder] = useState<MangaFolder | null>(null);

  // Security states
  const [locked, setLocked] = useState(false);
  const [resumeSignal, setResumeSignal] = useState(0);
  const [privacyShieldVisible, setPrivacyShieldVisible] = useState(false);

  // Active modals / reader / gallery lightbox
  const [readingBook, setReadingBook] = useState<MangaBook | null>(null);
  const [lightboxSession, setLightboxSession] = useState<{
    books: MangaBook[];
    initialBookId: string;
  } | null>(null);
  const [menuBook, setMenuBook] = useState<MangaBook | null>(null);
  const [quickCategorizeBook, setQuickCategorizeBook] = useState<MangaBook | null>(null);
  const [coverPickerBook, setCoverPickerBook] = useState<MangaBook | null>(null);
  const [importModalFolderId, setImportModalFolderId] = useState<string | null | undefined>(
    undefined
  );
  const [showCategoriesModal, setShowCategoriesModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  // Folder editor & Move-to-Folder states
  const [folderEditorState, setFolderEditorState] = useState<
    | { mode: 'create'; parentId: string | null }
    | { mode: 'edit'; folder: MangaFolder }
    | null
  >(null);

  const [moveSheetState, setMoveSheetState] = useState<{
    bookIds: string[];
    title: string;
    currentFolderId: string | null;
  } | null>(null);

  // Pending target folder + tag for "匯入即定位"
  const pendingImportTargetRef = useRef<{ folderId: string | null; categoryId: string | null }>({
    folderId: null,
    categoryId: null,
  });

  // Pending duplicate resolution session
  const [pendingDuplicateSession, setPendingDuplicateSession] = useState<{
    newItems: Array<{ file: File; contentHash: string; restoreBook?: MangaBook }>;
    duplicates: DuplicateCandidate[];
    targetFolderId: string | null;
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
    const [allBooks, allFolders, allCats] = await Promise.all([
      getAllBooks(),
      getAllFolders(),
      getAllCategories(),
    ]);
    setBooks(allBooks);
    setFolders(allFolders);
    setCategories(allCats);
  }, []);

  // Initial hydration + safe default folder seed + Android native storage migration
  useEffect(() => {
    void (async () => {
      await ensureDefaultFoldersSeeded();
      const [loadedSettings, allBooks, allFolders, allCats] = await Promise.all([
        getSettings(),
        getAllBooks(),
        getAllFolders(),
        getAllCategories(),
      ]);
      setSettings(loadedSettings);
      setBooks(allBooks);
      setFolders(allFolders);
      setCategories(allCats);
      if (loadedSettings.appLock.enabled) {
        setLocked(true);
      }
      setReady(true);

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
      meta.setAttribute('content', settings.theme === 'dark-gallery' ? '#0d0d10' : '#f6f1e9');
    }
  }, [settings.theme]);

  // Multi-tasking Anti-Peeping Privacy Shield & Auto-Biometric Prompt on Foreground Resume
  useEffect(() => {
    const shieldEnabled = settings.appLock.privacyShieldEnabled;
    const lockEnabled = settings.appLock.enabled;

    const lockAllFoldersOnBackground = () => {
      setUnlockedFolderIds(new Set());
      setPendingUnlockFolder(null);
      setCurrentFolderId((prev) => {
        if (!prev) return null;
        return null;
      });
      setReadingBook(null);
      setLightboxSession(null);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (shieldEnabled) setPrivacyShieldVisible(true);
        if (lockEnabled) setLocked(true);
        lockAllFoldersOnBackground();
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
          lockAllFoldersOnBackground();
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

  const handlePickFiles = (options: { folderId: string | null; categoryId: string | null }) => {
    pendingImportTargetRef.current = options;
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
    targetFolderId: string | null,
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
          const { pageCount, coverThumb, coverWidth, coverHeight } = await extractPdfMetaAndCover(
            file,
            targetCoverPage
          );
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
            folderId: existingBook.folderId ?? targetFolderId ?? null,
            pageCount,
            coverThumb,
            coverWidth,
            coverHeight,
            categoryIds: mergedCats,
            currentPage: Math.min(Math.max(1, existingBook.currentPage || 1), pageCount),
            missingFile: false,
          };
          await putBook(updatedBook);
        } else {
          const { pageCount, coverThumb, coverWidth, coverHeight } = await extractPdfMetaAndCover(
            file,
            1
          );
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
            folderId: targetFolderId,
            pageCount,
            currentPage: 1,
            categoryIds: targetCategoryId ? [targetCategoryId] : [],
            coverPage: 1,
            coverThumb,
            coverWidth,
            coverHeight,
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

    const { folderId: targetFolderId, categoryId: targetCategoryId } =
      pendingImportTargetRef.current;
    pendingImportTargetRef.current = { folderId: null, categoryId: null };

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

      const missingMatch = missingByFileName.get(file.name.toLowerCase());
      if (missingMatch) {
        newItems.push({ file, contentHash, restoreBook: missingMatch });
        missingByFileName.delete(file.name.toLowerCase());
        continue;
      }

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
          folderId: targetFolderId,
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
        targetFolderId,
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
        targetFolderId,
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

    await executeImportQueue(tasks, session.targetFolderId, session.targetCategoryId);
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

  const handleMoveBooksToFolder = async (bookIds: string[], targetFolderId: string | null) => {
    const idSet = new Set(bookIds);
    const updatedBooks = books.map((b) => {
      if (!idSet.has(b.id)) return b;
      const nextBook: MangaBook = {
        ...b,
        folderId: targetFolderId,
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

  // Folder navigation with mandatory biometric/PIN unlock gate & auto re-lock on returning home
  const handleSelectFolder = useCallback(
    (targetFolderId: string | null) => {
      if (targetFolderId === null) {
        // Returning to Root Home -> immediately re-lock all folders!
        setUnlockedFolderIds(new Set());
        setCurrentFolderId(null);
        return;
      }

      const target = folders.find((f) => f.id === targetFolderId);
      if (!target) {
        setCurrentFolderId(null);
        return;
      }

      // Check if target folder (or any ancestor) is locked and not yet unlocked in this session
      let cursor: MangaFolder | undefined = target;
      let guard = 0;
      let lockedGate: MangaFolder | null = null;
      while (cursor && guard < 20) {
        if (cursor.isLocked && !unlockedFolderIds.has(cursor.id)) {
          lockedGate = cursor;
        }
        cursor = cursor.parentId ? folders.find((f) => f.id === cursor!.parentId) : undefined;
        guard++;
      }

      if (lockedGate) {
        setPendingUnlockFolder(target);
        return;
      }

      setCurrentFolderId(targetFolderId);
    },
    [folders, unlockedFolderIds]
  );

  /* ==================== FOLDER HANDLERS ==================== */

  const handleCreateFolder = async (data: {
    name: string;
    parentId: string | null;
    accentColor: FolderAccentColor;
    icon: FolderIconId;
    viewMode?: FolderViewMode;
    isLocked?: boolean;
  }): Promise<MangaFolder> => {
    const parentFolder = data.parentId ? folders.find((f) => f.id === data.parentId) : undefined;
    const resolvedViewMode: FolderViewMode =
      data.viewMode ??
      parentFolder?.viewMode ??
      (data.name.trim().toLowerCase().includes('ai') ? 'masonry' : 'bookshelf');

    const newFolder: MangaFolder = {
      id: generateId(),
      name: data.name,
      parentId: data.parentId,
      coverBookId: null,
      customCover: null,
      accentColor: data.accentColor,
      icon: data.icon,
      viewMode: resolvedViewMode,
      isLocked: data.isLocked ?? (data.parentId === null),
      sortOrder: folders.length,
      createdAt: Date.now(),
    };
    await putFolder(newFolder);
    setFolders((prev) => [...prev, newFolder]);
    return newFolder;
  };

  const handleUpdateFolder = async (
    folder: MangaFolder,
    data: {
      name: string;
      accentColor: FolderAccentColor;
      icon: FolderIconId;
      viewMode: FolderViewMode;
      isLocked: boolean;
      coverBookId: string | null;
      customCover: string | null;
    }
  ) => {
    const updated: MangaFolder = { ...folder, ...data };
    await putFolder(updated);
    setFolders((prev) => prev.map((f) => (f.id === folder.id ? updated : f)));
  };

  const handleToggleFolderViewMode = async (folder: MangaFolder) => {
    const nextMode: FolderViewMode = folder.viewMode === 'masonry' ? 'bookshelf' : 'masonry';
    const updated: MangaFolder = { ...folder, viewMode: nextMode };
    await putFolder(updated);
    setFolders((prev) => prev.map((f) => (f.id === folder.id ? updated : f)));
  };

  const handleDeleteFolderKeepBooks = async (folderId: string) => {
    const target = folders.find((f) => f.id === folderId);
    await deleteFolderKeepBooks(folderId);
    if (currentFolderId === folderId) {
      setCurrentFolderId(target?.parentId ?? null);
    }
    await refreshLibrary();
  };

  const handleDeleteFolderAll = async (folderId: string) => {
    const target = folders.find((f) => f.id === folderId);
    const subtreeIds = getDescendantFolderIds(folders, folderId);
    const booksToDelete = books.filter((b) => b.folderId && subtreeIds.has(b.folderId));
    for (const b of booksToDelete) {
      await deleteBookBinary(b.id, b.nativeFilePath);
      await deleteBook(b.id);
    }
    await deleteFoldersSubtreeRecords(subtreeIds);
    if (currentFolderId && subtreeIds.has(currentFolderId)) {
      setCurrentFolderId(target?.parentId ?? null);
    }
    await refreshLibrary();
  };

  /* ==================== CATEGORY / TAG HANDLERS ==================== */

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

  const bookCountByFolder = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of folders) {
      const ids = getDescendantFolderIds(folders, f.id);
      map.set(f.id, books.filter((b) => b.folderId && ids.has(b.folderId)).length);
    }
    return map;
  }, [folders, books]);

  const isDark = settings.theme === 'dark-gallery';

  if (!ready) {
    return (
      <div className="flex h-full items-center justify-center bg-[#0d0d10] text-[#c9a96e]">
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
            ? 'border-white/8 bg-[#0d0d10]/85 text-zinc-100'
            : 'border-amber-900/12 bg-[#f6f1e9]/90 text-stone-900'
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 sm:px-5 py-3">
          {/* App Brand & Version */}
          <button
            type="button"
            onClick={() => handleSelectFolder(null)}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#e2c792] to-[#a98445] text-zinc-950 shadow-md shadow-amber-900/25">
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
                      ? 'bg-[#c9a96e]/15 text-[#e2c792] ring-1 ring-[#c9a96e]/30'
                      : 'bg-[#b58d4c]/15 text-[#7a5822] ring-1 ring-[#b58d4c]/30'
                  }`}
                >
                  {APP_VERSION}
                </span>
              </div>
              <p className="hidden sm:block text-[11px] opacity-60">
                私人典藏書閣 ・ {folders.length} 個資料夾 ・ {books.length} 本藏書
              </p>
            </div>
          </button>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setImportModalFolderId(currentFolderId)}
              disabled={importProgress.active}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#c9a96e] px-3 sm:px-4 py-2 text-xs sm:text-sm font-bold text-zinc-950 shadow-md transition hover:bg-[#d8bc84] active:scale-95 disabled:opacity-50"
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
              title={isDark ? '切換至溫潤胡桃木書架' : '切換至曜石美術館書架'}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                isDark
                  ? 'border-white/10 bg-zinc-900 text-[#e2c792] hover:bg-zinc-800'
                  : 'border-stone-300 bg-white text-[#8a652a] hover:bg-stone-100'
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

      {/* Main Collector's Gallery Bookshelf */}
      <BookshelfView
        books={books}
        folders={folders}
        categories={categories}
        currentFolderId={currentFolderId}
        unlockedFolderIds={unlockedFolderIds}
        isDark={isDark}
        gridColumns={settings.gridColumns}
        sortField={settings.sortField}
        sortDirection={settings.sortDirection}
        importProgress={importProgress}
        onSelectFolder={handleSelectFolder}
        onOpenCreateFolder={(parentId) => setFolderEditorState({ mode: 'create', parentId })}
        onOpenEditFolder={(folder) => setFolderEditorState({ mode: 'edit', folder })}
        onToggleFolderViewMode={handleToggleFolderViewMode}
        onChangeGridColumns={(cols) =>
          void handleUpdateSettings({ ...settings, gridColumns: cols })
        }
        onChangeSort={(field: SortField, direction: SortDirection) =>
          void handleUpdateSettings({ ...settings, sortField: field, sortDirection: direction })
        }
        onTriggerImport={(folderId) => setImportModalFolderId(folderId)}
        onOpenBook={handleOpenBook}
        onOpenGalleryLightbox={(book, visibleBooks) => {
          if (book.missingFile) {
            handleOpenBook(book);
            return;
          }
          setLightboxSession({ books: visibleBooks, initialBookId: book.id });
        }}
        onOpenBookMenu={(book) => setMenuBook(book)}
        onOpenQuickCategorize={(book) => setQuickCategorizeBook(book)}
        onOpenCategoryManager={() => setShowCategoriesModal(true)}
        onBatchMoveToCategory={handleBatchMoveToCategory}
        onOpenBatchMoveToFolder={(ids) =>
          setMoveSheetState({
            bookIds: ids,
            title: `將已勾選的 ${ids.length} 本書籍移至：`,
            currentFolderId,
          })
        }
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

      {/* Import-and-Locate Modal */}
      {importModalFolderId !== undefined && (
        <ImportModal
          folders={folders}
          defaultFolderId={importModalFolderId}
          categories={categories}
          isDark={isDark}
          onClose={() => setImportModalFolderId(undefined)}
          onPickFiles={handlePickFiles}
          onQuickCreateCategory={handleAddCategory}
        />
      )}

      {/* Folder Create / Edit / Safe Delete Modal */}
      {folderEditorState && (
        <FolderEditorModal
          mode={folderEditorState.mode}
          parentFolderName={
            folderEditorState.mode === 'create'
              ? folderEditorState.parentId
                ? folders.find((f) => f.id === folderEditorState.parentId)?.name ?? '藏書閣'
                : '藏書閣根目錄'
              : folderEditorState.folder.parentId
                ? folders.find((f) => f.id === folderEditorState.folder.parentId)?.name ?? '藏書閣'
                : '藏書閣根目錄'
          }
          folder={folderEditorState.mode === 'edit' ? folderEditorState.folder : undefined}
          defaultViewMode={
            folderEditorState.mode === 'create'
              ? folderEditorState.parentId
                ? folders.find((f) => f.id === folderEditorState.parentId)?.viewMode ?? 'bookshelf'
                : 'bookshelf'
              : folderEditorState.folder.viewMode
          }
          defaultLocked={
            folderEditorState.mode === 'create'
              ? folderEditorState.parentId === null
              : folderEditorState.folder.isLocked
          }
          booksInFolder={
            folderEditorState.mode === 'edit'
              ? books.filter((b) =>
                  b.folderId
                    ? getDescendantFolderIds(folders, folderEditorState.folder.id).has(b.folderId)
                    : false
                )
              : []
          }
          isDark={isDark}
          onClose={() => setFolderEditorState(null)}
          onSave={async (data) => {
            if (folderEditorState.mode === 'create') {
              await handleCreateFolder({
                name: data.name,
                parentId: folderEditorState.parentId,
                accentColor: data.accentColor,
                icon: data.icon,
                viewMode: data.viewMode,
                isLocked: data.isLocked,
              });
            } else {
              await handleUpdateFolder(folderEditorState.folder, data);
            }
          }}
          onDeleteKeepBooks={handleDeleteFolderKeepBooks}
          onDeleteAll={handleDeleteFolderAll}
        />
      )}

      {/* Tree Move-to-Folder Bottom Sheet */}
      {moveSheetState && (
        <MoveToFolderSheet
          title={moveSheetState.title}
          currentFolderId={moveSheetState.currentFolderId}
          folders={folders}
          bookCountByFolder={bookCountByFolder}
          isDark={isDark}
          onClose={() => setMoveSheetState(null)}
          onMoveTo={async (targetFolderId) => {
            await handleMoveBooksToFolder(moveSheetState.bookIds, targetFolderId);
          }}
          onCreateSubfolderAndMove={async (name, parentId) => {
            const created = await handleCreateFolder({
              name,
              parentId,
              accentColor: 'champagne',
              icon: 'folder',
            });
            await handleMoveBooksToFolder(moveSheetState.bookIds, created.id);
          }}
        />
      )}

      {/* One-Tap Quick Categorize (Tag) Bottom Sheet */}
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
          currentFolder={
            menuBook.folderId ? folders.find((f) => f.id === menuBook.folderId) ?? null : null
          }
          isDark={isDark}
          onClose={() => setMenuBook(null)}
          onSave={handleSaveBook}
          onOpenCoverPicker={() => setCoverPickerBook(menuBook)}
          onOpenMoveToFolder={() =>
            setMoveSheetState({
              bookIds: [menuBook.id],
              title: menuBook.title,
              currentFolderId: menuBook.folderId ?? null,
            })
          }
          onDelete={handleDeleteBook}
        />
      )}

      {/* Cover Picker Modal */}
      {coverPickerBook && (
        <CoverPickerModal
          book={coverPickerBook}
          isDark={isDark}
          onClose={() => setCoverPickerBook(null)}
          onSelectCover={async (pageNumber, coverThumb, coverWidth, coverHeight) => {
            await handleSaveBook({
              ...coverPickerBook,
              coverPage: pageNumber,
              coverThumb,
              coverWidth,
              coverHeight,
            });
          }}
        />
      )}

      {/* Category / Tag Manager Modal */}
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

      {/* Fullscreen Photos-Grade Gallery Lightbox (Masonry Mode) */}
      {lightboxSession && (
        <GalleryLightbox
          books={lightboxSession.books.map((lb) => books.find((b) => b.id === lb.id) ?? lb)}
          initialBookId={lightboxSession.initialBookId}
          onClose={() => setLightboxSession(null)}
          onOpenInFullReader={(book) => setReadingBook(book)}
          onOpenQuickTag={(book) => setQuickCategorizeBook(book)}
          onProgressChange={handleProgressChange}
        />
      )}

      {/* Per-Folder Independent Unlock Gate */}
      {pendingUnlockFolder && (
        <FolderUnlockModal
          folder={pendingUnlockFolder}
          appLock={settings.appLock}
          onSaveNewPin={async (pinHash, pinSalt) => {
            await handleUpdateSettings({
              ...settings,
              appLock: {
                ...settings.appLock,
                pinHash,
                pinSalt,
              },
            });
          }}
          onUnlocked={(unlockedFolder) => {
            // Unlock the target folder and all its ancestors for this session
            setUnlockedFolderIds((prev) => {
              const next = new Set(prev);
              let cursor: MangaFolder | undefined = unlockedFolder;
              let guard = 0;
              while (cursor && guard < 20) {
                next.add(cursor.id);
                cursor = cursor.parentId
                  ? folders.find((f) => f.id === cursor!.parentId)
                  : undefined;
                guard++;
              }
              return next;
            });
            setPendingUnlockFolder(null);
            setCurrentFolderId(unlockedFolder.id);
          }}
          onCancel={() => setPendingUnlockFolder(null)}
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
