import React, { useRef } from 'react';
import { BookOpen, Check, CloudOff } from 'lucide-react';
import type { MangaBook } from '../types';

interface MasonryBookCardProps {
  book: MangaBook;
  selectionMode: boolean;
  isSelected: boolean;
  onOpen: (book: MangaBook) => void;
  onToggleSelect: (bookId: string) => void;
  onOpenMenu: (book: MangaBook) => void;
}

/**
 * Borderless Art-Gallery Masonry Tile:
 * - Zero borders, zero book spine shadows, zero title text, zero progress bar.
 * - Preserves original aspect ratio (portrait, landscape, square) with 5px radius.
 * - Shows only a subtle translucent bottom-right page pill (`12P`) when pageCount > 1.
 * - Long-press opens action menu; multi-select mode displays checkbox.
 */
export const MasonryBookCard: React.FC<MasonryBookCardProps> = ({
  book,
  selectionMode,
  isSelected,
  onOpen,
  onToggleSelect,
  onOpenMenu,
}) => {
  const longPressTimer = useRef<number | null>(null);
  const longPressTriggered = useRef(false);

  const startLongPress = () => {
    longPressTriggered.current = false;
    longPressTimer.current = window.setTimeout(() => {
      longPressTriggered.current = true;
      onOpenMenu(book);
    }, 480);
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

  const aspectStyle =
    book.coverWidth && book.coverHeight
      ? { aspectRatio: `${book.coverWidth} / ${book.coverHeight}` }
      : undefined;

  return (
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
      style={aspectStyle}
      className={`group relative mb-2 block w-full break-inside-avoid cursor-pointer overflow-hidden rounded-[6px] bg-zinc-900/50 select-none transition-transform duration-200 active:scale-[0.985] ${
        isSelected ? 'ring-2 ring-[#c9a96e] ring-offset-1 ring-offset-black' : ''
      }`}
    >
      {book.coverThumb ? (
        <img
          src={book.coverThumb}
          alt={book.title}
          loading="lazy"
          decoding="async"
          className={`block h-auto w-full object-contain transition-transform duration-300 group-hover:scale-[1.02] ${
            book.missingFile ? 'opacity-45 grayscale' : ''
          }`}
        />
      ) : (
        <div className="flex aspect-[3/4] w-full flex-col items-center justify-center bg-zinc-900/80 p-3 text-center text-zinc-400">
          {book.missingFile ? (
            <CloudOff className="h-6 w-6 text-amber-400/80" />
          ) : (
            <BookOpen className="h-6 w-6 opacity-50" />
          )}
        </div>
      )}

      {/* Multi-select checkbox (visible ONLY in selection mode) */}
      {selectionMode && (
        <div
          className={`absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 shadow-md transition ${
            isSelected
              ? 'border-[#c9a96e] bg-[#c9a96e] text-zinc-950'
              : 'border-white/85 bg-black/45 text-transparent'
          }`}
        >
          <Check className="h-3.5 w-3.5 stroke-[3]" />
        </div>
      )}

      {/* Minimalist bottom-right translucent page count pill (hidden for single-page images) */}
      {book.pageCount > 1 && (
        <span className="pointer-events-none absolute bottom-1.5 right-1.5 z-10 rounded-full bg-black/45 px-1.5 py-0.5 text-[10px] font-medium tracking-tight text-white/90 backdrop-blur-xs">
          {book.pageCount}P
        </span>
      )}
    </div>
  );
};
