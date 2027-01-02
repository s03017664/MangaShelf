import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  BookOpen,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FolderInput,
  FolderPlus,
  Globe,
  Grid2x2,
  Home,
  Inbox,
  Layers,
  LayoutDashboard,
  Library,
  Loader2,
  Search,
  Square,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  getReadingStatus,
  type ImportProgress,
  type MangaBook,
  type MangaCategory,
  type MangaFolder,
  type ReadingStatus,
  type SortDirection,
  type SortField,
} from '../types';
import { getCategoryColorTheme } from '../constants/categories';
import { getDescendantFolderIds } from '../services/db';
import { BookCard } from './BookCard';
import { CategoryIcon } from './CategoryIcon';
import { FolderCard } from './FolderCard';
import { MasonryBookCard } from './MasonryBookCard';

interface BookshelfViewProps {
  books: MangaBook[];
  folders: MangaFolder[];
  categories: MangaCategory[];
  currentFolderId: string | null;
  unlockedFolderIds: Set<string>;
  isDark: boolean;
  gridColumns: number;
  sortField: SortField;
  sortDirection: SortDirection;
  importProgress: ImportProgress;
  onSelectFolder: (folderId: string | null) => void;
  onOpenCreateFolder: (parentId: string | null) => void;
  onOpenEditFolder: (folder: MangaFolder) => void;
  onToggleFolderViewMode: (folder: MangaFolder) => Promise<void>;
  onChangeGridColumns: (cols: number) => void;
  onChangeSort: (field: SortField, direction: SortDirection) => void;
  onTriggerImport: (folderId: string | null) => void;
  onOpenBook: (book: MangaBook) => void;
  onOpenGalleryLightbox: (book: MangaBook, visibleBooks: MangaBook[]) => void;
  onOpenBookMenu: (book: MangaBook) => void;
  onOpenQuickCategorize: (book: MangaBook) => void;
  onOpenCategoryManager: () => void;
  onBatchMoveToCategory: (bookIds: string[], categoryId: string | null) => Promise<void>;
  onOpenBatchMoveToFolder: (bookIds: string[]) => void;
  onBatchDelete: (bookIds: string[]) => Promise<void>;
}

function useResponsiveAutoColumns(): number {
  const [cols, setCols] = useState(3);
  useEffect(() => {
    const compute = () => {
      const w = window.innerWidth;
      if (w < 430) setCols(2);
      else if (w < 680) setCols(3);
      else if (w < 960) setCols(4);
      else if (w < 1280) setCols(5);
      else setCols(6);
    };
    compute();
    window.addEventListener('resize', compute);
    return () => window.removeEventListener('resize', compute);
  }, []);
  return cols;
}

export const BookshelfView: React.FC<BookshelfViewProps> = ({
  books,
  folders,
  categories,
  currentFolderId,
  unlockedFolderIds,
  isDark,
  gridColumns,
  sortField,
  sortDirection,
  importProgress,
  onSelectFolder,
  onOpenCreateFolder,
  onOpenEditFolder,
  onToggleFolderViewMode,
  onChangeGridColumns,
  onChangeSort,
  onTriggerImport,
  onOpenBook,
  onOpenGalleryLightbox,
  onOpenBookMenu,
  onOpenQuickCategorize,
  onOpenCategoryManager,
  onBatchMoveToCategory,
  onOpenBatchMoveToFolder,
  onBatchDelete,
}) => {
  // 'folders' = hierarchical Collector's Gallery | 'global' = cross-folder all books
  const [viewScope, setViewScope] = useState<'folders' | 'global'>('folders');
  const [includeSubfolders, setIncludeSubfolders] = useState(false);
  const [subfoldersExpanded, setSubfoldersExpanded] = useState(true);

  // Context-aware tag filter: 'all' | 'untagged' | category.id
  const [activeTagTab, setActiveTagTab] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReadingStatus>('all');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBatchTagStrip, setShowBatchTagStrip] = useState(false);

  const autoCols = useResponsiveAutoColumns();
  const effectiveCols = gridColumns === 0 ? autoCols : gridColumns;

  // Reset tag filter when switching folders so each folder feels clean and context-aware
  useEffect(() => {
    setActiveTagTab('all');
    setSelectedIds(new Set());
    setSelectionMode(false);
    setShowBatchTagStrip(false);
  }, [currentFolderId, viewScope]);

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  // Breadcrumb path from Root -> ... -> currentFolder
  const breadcrumbs = useMemo(() => {
    const chain: MangaFolder[] = [];
    let cursor = currentFolderId ? folderMap.get(currentFolderId) : undefined;
    let guard = 0;
    while (cursor && guard < 20) {
      chain.unshift(cursor);
      cursor = cursor.parentId ? folderMap.get(cursor.parentId) : undefined;
      guard++;
    }
    return chain;
  }, [currentFolderId, folderMap]);

  // Direct child folders of currentFolderId
  const childFolders = useMemo(
    () => folders.filter((f) => (f.parentId ?? null) === currentFolderId),
    [folders, currentFolderId]
  );

  // Precompute subtree book previews, counts & subfolder counts for every folder card
  const folderStats = useMemo(() => {
    const stats = new Map<
      string,
      { previewBooks: MangaBook[]; totalBookCount: number; subfolderCount: number }
    >();
    const sortedByRecent = [...books].sort(
      (a, b) => (b.lastReadAt ?? b.addedAt) - (a.lastReadAt ?? a.addedAt)
    );

    for (const f of folders) {
      const subtreeIds = getDescendantFolderIds(folders, f.id);
      const matchingBooks = sortedByRecent.filter((b) => b.folderId && subtreeIds.has(b.folderId));
      const directSubfolders = folders.filter((sf) => sf.parentId === f.id).length;
      stats.set(f.id, {
        previewBooks: matchingBooks,
        totalBookCount: matchingBooks.length,
        subfolderCount: directSubfolders,
      });
    }
    return stats;
  }, [folders, books]);

  // Folder-isolated Continue Reading strip (ONLY shown inside an unlocked folder, strictly subtree-scoped!)
  const folderContinueReadingBooks = useMemo(() => {
    if (viewScope !== 'folders' || !currentFolderId) return [];
    const subtreeIds = getDescendantFolderIds(folders, currentFolderId);
    return books
      .filter((b) => b.folderId && subtreeIds.has(b.folderId) && b.lastReadAt !== null && !b.missingFile)
      .sort((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0))
      .slice(0, 5);
  }, [viewScope, currentFolderId, folders, books]);

  // Helper: checks if a book sits inside any currently locked folder (prevents leakage in global scope)
  const lockedSubtreeFolderIds = useMemo(() => {
    const locked = new Set<string>();
    for (const f of folders) {
      if (f.isLocked && !unlockedFolderIds.has(f.id)) {
        const sub = getDescendantFolderIds(folders, f.id);
        sub.forEach((id) => locked.add(id));
      }
    }
    return locked;
  }, [folders, unlockedFolderIds]);

  // Scope-filtered books (before tag / search / status)
  const scopedBooks = useMemo(() => {
    if (viewScope === 'global') {
      return books.filter((b) => !b.folderId || !lockedSubtreeFolderIds.has(b.folderId));
    }
    if (currentFolderId === null) {
      // Root level: ONLY truly unfiled books (folderId === null)
      return books.filter((b) => !b.folderId);
    }
    if (includeSubfolders) {
      const ids = getDescendantFolderIds(folders, currentFolderId);
      return books.filter((b) => b.folderId && ids.has(b.folderId));
    }
    return books.filter((b) => b.folderId === currentFolderId);
  }, [viewScope, currentFolderId, includeSubfolders, folders, books, lockedSubtreeFolderIds]);

  const untaggedCountInScope = useMemo(
    () => scopedBooks.filter((b) => b.categoryIds.length === 0).length,
    [scopedBooks]
  );

  // Final filtered & sorted books
  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = scopedBooks.filter((book) => {
      if (activeTagTab === 'untagged') {
        if (book.categoryIds.length > 0) return false;
      } else if (activeTagTab !== 'all') {
        if (!book.categoryIds.includes(activeTagTab)) return false;
      }
      if (statusFilter !== 'all' && getReadingStatus(book) !== statusFilter) {
        return false;
      }
      if (q && !book.title.toLowerCase().includes(q) && !book.fileName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortField) {
        case 'title':
          return a.title.localeCompare(b.title, 'zh-Hant') * dir;
        case 'fileSize':
          return (a.fileSize - b.fileSize) * dir;
        case 'lastReadAt':
          return ((a.lastReadAt ?? 0) - (b.lastReadAt ?? 0)) * dir;
        case 'addedAt':
        default:
          return (a.addedAt - b.addedAt) * dir;
      }
    });
  }, [scopedBooks, activeTagTab, statusFilter, searchQuery, sortField, sortDirection]);

  const bookRows = useMemo(() => {
    const rows: MangaBook[][] = [];
    for (let i = 0; i < filteredBooks.length; i += effectiveCols) {
      rows.push(filteredBooks.slice(i, i + effectiveCols));
    }
    return rows;
  }, [filteredBooks, effectiveCols]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setShowBatchTagStrip(false);
  };

  const selectAllVisible = () => {
    if (selectedIds.size === filteredBooks.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredBooks.map((b) => b.id)));
    }
  };

  const handleBatchAssignTag = async (catId: string | null) => {
    if (selectedIds.size === 0) return;
    await onBatchMoveToCategory(Array.from(selectedIds), catId);
    setSelectedIds(new Set());
    setShowBatchTagStrip(false);
  };

  const handleBatchDeleteConfirm = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`確定要刪除已選取的 ${selectedIds.size} 本漫畫嗎？`)) return;
    await onBatchDelete(Array.from(selectedIds));
    exitSelectionMode();
  };

  const isRootHome = viewScope === 'folders' && currentFolderId === null;
  const isInsideFolder = viewScope === 'folders' && currentFolderId !== null;
  const activeFolder = currentFolderId ? folderMap.get(currentFolderId) ?? null : null;
  const activeViewMode = isInsideFolder && activeFolder ? activeFolder.viewMode : 'bookshelf';
  // At Root Home, ONLY show unfiled books section if there are actually unfiled (folderId === null) books!
  const showBooksSection = viewScope === 'global' || isInsideFolder || scopedBooks.length > 0;

  return (
    <div className="mx-auto w-full max-w-7xl px-3 sm:px-5 pb-32 pt-3">
      {/* Batch Import Progress Banner */}
      {importProgress.active && (
        <div
          className={`mb-4 rounded-2xl border p-3.5 shadow-lg ${
            isDark
              ? 'border-[#c9a96e]/35 bg-[#c9a96e]/12 text-[#e2c792]'
              : 'border-amber-600/30 bg-amber-100/80 text-amber-950'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#c9a96e]" />
              正在批次匯入並壓縮封面（{importProgress.completed} / {importProgress.total}）
            </span>
            <span>
              {Math.round((importProgress.completed / Math.max(1, importProgress.total)) * 100)}%
            </span>
          </div>
          <p className="mt-1 truncate text-[11px] opacity-75">{importProgress.currentFileName}</p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/20">
            <div
              className="h-full rounded-full bg-[#c9a96e] transition-all duration-300"
              style={{
                width: `${(importProgress.completed / Math.max(1, importProgress.total)) * 100}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Top View Scope Bar — Minimalist at Root Home (zero spoiler) */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div
          className={`inline-flex rounded-full p-1 ring-1 ${
            isDark
              ? 'bg-zinc-900/90 ring-white/10'
              : 'bg-white/85 ring-stone-300'
          }`}
        >
          <button
            type="button"
            onClick={() => setViewScope('folders')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              viewScope === 'folders'
                ? 'bg-[#c9a96e] text-zinc-950 shadow-sm'
                : 'opacity-70 hover:opacity-100'
            }`}
          >
            <Library className="h-3.5 w-3.5" />
            典藏資料夾
          </button>
          {lockedSubtreeFolderIds.size === 0 && (
            <button
              type="button"
              onClick={() => setViewScope('global')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                viewScope === 'global'
                  ? 'bg-[#c9a96e] text-zinc-950 shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              全域全部書籍 ({books.length})
            </button>
          )}
        </div>

        {isRootHome && (
          <button
            type="button"
            onClick={() => onOpenCreateFolder(null)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              isDark
                ? 'bg-zinc-900 text-[#e2c792] ring-1 ring-[#c9a96e]/35 hover:bg-[#c9a96e]/15'
                : 'bg-[#f2e8d9] text-[#7a5822] ring-1 ring-[#b58d4c]/35 hover:bg-[#e9dcc6]'
            }`}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            新建資料夾
          </button>
        )}
      </div>

      {/* Immersive Breadcrumb Bar when inside a Folder */}
      {isInsideFolder && (
        <div className="gallery-surface mb-5 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5">
          <nav className="no-scrollbar flex items-center gap-1 overflow-x-auto text-xs font-semibold">
            <button
              type="button"
              onClick={() => onSelectFolder(null)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 opacity-75 transition hover:bg-white/10 hover:opacity-100"
            >
              <Home className="h-3.5 w-3.5 text-[#c9a96e]" />
              藏書閣
            </button>
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <React.Fragment key={crumb.id}>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-40" />
                  <button
                    type="button"
                    onClick={() => onSelectFolder(crumb.id)}
                    className={`shrink-0 rounded-lg px-2 py-1 transition ${
                      isLast
                        ? 'bg-[#c9a96e]/18 font-bold text-[#c9a96e]'
                        : 'opacity-75 hover:bg-white/10 hover:opacity-100'
                    }`}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5">
            {activeFolder && (
              <button
                type="button"
                onClick={() => void onToggleFolderViewMode(activeFolder)}
                title={
                  activeFolder.viewMode === 'masonry'
                    ? '目前：無邊框相簿瀑布流（點擊切換為質感書架）'
                    : '目前：質感書架（點擊切換為無邊框相簿瀑布流）'
                }
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                  activeFolder.viewMode === 'masonry'
                    ? 'bg-[#c9a96e]/22 text-[#c9a96e] ring-1 ring-[#c9a96e]/40'
                    : isDark
                      ? 'bg-zinc-900 text-zinc-200 ring-1 ring-white/12 hover:bg-zinc-800'
                      : 'bg-white text-stone-800 ring-1 ring-stone-300 hover:bg-stone-100'
                }`}
              >
                {activeFolder.viewMode === 'masonry' ? (
                  <>
                    <LayoutDashboard className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">瀑布流</span>
                  </>
                ) : (
                  <>
                    <BookOpen className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">書架</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenCreateFolder(currentFolderId)}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                isDark
                  ? 'bg-zinc-900 text-[#e2c792] ring-1 ring-[#c9a96e]/30 hover:bg-[#c9a96e]/15'
                  : 'bg-[#f2e8d9] text-[#7a5822] ring-1 ring-[#b58d4c]/30 hover:bg-[#e8dac3]'
              }`}
            >
              <FolderPlus className="h-3.5 w-3.5" />
              新建子資料夾
            </button>
            <button
              type="button"
              onClick={() => onTriggerImport(currentFolderId)}
              className="inline-flex items-center gap-1 rounded-xl bg-[#c9a96e] px-2.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-[#d8bc84]"
            >
              <Upload className="h-3.5 w-3.5" />
              匯入至此
            </button>
          </div>
        </div>
      )}

      {/* Per-Folder Isolated Continue Reading Strip (inside unlocked folder, strictly scoped!) */}
      {isInsideFolder && folderContinueReadingBooks.length > 0 && !selectionMode && (
        <section className="mb-5">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xs sm:text-sm font-bold tracking-wider uppercase opacity-80">
              <span className="h-3.5 w-1 rounded-full bg-[#c9a96e]" />
              繼續閱讀
            </h2>
            <span className="text-[11px] opacity-55">
              本資料夾最近 {folderContinueReadingBooks.length} 項
            </span>
          </div>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1.5">
            {folderContinueReadingBooks.map((book) => {
              const pct =
                book.pageCount > 0 ? Math.round((book.currentPage / book.pageCount) * 100) : 0;
              return (
                <button
                  key={book.id}
                  type="button"
                  onClick={() =>
                    activeViewMode === 'masonry'
                      ? onOpenGalleryLightbox(book, folderContinueReadingBooks)
                      : onOpenBook(book)
                  }
                  className="gallery-surface flex w-60 shrink-0 items-center gap-3 rounded-2xl border p-2.5 text-left transition hover:border-[#c9a96e]/50 active:scale-[0.98]"
                >
                  <div className="h-18 w-12 shrink-0 overflow-hidden rounded-md bg-zinc-800 shadow-md">
                    {book.coverThumb ? (
                      <img
                        src={book.coverThumb}
                        alt={book.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-zinc-400">
                        <BookOpen className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-bold leading-snug">{book.title}</p>
                    <p className="mt-1 text-[11px] opacity-65">
                      第 {book.currentPage} / {book.pageCount} 頁
                    </p>
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-black/20">
                      <div
                        className="h-full rounded-full bg-[#c9a96e]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Root Home: Collector's Slipcase Folders Grid (Zero Spoiler when locked) */}
      {isRootHome && childFolders.length > 0 && (
        <section className="mb-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xs sm:text-sm font-bold tracking-wider uppercase opacity-80">
              <span className="h-3.5 w-1 rounded-full bg-[#c9a96e]" />
              典藏資料夾
            </h2>
            <span className="text-[11px] opacity-55">點擊驗證解鎖 ・ 長按自訂設定</span>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {childFolders.map((folder) => {
              const st = folderStats.get(folder.id) ?? {
                previewBooks: [],
                totalBookCount: 0,
                subfolderCount: 0,
              };
              return (
                <FolderCard
                  key={folder.id}
                  folder={folder}
                  previewBooks={st.previewBooks}
                  totalBookCount={st.totalBookCount}
                  subfolderCount={st.subfolderCount}
                  isDark={isDark}
                  isUnlocked={unlockedFolderIds.has(folder.id)}
                  variant="large"
                  onOpen={(f) => onSelectFolder(f.id)}
                  onEdit={onOpenEditFolder}
                />
              );
            })}
          </div>
        </section>
      )}

      {/* Inside Folder: Collapsible Subfolders Strip */}
      {isInsideFolder && childFolders.length > 0 && (
        <section className="mb-6">
          <button
            type="button"
            onClick={() => setSubfoldersExpanded((v) => !v)}
            className="mb-2.5 flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase opacity-75 hover:opacity-100"
          >
            <span className="h-3.5 w-1 rounded-full bg-[#c9a96e]" />
            子資料夾 ({childFolders.length})
            {subfoldersExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {subfoldersExpanded && (
            <div className="no-scrollbar flex gap-3.5 overflow-x-auto pb-2">
              {childFolders.map((sub) => {
                const st = folderStats.get(sub.id) ?? {
                  previewBooks: [],
                  totalBookCount: 0,
                  subfolderCount: 0,
                };
                return (
                  <FolderCard
                    key={sub.id}
                    folder={sub}
                    previewBooks={st.previewBooks}
                    totalBookCount={st.totalBookCount}
                    subfolderCount={st.subfolderCount}
                    isDark={isDark}
                    isUnlocked={unlockedFolderIds.has(sub.id)}
                    variant="compact"
                    onOpen={(f) => onSelectFolder(f.id)}
                    onEdit={onOpenEditFolder}
                  />
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Books Section (Unfiled at Root, Folder Books inside Folder, or All Books in Global Scope) */}
      {showBooksSection && (
        <>
          {isRootHome && scopedBooks.length > 0 && (
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xs sm:text-sm font-bold tracking-wider uppercase opacity-80">
                <span className="h-3.5 w-1 rounded-full bg-rose-400" />
                未放入資料夾的書籍 ({scopedBooks.length})
              </h2>
              <span className="text-[11px] opacity-55">可透過多選一次移入「漫畫」或「AI 圖」</span>
            </div>
          )}

          {/* Context-Aware Tag Pills Bar */}
          <div className="mb-3 flex items-center gap-2">
            <div className="no-scrollbar flex flex-1 items-center gap-2 overflow-x-auto py-1">
              <button
                type="button"
                onClick={() => setActiveTagTab('all')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  activeTagTab === 'all'
                    ? 'bg-[#c9a96e] text-zinc-950 shadow-sm'
                    : isDark
                      ? 'bg-zinc-900/90 text-zinc-200 ring-1 ring-white/12 hover:bg-zinc-800'
                      : 'bg-white/90 text-stone-800 ring-1 ring-stone-300 hover:bg-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                全部
                <span className="opacity-75">({scopedBooks.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTagTab('untagged')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  activeTagTab === 'untagged'
                    ? 'bg-rose-500 text-white shadow-sm'
                    : isDark
                      ? 'bg-zinc-900/90 text-zinc-200 ring-1 ring-rose-500/35 hover:bg-rose-500/15'
                      : 'bg-white/90 text-stone-800 ring-1 ring-rose-400/50 hover:bg-rose-50'
                }`}
              >
                <Inbox className="h-3.5 w-3.5" />
                未加標籤
                {untaggedCountInScope > 0 && (
                  <span
                    className={`ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                      activeTagTab === 'untagged'
                        ? 'bg-white text-rose-600'
                        : 'bg-rose-500 text-white'
                    }`}
                  >
                    {untaggedCountInScope}
                  </span>
                )}
              </button>

              {categories.map((cat) => {
                const count = scopedBooks.filter((b) => b.categoryIds.includes(cat.id)).length;
                const active = activeTagTab === cat.id;
                const theme = getCategoryColorTheme(cat.color);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveTagTab(cat.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                      active
                        ? theme.pillActive
                        : isDark
                          ? theme.pillInactiveDark
                          : theme.pillInactiveLight
                    }`}
                  >
                    <CategoryIcon icon={cat.icon} className="h-3.5 w-3.5" />
                    {cat.name}
                    <span className="opacity-80">({count})</span>
                  </button>
                );
              })}
            </div>

            {isInsideFolder && childFolders.length > 0 && (
              <button
                type="button"
                onClick={() => setIncludeSubfolders((v) => !v)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                  includeSubfolders
                    ? 'bg-[#c9a96e]/25 text-[#c9a96e] ring-1 ring-[#c9a96e]/40'
                    : isDark
                      ? 'bg-zinc-900 text-zinc-400 ring-1 ring-white/10'
                      : 'bg-white text-stone-600 ring-1 ring-stone-300'
                }`}
              >
                {includeSubfolders ? '已含子資料夾' : '含子資料夾'}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenCategoryManager}
              className={`shrink-0 inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                isDark
                  ? 'bg-zinc-900 text-[#e2c792] ring-1 ring-[#c9a96e]/30 hover:bg-[#c9a96e]/15'
                  : 'bg-[#f2e8d9] text-[#7a5822] ring-1 ring-[#b58d4c]/30'
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">管理標籤</span>
            </button>
          </div>

          {/* Search, Filter, Sort & Density Toolbar */}
          <div className="gallery-surface mb-5 flex flex-col gap-2.5 rounded-2xl border p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-50" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  viewScope === 'global' ? '跨資料夾搜尋全館書名...' : '搜尋目前範圍書名或檔名...'
                }
                className={`w-full rounded-xl border py-2 pl-9 pr-8 text-xs sm:text-sm outline-none focus:border-[#c9a96e] ${
                  isDark
                    ? 'border-white/10 bg-zinc-950/70 text-zinc-100 placeholder:text-zinc-500'
                    : 'border-stone-300 bg-white/90 text-stone-900 placeholder:text-stone-400'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="閱讀狀態篩選"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | ReadingStatus)}
                className={`rounded-xl border px-2.5 py-2 text-xs font-medium outline-none ${
                  isDark
                    ? 'border-white/10 bg-zinc-950/80 text-zinc-200'
                    : 'border-stone-300 bg-white text-stone-800'
                }`}
              >
                <option value="all">全部狀態</option>
                <option value="unread">未讀</option>
                <option value="reading">閱讀中</option>
                <option value="completed">已完結</option>
              </select>

              <div className="flex items-center">
                <select
                  aria-label="排序方式"
                  value={sortField}
                  onChange={(e) => onChangeSort(e.target.value as SortField, sortDirection)}
                  className={`rounded-l-xl border border-r-0 px-2.5 py-2 text-xs font-medium outline-none ${
                    isDark
                      ? 'border-white/10 bg-zinc-950/80 text-zinc-200'
                      : 'border-stone-300 bg-white text-stone-800'
                  }`}
                >
                  <option value="lastReadAt">最近閱讀</option>
                  <option value="addedAt">匯入時間</option>
                  <option value="title">書名排序</option>
                  <option value="fileSize">檔案大小</option>
                </select>
                <button
                  type="button"
                  onClick={() => onChangeSort(sortField, sortDirection === 'asc' ? 'desc' : 'asc')}
                  className={`rounded-r-xl border px-2 py-2 transition ${
                    isDark
                      ? 'border-white/10 bg-zinc-950/80 text-[#c9a96e] hover:bg-zinc-800'
                      : 'border-stone-300 bg-white text-[#8a652a] hover:bg-stone-100'
                  }`}
                >
                  {sortDirection === 'asc' ? (
                    <ArrowUpNarrowWide className="h-4 w-4" />
                  ) : (
                    <ArrowDownWideNarrow className="h-4 w-4" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-1">
                <Grid2x2 className="h-3.5 w-3.5 opacity-60" />
                <select
                  aria-label="每行顯示本數"
                  value={gridColumns}
                  onChange={(e) => onChangeGridColumns(Number(e.target.value))}
                  className={`rounded-xl border px-2 py-2 text-xs font-medium outline-none ${
                    isDark
                      ? 'border-white/10 bg-zinc-950/80 text-zinc-200'
                      : 'border-stone-300 bg-white text-stone-800'
                  }`}
                >
                  <option value={0}>自動 ({autoCols}本)</option>
                  <option value={2}>2 本/行</option>
                  <option value={3}>3 本/行</option>
                  <option value={4}>4 本/行</option>
                  <option value={5}>5 本/行</option>
                  <option value={6}>6 本/行</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  selectionMode
                    ? 'bg-[#c9a96e] text-zinc-950'
                    : isDark
                      ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                      : 'bg-stone-200 text-stone-800 hover:bg-stone-300'
                }`}
              >
                <CheckSquare className="h-3.5 w-3.5" />
                {selectionMode ? '結束多選' : '多選整理'}
              </button>
            </div>
          </div>

          {/* Empty State or Bookshelf Planks */}
          {filteredBooks.length === 0 ? (
            <div className="gallery-surface flex flex-col items-center justify-center rounded-3xl border px-6 py-14 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#c9a96e]/15 text-[#c9a96e]">
                <BookOpen className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-sm sm:text-base font-bold">
                {books.length === 0
                  ? '藏書閣尚未收藏任何書籍'
                  : isInsideFolder && scopedBooks.length === 0
                    ? '此資料夾目前尚無書籍'
                    : '找不到符合篩選條件的書籍'}
              </h3>
              <p className="mt-1.5 max-w-sm text-xs opacity-65">
                {isInsideFolder && scopedBooks.length === 0
                  ? '可直接匯入 PDF 至此資料夾，或從其他位置使用「移至資料夾」搬移進來。'
                  : '支援一次批次選取 50+ 個本機 PDF 並自動偵測重複檔案。'}
              </p>
              {(books.length === 0 || (isInsideFolder && scopedBooks.length === 0)) && (
                <button
                  type="button"
                  onClick={() => onTriggerImport(isInsideFolder ? currentFolderId : null)}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#c9a96e] px-5 py-2.5 text-sm font-bold text-zinc-950 shadow-lg hover:bg-[#d8bc84]"
                >
                  <Upload className="h-4 w-4" />
                  {isInsideFolder ? '匯入 PDF 至此資料夾' : '立即批次匯入 PDF'}
                </button>
              )}
            </div>
          ) : activeViewMode === 'masonry' ? (
            /* Pure Borderless Art-Gallery Masonry Layout */
            <div
              className="w-full"
              style={{
                columnCount: effectiveCols,
                columnGap: '8px',
              }}
            >
              {filteredBooks.map((book) => (
                <MasonryBookCard
                  key={book.id}
                  book={book}
                  selectionMode={selectionMode}
                  isSelected={selectedIds.has(book.id)}
                  onOpen={(b) => onOpenGalleryLightbox(b, filteredBooks)}
                  onToggleSelect={toggleSelect}
                  onOpenMenu={onOpenBookMenu}
                />
              ))}
            </div>
          ) : (
            /* Hardcover Bookshelf Planks Layout */
            <div className="space-y-7">
              {bookRows.map((row, rowIndex) => (
                <div key={rowIndex} className="relative">
                  <div
                    className="grid gap-3.5 sm:gap-5 px-1 sm:px-3"
                    style={{ gridTemplateColumns: `repeat(${effectiveCols}, minmax(0, 1fr))` }}
                  >
                    {row.map((book) => (
                      <BookCard
                        key={book.id}
                        book={book}
                        bookCategories={book.categoryIds
                          .map((id) => categoryMap.get(id))
                          .filter((c): c is MangaCategory => Boolean(c))}
                        isDark={isDark}
                        selectionMode={selectionMode}
                        isSelected={selectedIds.has(book.id)}
                        onOpen={onOpenBook}
                        onToggleSelect={toggleSelect}
                        onOpenMenu={onOpenBookMenu}
                        onOpenQuickCategorize={onOpenQuickCategorize}
                      />
                    ))}
                  </div>
                  <div className="shelf-plank mt-3 h-3.5 w-full rounded-md" />
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Floating Multi-Select Organize Bar: Side-by-side 「移至資料夾」 & 「設定標籤」 */}
      {selectionMode && (
        <div className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-3xl pb-safe">
          <div
            className={`rounded-2xl border p-3 shadow-2xl backdrop-blur-xl ${
              isDark
                ? 'border-[#c9a96e]/35 bg-[#141418]/95 text-zinc-100'
                : 'border-[#b58d4c]/35 bg-[#faf6ef]/95 text-stone-900'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectAllVisible}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold hover:bg-white/10"
                >
                  {selectedIds.size === filteredBooks.length && filteredBooks.length > 0 ? (
                    <CheckSquare className="h-4 w-4 text-[#c9a96e]" />
                  ) : (
                    <Square className="h-4 w-4 opacity-60" />
                  )}
                  全選
                </button>
                <span className="text-xs font-bold text-[#c9a96e]">
                  已勾選 {selectedIds.size} 本
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={() => onOpenBatchMoveToFolder(Array.from(selectedIds))}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#c9a96e] px-3 py-1.5 text-xs font-bold text-zinc-950 disabled:opacity-40"
                >
                  <FolderInput className="h-3.5 w-3.5" />
                  移至資料夾
                </button>

                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={() => setShowBatchTagStrip((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold disabled:opacity-40 ${
                    showBatchTagStrip
                      ? 'bg-amber-500 text-zinc-950'
                      : isDark
                        ? 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                        : 'bg-stone-200 text-stone-900 hover:bg-stone-300'
                  }`}
                >
                  <Tag className="h-3.5 w-3.5" />
                  設定標籤
                </button>

                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={() => void handleBatchDeleteConfirm()}
                  className="inline-flex items-center gap-1 rounded-xl bg-rose-500/15 px-2.5 py-1.5 text-xs font-semibold text-rose-400 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={exitSelectionMode}
                  className="rounded-xl bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20"
                >
                  完成
                </button>
              </div>
            </div>

            {showBatchTagStrip && (
              <div className="mt-2.5 flex items-center gap-2 border-t border-current/10 pt-2.5">
                <span className="shrink-0 text-[11px] font-semibold opacity-65">套用標籤：</span>
                <div className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
                  {categories.length === 0 ? (
                    <button
                      type="button"
                      onClick={onOpenCategoryManager}
                      className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-3 py-1 text-xs font-bold text-zinc-950"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      尚未建立標籤，點擊新增
                    </button>
                  ) : (
                    <>
                      {categories.map((cat) => {
                        const theme = getCategoryColorTheme(cat.color);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => void handleBatchAssignTag(cat.id)}
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-bold transition active:scale-95 ${theme.pillActive}`}
                          >
                            <CategoryIcon icon={cat.icon} className="h-3.5 w-3.5" />
                            {cat.name}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => void handleBatchAssignTag(null)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-700 px-3 py-1 text-xs font-semibold text-zinc-200"
                      >
                        清除標籤
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
