import React, { useRef } from 'react';
import { BookOpen, Check, CloudOff, MoreVertical, Tag } from 'lucide-react';
import { getReadingStatus, type MangaBook, type MangaCategory } from '../types';
import { getCategoryColorTheme } from '../constants/categories';
import { formatBytes } from '../utils/format';
import { CategoryIcon } from './CategoryIcon';

interface BookCardProps {
  book: MangaBook;
  bookCategories: MangaCategory[];
  isDark: boolean;
  selectionMode: boolean;
  isSelected: boolean;
  onOpen: (book: MangaBook) => void;
  onToggleSelect: (bookId: string) => void;
  onOpenMenu: (book: MangaBook) => void;
  onOpenQuickCategorize: (book: MangaBook) => void;
}

export const BookCard: React.FC<BookCardProps> = ({
  book,
  bookCategories,
  isDark,
  selectionMode,
  isSelected,
  onOpen,
  onToggleSelect,
  onOpenMenu,
  onOpenQuickCategorize,
}) => {
  const longPressTimer = useRef<number | null>(null);
  const longPressTriggered = useRef(false);

  const status = getReadingStatus(book);
  const progressPct =
    book.pageCount > 0 ? Math.min(100, Math.round((book.currentPage / book.pageCount) * 100)) : 0;

  const badgeConfig = {
    unread: { label: '未讀', cls: 'bg-zinc-900/80 text-zinc-200 ring-white/15' },
    reading: { label: '閱讀中', cls: 'bg-amber-500/90 text-zinc-950 ring-amber-300/40' },
    completed: { label: '已完結', cls: 'bg-emerald-500/90 text-zinc-950 ring-emerald-300/40' },
  }[status];

  const startLongPress = () => {
    longPressTriggered.current = false;
    longPressTimer.current = window.setTimeout(() => {
      longPressTriggered.current = true;
      onOpenMenu(book);
    }, 520);
  };

  const cancelLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleClick = () => {
    if (longPressTriggered.current) {
      longPressTriggered.current = false;
      return;
    }
    if (selectionMode) {
      onToggleSelect(book.id);
    } else {
      onOpen(book);
    }
  };

  return (
    <div className="group flex flex-col">
      {/* 3D Book Cover */}
      <div
        role="button"
        tabIndex={0}
        onClick={handleClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleClick();
          }
        }}
        onPointerDown={startLongPress}
        onPointerUp={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onPointerCancel={cancelLongPress}
        onContextMenu={(e) => {
          e.preventDefault();
          onOpenMenu(book);
        }}
        className={`manga-book-cover aspect-[2/3] w-full cursor-pointer overflow-hidden select-none ${
          isDark ? 'bg-zinc-800' : 'bg-stone-300'
        } ${isSelected ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-zinc-950' : ''}`}
      >
        {book.coverThumb ? (
          <img
            src={book.coverThumb}
            alt={book.title}
            loading="lazy"
            decoding="async"
            className={`h-full w-full object-cover ${book.missingFile ? 'opacity-45 grayscale' : ''}`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-900 p-3 text-center text-zinc-400">
            {book.missingFile ? (
              <>
                <CloudOff className="h-7 w-7 text-amber-400/80" />
                <span className="mt-2 text-[11px] font-medium text-amber-300">待重新匯入 PDF</span>
              </>
            ) : (
              <>
                <BookOpen className="h-7 w-7 opacity-60" />
                <span className="mt-2 line-clamp-3 text-xs font-medium text-zinc-200">
                  {book.title}
                </span>
              </>
            )}
          </div>
        )}

        {/* Top-left Status Badge */}
        <div className="absolute left-2.5 top-2 z-10 flex items-center gap-1">
          <span
            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-tight shadow-sm ring-1 backdrop-blur-sm ${badgeConfig.cls}`}
          >
            {badgeConfig.label}
          </span>
        </div>

        {/* Top-right Quick Tag & Menu or Selection Checkbox */}
        {selectionMode ? (
          <div
            className={`absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 shadow-md transition ${
              isSelected
                ? 'border-amber-400 bg-amber-400 text-zinc-950'
                : 'border-white/80 bg-black/50 text-transparent'
            }`}
          >
            <Check className="h-3.5 w-3.5 stroke-[3]" />
          </div>
        ) : (
          <div className="absolute right-1.5 top-1.5 z-10 flex items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenQuickCategorize(book);
              }}
              aria-label="快速歸類"
              title="一鍵快選歸類"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-amber-300 backdrop-blur-sm transition hover:bg-amber-500 hover:text-zinc-950"
            >
              <Tag className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenMenu(book);
              }}
              aria-label="書籍選單"
              title="編輯書名與更換封面"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/85"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Bottom Progress Overlay */}
        <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-2.5 pb-2 pt-6 text-white">
          <div className="flex items-center justify-between text-[10px] font-medium text-zinc-200">
            <span>
              {book.pageCount > 0 ? `${book.currentPage} / ${book.pageCount} 頁` : '未解析'}
            </span>
            {book.pageCount > 0 && <span className="text-amber-300">{progressPct}%</span>}
          </div>
          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/20">
            <div
              className={`h-full rounded-full transition-all ${
                status === 'completed' ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Book Title, Color-coded Category Mini-badges & Size */}
      <div className="mt-2 px-0.5">
        <h3
          className={`line-clamp-2 text-xs sm:text-[13px] font-semibold leading-snug ${
            isDark ? 'text-zinc-100' : 'text-stone-900'
          }`}
          title={book.title}
        >
          {book.title}
        </h3>

        {/* Color-coded Category Mini-badges */}
        {bookCategories.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {bookCategories.slice(0, 2).map((cat) => {
              const theme = getCategoryColorTheme(cat.color);
              return (
                <span
                  key={cat.id}
                  className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-semibold leading-none ${
                    isDark ? theme.badgeDark : theme.badgeLight
                  }`}
                >
                  <CategoryIcon icon={cat.icon} className="h-2.5 w-2.5" />
                  <span className="max-w-[56px] truncate">{cat.name}</span>
                </span>
              );
            })}
            {bookCategories.length > 2 && (
              <span className="rounded-full bg-zinc-500/20 px-1.5 py-0.5 text-[9px] font-semibold opacity-70">
                +{bookCategories.length - 2}
              </span>
            )}
          </div>
        )}

        <div
          className={`mt-0.5 flex items-center justify-between text-[10px] ${
            isDark ? 'text-zinc-400' : 'text-stone-600'
          }`}
        >
          <span>{formatBytes(book.fileSize)}</span>
          {book.missingFile && <span className="font-medium text-amber-500">缺少檔案</span>}
        </div>
      </div>
    </div>
  );
};
