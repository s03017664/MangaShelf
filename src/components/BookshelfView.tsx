import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  BookOpen,
  CheckSquare,
  FolderPlus,
  Grid2x2,
  Inbox,
  Layers,
  Loader2,
  Search,
  Sparkles,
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
import { getCategoryColorTheme } from '../constants/categories';
import { BookCard } from './BookCard';
import { CategoryIcon } from './CategoryIcon';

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
  onOpenQuickCategorize: (book: MangaBook) => void;
  onOpenCategoryManager: () => void;
  onBatchMoveToCategory: (bookIds: string[], categoryId: string | null) => Promise<void>;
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
  onOpenQuickCategorize,
  onOpenCategoryManager,
  onBatchMoveToCategory,
  onBatchDelete,
}) => {
  // 'all' | 'uncategorized' | category.id
  const [activeTab, setActiveTab] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReadingStatus>('all');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const autoCols = useResponsiveAutoColumns();
  const effectiveCols = gridColumns === 0 ? autoCols : gridColumns;

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const uncategorizedCount = useMemo(
    () => books.filter((b) => b.categoryIds.length === 0).length,
    [books]
  );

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
      if (activeTab === 'uncategorized') {
        if (book.categoryIds.length > 0) return false;
      } else if (activeTab !== 'all') {
        if (!book.categoryIds.includes(activeTab)) return false;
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
  }, [books, activeTab, statusFilter, searchQuery, sortField, sortDirection]);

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
  };

  const selectAllVisible = () => {
    if (selectedIds.size === filteredBooks.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredBooks.map((b) => b.id)));
    }
  };

  const handleBatchAssign = async (catId: string | null) => {
    if (selectedIds.size === 0) return;
    await onBatchMoveToCategory(Array.from(selectedIds), catId);
    // Keep selection mode active in Uncategorized if more books remain, or clear selection cleanly
    setSelectedIds(new Set());
    if (activeTab !== 'uncategorized') {
      setSelectionMode(false);
    }
  };

  const handleBatchDeleteConfirm = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`確定要刪除已選取的 ${selectedIds.size} 本漫畫嗎？`)) return;
    await onBatchDelete(Array.from(selectedIds));
    exitSelectionMode();
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-3 sm:px-5 pb-32 pt-3">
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
        <section className="mb-5">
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
                  className="gallery-surface flex w-60 shrink-0 items-center gap-3 rounded-2xl border p-2.5 text-left transition hover:border-amber-500/50 active:scale-[0.98]"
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

      {/* Color-coded Category Pills: Fixed order [全部書籍] -> [未歸類 (red badge)] -> [Custom Categories] */}
      <div className="mb-3 flex items-center gap-2">
        <div className="no-scrollbar flex flex-1 items-center gap-2 overflow-x-auto py-1">
          {/* 1. 全部書籍 */}
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              activeTab === 'all'
                ? 'bg-amber-500 text-zinc-950 shadow-sm shadow-amber-500/30'
                : isDark
                  ? 'bg-zinc-900/90 text-zinc-200 ring-1 ring-white/12 hover:bg-zinc-800'
                  : 'bg-white/90 text-stone-800 ring-1 ring-stone-300 hover:bg-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            全部書籍
            <span className="opacity-75">({books.length})</span>
          </button>

          {/* 2. 未歸類 (with vivid red badge when > 0) */}
          <button
            type="button"
            onClick={() => setActiveTab('uncategorized')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              activeTab === 'uncategorized'
                ? 'bg-rose-500 text-white shadow-sm shadow-rose-500/35'
                : isDark
                  ? 'bg-zinc-900/90 text-zinc-200 ring-1 ring-rose-500/35 hover:bg-rose-500/15'
                  : 'bg-white/90 text-stone-800 ring-1 ring-rose-400/50 hover:bg-rose-50'
            }`}
          >
            <Inbox className="h-3.5 w-3.5" />
            未歸類
            {uncategorizedCount > 0 && (
              <span
                className={`ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                  activeTab === 'uncategorized'
                    ? 'bg-white text-rose-600'
                    : 'bg-rose-500 text-white shadow-xs'
                }`}
              >
                {uncategorizedCount}
              </span>
            )}
          </button>

          {/* 3. Custom Color-coded Categories */}
          {categories.map((cat) => {
            const count = books.filter((b) => b.categoryIds.includes(cat.id)).length;
            const active = activeTab === cat.id;
            const theme = getCategoryColorTheme(cat.color);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveTab(cat.id)}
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

        <button
          type="button"
          onClick={onOpenCategoryManager}
          className={`shrink-0 inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
            isDark
              ? 'bg-zinc-900 text-amber-400 ring-1 ring-amber-500/30 hover:bg-amber-500/15'
              : 'bg-amber-100/90 text-amber-900 ring-1 ring-amber-600/25 hover:bg-amber-200/80'
          }`}
        >
          <FolderPlus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">管理分類</span>
        </button>
      </div>

      {/* Uncategorized Fast-Organize Prompt Banner */}
      {activeTab === 'uncategorized' && uncategorizedCount > 0 && !selectionMode && (
        <div
          className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 ${
            isDark
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
              : 'border-rose-300 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Sparkles className="h-4 w-4 text-rose-500" />
            <span>
              尚有 <strong>{uncategorizedCount}</strong> 本漫畫待整理，開啟多選模式即可一鍵批次移入彩色分類！
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectionMode(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-rose-400"
          >
            <CheckSquare className="h-3.5 w-3.5" />
            快速整理（多選模式）
          </button>
        </div>
      )}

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
                ? 'bg-amber-500 text-zinc-950'
                : isDark
                  ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                  : 'bg-stone-200 text-stone-800 hover:bg-stone-300'
            }`}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            {selectionMode ? '結束多選' : '快速整理'}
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
            {books.length === 0
              ? '書閣尚未收藏任何漫畫'
              : activeTab === 'uncategorized'
                ? '太棒了！所有漫畫都已歸類完成'
                : '找不到符合條件的漫畫'}
          </h3>
          <p className="mt-1.5 max-w-sm text-xs opacity-65">
            {books.length === 0
              ? '支援一次批次選取 50+ 個本機 PDF 漫畫檔案，匯入即歸類並完全離線儲存。'
              : activeTab === 'uncategorized'
                ? '之後新匯入但未指定分類的漫畫會自動顯示在這裡，方便您集中整理。'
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

      {/* Floating Multi-Select Fast-Categorize Bar with Direct Color-Coded Category Pills */}
      {selectionMode && (
        <div className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-3xl pb-safe">
          <div
            className={`rounded-2xl border p-3 shadow-2xl backdrop-blur-xl ${
              isDark
                ? 'border-amber-500/35 bg-zinc-950/95 text-zinc-100'
                : 'border-amber-600/35 bg-[#fbf7f0]/95 text-stone-900'
            }`}
          >
            {/* Top row: selection count, select all, delete, exit */}
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-current/10">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectAllVisible}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold hover:bg-white/10"
                >
                  {selectedIds.size === filteredBooks.length && filteredBooks.length > 0 ? (
                    <CheckSquare className="h-4 w-4 text-amber-500" />
                  ) : (
                    <Square className="h-4 w-4 opacity-60" />
                  )}
                  全選
                </button>
                <span className="text-xs font-bold text-amber-500">
                  已勾選 {selectedIds.size} 本
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={() => void handleBatchDeleteConfirm()}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-400 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  刪除
                </button>
                <button
                  type="button"
                  onClick={exitSelectionMode}
                  className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold hover:bg-white/20"
                >
                  完成
                </button>
              </div>
            </div>

            {/* Bottom row: Direct one-tap color-coded category pills */}
            <div className="mt-2.5 flex items-center gap-2">
              <span className="shrink-0 text-[11px] font-semibold opacity-65">移至：</span>
              <div className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
                {categories.length === 0 ? (
                  <button
                    type="button"
                    onClick={onOpenCategoryManager}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    尚未建立分類，點擊新增
                  </button>
                ) : (
                  <>
                    {categories.map((cat) => {
                      const theme = getCategoryColorTheme(cat.color);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          disabled={selectedIds.size === 0}
                          onClick={() => void handleBatchAssign(cat.id)}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition active:scale-95 disabled:opacity-35 ${theme.pillActive}`}
                        >
                          <CategoryIcon icon={cat.icon} className="h-3.5 w-3.5" />
                          {cat.name}
                        </button>
                      );
                    })}
                    {activeTab !== 'uncategorized' && (
                      <button
                        type="button"
                        disabled={selectedIds.size === 0}
                        onClick={() => void handleBatchAssign(null)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-200 disabled:opacity-35"
                      >
                        <Inbox className="h-3.5 w-3.5" />
                        移回未歸類
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
