import React, { useRef } from 'react';
import { MoreVertical } from 'lucide-react';
import type { MangaBook, MangaFolder } from '../types';
import { getFolderAccentTheme } from '../constants/folders';
import { FolderIcon } from './FolderIcon';

interface FolderCardProps {
  folder: MangaFolder;
  previewBooks: MangaBook[];
  totalBookCount: number;
  subfolderCount: number;
  isDark: boolean;
  variant?: 'large' | 'compact';
  onOpen: (folder: MangaFolder) => void;
  onEdit: (folder: MangaFolder) => void;
}

export const FolderCard: React.FC<FolderCardProps> = ({
  folder,
  previewBooks,
  totalBookCount,
  subfolderCount,
  isDark,
  variant = 'large',
  onOpen,
  onEdit,
}) => {
  const longPressTimer = useRef<number | null>(null);
  const longPressTriggered = useRef(false);

  const theme = getFolderAccentTheme(folder.accentColor);
  const customCoverUrl =
    folder.customCover ||
    (folder.coverBookId
      ? previewBooks.find((b) => b.id === folder.coverBookId)?.coverThumb
      : null);

  const covers = previewBooks.filter((b) => b.coverThumb).slice(0, 3);

  const startLongPress = () => {
    longPressTriggered.current = false;
    longPressTimer.current = window.setTimeout(() => {
      longPressTriggered.current = true;
      onEdit(folder);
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
    onOpen(folder);
  };

  const isCompact = variant === 'compact';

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
        onEdit(folder);
      }}
      className={`collector-folder-card group cursor-pointer overflow-hidden rounded-2xl bg-gradient-to-br ring-1 select-none shadow-lg ${
        isDark
          ? `${theme.gradientDark} ${theme.ringDark} shadow-black/40`
          : `${theme.gradientLight} ${theme.ringLight} shadow-stone-900/10`
      } ${isCompact ? 'w-48 sm:w-56 shrink-0 aspect-[16/10]' : 'aspect-[16/11] w-full'}`}
    >
      {/* Top-right Edit Menu Button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onEdit(folder);
        }}
        aria-label="管理資料夾"
        title="編輯封面、名稱或刪除資料夾"
        className="absolute right-2.5 top-2.5 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-white/90 backdrop-blur-md transition hover:bg-black/75"
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {/* Collector's Slipcase Cover Visual */}
      <div className="relative h-full w-full overflow-hidden">
        {customCoverUrl ? (
          <>
            <img
              src={customCoverUrl}
              alt={folder.name}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
          </>
        ) : covers.length > 0 ? (
          /* Elegant Stacked / Fanned 1-3 Hardcover Album Collage */
          <div className="relative flex h-full w-full items-center justify-center pb-8 pt-4 px-5">
            {covers.length === 1 && (
              <div className="relative h-full aspect-[2/3] overflow-hidden rounded-md shadow-2xl ring-1 ring-white/20 transition-transform duration-300 group-hover:scale-105">
                <img
                  src={covers[0].coverThumb}
                  alt={covers[0].title}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            {covers.length === 2 && (
              <div className="relative flex h-full w-full items-center justify-center">
                <div className="absolute h-[86%] aspect-[2/3] -translate-x-7 -rotate-6 overflow-hidden rounded-md shadow-xl ring-1 ring-white/15 transition-transform duration-300 group-hover:-translate-x-9 group-hover:-rotate-8">
                  <img
                    src={covers[1].coverThumb}
                    alt={covers[1].title}
                    loading="lazy"
                    className="h-full w-full object-cover brightness-90"
                  />
                </div>
                <div className="relative z-10 h-[94%] aspect-[2/3] translate-x-5 rotate-3 overflow-hidden rounded-md shadow-2xl ring-1 ring-white/25 transition-transform duration-300 group-hover:translate-x-7 group-hover:rotate-5">
                  <img
                    src={covers[0].coverThumb}
                    alt={covers[0].title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            )}

            {covers.length >= 3 && (
              <div className="relative flex h-full w-full items-center justify-center">
                <div className="absolute h-[80%] aspect-[2/3] -translate-x-11 -rotate-10 overflow-hidden rounded-md shadow-lg ring-1 ring-white/15 transition-transform duration-300 group-hover:-translate-x-14 group-hover:-rotate-12">
                  <img
                    src={covers[2].coverThumb}
                    alt={covers[2].title}
                    loading="lazy"
                    className="h-full w-full object-cover brightness-75"
                  />
                </div>
                <div className="absolute h-[82%] aspect-[2/3] translate-x-11 rotate-10 overflow-hidden rounded-md shadow-lg ring-1 ring-white/15 transition-transform duration-300 group-hover:translate-x-14 group-hover:rotate-12">
                  <img
                    src={covers[1].coverThumb}
                    alt={covers[1].title}
                    loading="lazy"
                    className="h-full w-full object-cover brightness-85"
                  />
                </div>
                <div className="relative z-10 h-[96%] aspect-[2/3] overflow-hidden rounded-md shadow-2xl ring-1 ring-white/30 transition-transform duration-300 group-hover:scale-105">
                  <img
                    src={covers[0].coverThumb}
                    alt={covers[0].title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Minimalist Collector Emblem when folder is empty */
          <div className="flex h-full w-full items-center justify-center pb-10">
            <div
              className={`flex h-14 w-14 items-center justify-center rounded-2xl ring-1 ring-current/15 ${
                isDark ? theme.iconBgDark : theme.iconBgLight
              }`}
            >
              <FolderIcon icon={folder.icon} className="h-7 w-7 opacity-90" />
            </div>
          </div>
        )}

        {/* Bottom Frosted Glass Title Bar */}
        <div
          className={`absolute inset-x-0 bottom-0 z-10 flex items-center justify-between gap-2 border-t px-3.5 py-2.5 backdrop-blur-md ${
            customCoverUrl
              ? 'border-white/15 bg-black/55 text-white'
              : isDark
                ? 'border-white/10 bg-zinc-950/75 text-zinc-100'
                : 'border-stone-900/10 bg-white/75 text-stone-900'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                customCoverUrl
                  ? 'bg-white/15 text-white'
                  : isDark
                    ? theme.iconBgDark
                    : theme.iconBgLight
              }`}
            >
              <FolderIcon icon={folder.icon} className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <h3 className={`truncate font-bold tracking-wide ${isCompact ? 'text-xs' : 'text-sm'}`}>
                {folder.name}
              </h3>
              <p className="text-[10px] opacity-70">
                {totalBookCount} 本藏書
                {subfolderCount > 0 ? ` ・ ${subfolderCount} 子資料夾` : ''}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
