import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  BookOpen,
  CheckSquare,
  FolderPlus,
  FolderTree,
  Grid2x2,
  Loader2,
  Search,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  getReadingStatus,
  type ImportProgress,
  type MangaBook,
  type MangaCategory,
  type ReadingStatus,
  type SortDirection,
  type SortField,
} from '../types';
import { BookCard } from './BookCard';

interface BookshelfViewProps {
  books: MangaBook[];
  categories: MangaCategory[];
  isDark: boolean;
  gridColumns: number; // 0 = auto
  sortField: SortField;
  sortDirection: SortDirection;
  importProgress: ImportProgress;
  onChangeGridColumns: (cols: number) => void;
  onChangeSort: (field: SortField, direction: SortDirection) => void;
  onTriggerImport: () => void;
  onOpenBook: (book: MangaBook) => void;
  onOpenBookMenu: (book: MangaBook) => void;
  onOpenCategoryManager: () => void;
  onBatchAssignCategory: (bookIds: string[], categoryId: string) => Promise<void>;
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
  categories,
  isDark,
  gridColumns,
  sortField,
  sortDirection,
  importProgress,
  onChangeGridColumns,
  onChangeSort,
  onTriggerImport,
  onOpenBook,
  onOpenBookMenu,
  onOpenCategoryManager,
  onBatchAssignCategory,
  onBatchDelete,
}) => {
  const [activeCategoryId, setActiveCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReadingStatus>('all');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBatchCatPicker, setShowBatchCatPicker] = useState(false);

  const autoCols = useResponsiveAutoColumns();
  const effectiveCols = gridColumns === 0 ? autoCols : gridColumns;

  // Continue Reading strip: top 5 most recently opened books
  const continueReadingBooks = useMemo(() => {
    return books
      .filter((b) => b.lastReadAt !== null && !b.missingFile)
      .sort((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0))
      .slice(0, 5);
  }, [books]);

  // Filtered & sorted library books
  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = books.filter((book) => {
      if (activeCategoryId !== 'all' && !book.categoryIds.includes(activeCategoryId)) {
        return false;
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
  }, [books, activeCategoryId, statusFilter, searchQuery, sortField, sortDirection]);

  // Chunk filtered books into rows for realistic shelf planks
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
    setShowBatchCatPicker(false);
  };

  const selectAllVisible = () => {
    if (selectedIds.size === filteredBooks.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredBooks.map((b) => b.id)));
    }
  };

  const handleBatchAssign = async (catId: string) => {
    if (selectedIds.size === 0) return;
    await onBatchAssignCategory(Array.from(selectedIds), catId);
    exitSelectionMode();
  };

  const handleBatchDeleteConfirm = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`確定要刪除已選取的 ${selectedIds.size} 本漫畫嗎？`)) return;
    await onBatchDelete(Array.from(selectedIds));
    exitSelectionMode();
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-3 sm:px-5 pb-28 pt-3">
      {/* Batch Import Progress Banner */}
      {importProgress.active && (
        <div
          className={`mb-4 rounded-2xl border p-3.5 shadow-lg ${
            isDark
              ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
              : 'border-amber-600/30 bg-amber-100/80 text-amber-950'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
              正在批次匯入並壓縮封面（{importProgress.completed} / {importProgress.total}）
            </span>
            <span>
              {Math.round((importProgress.completed / Math.max(1, importProgress.total)) * 100)}%
            </span>
          </div>
          <p className="mt-1 truncate text-[11px] opacity-75">{importProgress.currentFileName}</p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/20">
            <div
              className="h-full rounded-full bg-amber-500 transition-all duration-300"
              style={{
                width: `${(importProgress.completed / Math.max(1, importProgress.total)) * 100}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Continue Reading Section */}
      {continueReadingBooks.length > 0 && !selectionMode && (
        <section className="mb-6">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold tracking-wide">
              <span className="h-4 w-1 rounded-full bg-amber-500" />
              繼續閱讀
            </h2>
            <span className="text-[11px] opacity-60">最近閱讀 {continueReadingBooks.length} 本</span>
          </div>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-2">
            {continueReadingBooks.map((book) => {
              const pct =
                book.pageCount > 0 ? Math.round((book.currentPage / book.pageCount) * 100) : 0;
              return (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => onOpenBook(book)}
                  className={`gallery-surface flex w-60 shrink-0 items-center gap-3 rounded-2xl border p-2.5 text-left transition hover:border-amber-500/50 active:scale-[0.98]`}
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
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/20">
                      <div
                        className="h-full rounded-full bg-amber-500"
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

      {/* Category Tabs */}
      <div className="mb-3 flex items-center gap-2">
        <div className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
          <button
            type="button"
            onClick={() => setActiveCategoryId('all')}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              activeCategoryId === 'all'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : isDark
                  ? 'bg-zinc-900/90 text-zinc-300 ring-1 ring-white/10 hover:bg-zinc-800'
                  : 'bg-white/80 text-stone-700 ring-1 ring-stone-300 hover:bg-white'
            }`}
          >
            全部書籍 ({books.length})
          </button>
          {categories.map((cat) => {
            const count = books.filter((b) => b.categoryIds.includes(cat.id)).length;
            const active = activeCategoryId === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategoryId(cat.id)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-amber-500 text-zinc-950 shadow-sm'
                    : isDark
                      ? 'bg-zinc-900/90 text-zinc-300 ring-1 ring-white/10 hover:bg-zinc-800'
                      : 'bg-white/80 text-stone-700 ring-1 ring-stone-300 hover:bg-white'
                }`}
              >
                {cat.name} ({count})
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onOpenCategoryManager}
          className={`shrink-0 inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition ${
            isDark
              ? 'bg-zinc-900 text-amber-400 ring-1 ring-amber-500/30 hover:bg-amber-500/15'
              : 'bg-amber-100/90 text-amber-900 ring-1 ring-amber-600/25 hover:bg-amber-200/80'
          }`}
        >
          <FolderPlus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">管理分類</span>
        </button>
      </div>

      {/* Search, Filter, Sort & Density Bar */}
      <div className="gallery-surface mb-5 flex flex-col gap-2.5 rounded-2xl border p-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-50" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜尋書名或檔名..."
            className={`w-full rounded-xl border py-2 pl-9 pr-8 text-xs sm:text-sm outline-none focus:border-amber-500 ${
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

        {/* Status Filter + Sort + Density + Multi-select */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Status */}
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

          {/* Sort field */}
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
              onClick={() =>
                onChangeSort(sortField, sortDirection === 'asc' ? 'desc' : 'asc')
              }
              title={sortDirection === 'asc' ? '目前升冪，點擊切換降冪' : '目前降冪，點擊切換升冪'}
              className={`rounded-r-xl border px-2 py-2 transition ${
                isDark
                  ? 'border-white/10 bg-zinc-950/80 text-amber-400 hover:bg-zinc-800'
                  : 'border-stone-300 bg-white text-amber-700 hover:bg-stone-100'
              }`}
            >
              {sortDirection === 'asc' ? (
                <ArrowUpNarrowWide className="h-4 w-4" />
              ) : (
                <ArrowDownWideNarrow className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* Grid Density */}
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

          {/* Multi-select batch categorize */}
          <button
            type="button"
            onClick={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              selectionMode
                ? 'bg-amber-500 text-zinc-950'
                : isDark
                  ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                  : 'bg-stone-200 text-stone-800 hover:bg-stone-300'
            }`}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            {selectionMode ? '結束多選' : '批次歸類'}
          </button>
        </div>
      </div>

      {/* Empty State */}
      {filteredBooks.length === 0 ? (
        <div className="gallery-surface flex flex-col items-center justify-center rounded-3xl border px-6 py-16 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
            <BookOpen className="h-8 w-8" />
          </div>
          <h3 className="mt-4 text-base font-bold">
            {books.length === 0 ? '書閣尚未收藏任何漫畫' : '找不到符合條件的漫畫'}
          </h3>
          <p className="mt-1.5 max-w-sm text-xs opacity-65">
            {books.length === 0
              ? '支援一次批次選取 50+ 個本機 PDF 漫畫檔案，自動壓縮封面縮圖並完全離線儲存。'
              : '請嘗試清除搜尋關鍵字或切換其他分類分頁。'}
          </p>
          {books.length === 0 && (
            <button
              type="button"
              onClick={onTriggerImport}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 shadow-lg shadow-amber-500/20 hover:bg-amber-400"
            >
              <Upload className="h-4 w-4" />
              立即批次匯入 PDF 漫畫
            </button>
          )}
        </div>
      ) : (
        /* Realistic Bookshelf Rows with Wooden / Gallery Planks */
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
                    isDark={isDark}
                    selectionMode={selectionMode}
                    isSelected={selectedIds.has(book.id)}
                    onOpen={onOpenBook}
                    onToggleSelect={toggleSelect}
                    onOpenMenu={onOpenBookMenu}
                  />
                ))}
              </div>
              {/* Bookshelf Plank */}
              <div className="shelf-plank mt-3 h-3.5 w-full rounded-md" />
            </div>
          ))}
        </div>
      )}

      {/* Floating Multi-Select Batch Action Bar */}
      {selectionMode && (
        <div className="fixed inset-x-3 bottom-4 z-40 mx-auto max-w-2xl pb-safe">
          {showBatchCatPicker && (
            <div
              className={`mb-2 rounded-2xl border p-3 shadow-2xl backdrop-blur-xl ${
                isDark
                  ? 'border-white/15 bg-zinc-900/95 text-zinc-100'
                  : 'border-stone-300 bg-white/95 text-stone-900'
              }`}
            >
              <div className="mb-2 flex items-center justify-between text-xs font-bold">
                <span>將已選的 {selectedIds.size} 本漫畫歸入分類：</span>
                <button
                  type="button"
                  onClick={() => setShowBatchCatPicker(false)}
                  className="opacity-65 hover:opacity-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {categories.length === 0 ? (
                <div className="flex items-center justify-between py-2 text-xs">
                  <span className="opacity-65">尚未建立任何分類</span>
                  <button
                    type="button"
                    onClick={onOpenCategoryManager}
                    className="rounded-lg bg-amber-500 px-3 py-1 font-semibold text-zinc-950"
                  >
                    立即建立分類
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => void handleBatchAssign(cat.id)}
                      className="rounded-full bg-amber-500/20 px-3.5 py-1.5 text-xs font-semibold text-amber-500 ring-1 ring-amber-500/40 hover:bg-amber-500 hover:text-zinc-950"
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div
            className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-xl ${
              isDark
                ? 'border-amber-500/30 bg-zinc-950/95 text-zinc-100'
                : 'border-amber-600/30 bg-[#fbf7f0]/95 text-stone-900'
            }`}
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAllVisible}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium hover:bg-white/10"
              >
                {selectedIds.size === filteredBooks.length && filteredBooks.length > 0 ? (
                  <CheckSquare className="h-4 w-4 text-amber-500" />
                ) : (
                  <Square className="h-4 w-4 opacity-60" />
                )}
                全選
              </button>
              <span className="text-xs font-bold text-amber-500">已選 {selectedIds.size} 本</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => setShowBatchCatPicker((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 disabled:opacity-40"
              >
                <FolderTree className="h-3.5 w-3.5" />
                歸入分類
              </button>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => void handleBatchDeleteConfirm()}
                className="inline-flex items-center gap-1 rounded-xl bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-400 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
