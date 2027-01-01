import React, { useState } from 'react';
import { BookImage, Check, FolderInput, RotateCcw, Trash2, X } from 'lucide-react';
import type { MangaBook, MangaCategory, MangaFolder } from '../types';
import { getCategoryColorTheme } from '../constants/categories';
import { formatBytes, formatRelativeTime } from '../utils/format';
import { CategoryIcon } from './CategoryIcon';

interface BookDetailModalProps {
  book: MangaBook;
  categories: MangaCategory[];
  currentFolder?: MangaFolder | null;
  isDark: boolean;
  onClose: () => void;
  onSave: (updated: MangaBook) => Promise<void>;
  onOpenCoverPicker: () => void;
  onOpenMoveToFolder: () => void;
  onDelete: (bookId: string) => Promise<void>;
}

export const BookDetailModal: React.FC<BookDetailModalProps> = ({
  book,
  categories,
  currentFolder,
  isDark,
  onClose,
  onSave,
  onOpenCoverPicker,
  onOpenMoveToFolder,
  onDelete,
}) => {
  const [title, setTitle] = useState(book.title);
  const [selectedCats, setSelectedCats] = useState<string[]>(book.categoryIds);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const toggleCategory = (catId: string) => {
    setSelectedCats((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  };

  const handleSave = async () => {
    const trimmed = title.trim() || book.title;
    await onSave({
      ...book,
      title: trimmed,
      categoryIds: selectedCats,
    });
    onClose();
  };

  const handleResetProgress = async () => {
    await onSave({
      ...book,
      currentPage: 1,
      lastReadAt: null,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm">
      <div
        className={`w-full max-w-md rounded-t-3xl sm:rounded-2xl border p-5 shadow-2xl pb-safe ${
          isDark
            ? 'border-white/10 bg-zinc-950 text-zinc-100'
            : 'border-stone-300 bg-[#fbf7f0] text-stone-900'
        }`}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold">書籍管理</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:bg-white/10 hover:opacity-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Cover & Meta */}
        <div className="mt-4 flex gap-4">
          <div className="h-28 w-20 shrink-0 overflow-hidden rounded-lg bg-zinc-800 shadow-md">
            {book.coverThumb ? (
              <img src={book.coverThumb} alt={book.title} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-xs text-zinc-400">
                無封面
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5 text-xs">
            <p className="truncate opacity-65" title={book.fileName}>
              檔名：{book.fileName}
            </p>
            <p className="opacity-75">
              大小：{formatBytes(book.fileSize)} ・ 共 {book.pageCount} 頁
            </p>
            <p className="opacity-75">
              進度：第 {book.currentPage} / {book.pageCount} 頁 ・ {formatRelativeTime(book.lastReadAt)}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {!book.missingFile && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCoverPicker();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#c9a96e]/18 px-2.5 py-1.5 text-[11px] font-semibold text-[#c9a96e] hover:bg-[#c9a96e]/28"
                >
                  <BookImage className="h-3.5 w-3.5" />
                  更換封面（P.{book.coverPage}）
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenMoveToFolder();
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                  isDark
                    ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                    : 'bg-stone-200 text-stone-800 hover:bg-stone-300'
                }`}
              >
                <FolderInput className="h-3.5 w-3.5" />
                {currentFolder ? `位置：${currentFolder.name}` : '移至資料夾'}
              </button>
            </div>
          </div>
        </div>

        {/* Edit Title */}
        <div className="mt-5">
          <label className="block text-xs font-semibold opacity-75">顯示書名</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:border-amber-500 ${
              isDark
                ? 'border-white/10 bg-zinc-900 text-zinc-100'
                : 'border-stone-300 bg-white text-stone-900'
            }`}
          />
        </div>

        {/* Categories */}
        <div className="mt-4">
          <label className="block text-xs font-semibold opacity-75">所屬分類</label>
          {categories.length === 0 ? (
            <p className="mt-1.5 text-xs opacity-55">尚未建立任何分類，可先於書架頂部新增分類。</p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {categories.map((cat) => {
                const active = selectedCats.includes(cat.id);
                const theme = getCategoryColorTheme(cat.color);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleCategory(cat.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? theme.pillActive
                        : isDark
                          ? theme.pillInactiveDark
                          : theme.pillInactiveLight
                    }`}
                  >
                    <CategoryIcon icon={cat.icon} className="h-3.5 w-3.5" />
                    {cat.name}
                    {active && <Check className="h-3 w-3 stroke-[3]" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="mt-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetProgress}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-medium ${
                isDark
                  ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  : 'bg-stone-200 text-stone-700 hover:bg-stone-300'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重設進度
            </button>

            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/25"
              >
                <Trash2 className="h-3.5 w-3.5" />
                刪除
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await onDelete(book.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500"
              >
                確認刪除
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleSave}
            className="rounded-xl bg-amber-500 px-5 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
          >
            儲存變更
          </button>
        </div>
      </div>
    </div>
  );
};
