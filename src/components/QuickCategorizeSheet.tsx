import React, { useState } from 'react';
import { Check, Inbox, Plus, X } from 'lucide-react';
import type { CategoryColorId, CategoryIconId, MangaBook, MangaCategory } from '../types';
import { CATEGORY_COLORS, CATEGORY_ICONS, getCategoryColorTheme } from '../constants/categories';
import { CategoryIcon } from './CategoryIcon';

interface QuickCategorizeSheetProps {
  book: MangaBook;
  categories: MangaCategory[];
  isDark: boolean;
  onClose: () => void;
  onApplyCategory: (book: MangaBook, categoryId: string | null) => Promise<void>;
  onCreateAndApply: (
    book: MangaBook,
    name: string,
    color: CategoryColorId,
    icon: CategoryIconId
  ) => Promise<void>;
}

export const QuickCategorizeSheet: React.FC<QuickCategorizeSheetProps> = ({
  book,
  categories,
  isDark,
  onClose,
  onApplyCategory,
  onCreateAndApply,
}) => {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<CategoryColorId>('rose');
  const [newIcon, setNewIcon] = useState<CategoryIconId>('tag');
  const [showStylePicker, setShowStylePicker] = useState(false);

  const handleSelect = async (categoryId: string | null) => {
    await onApplyCategory(book, categoryId);
    onClose();
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    await onCreateAndApply(book, trimmed, newColor, newIcon);
    onClose();
  };

  const isUncategorized = book.categoryIds.length === 0;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg rounded-t-3xl border-t p-5 shadow-2xl pb-safe transition-transform ${
          isDark
            ? 'border-white/12 bg-zinc-950 text-zinc-100'
            : 'border-stone-300 bg-[#fbf7f0] text-stone-900'
        }`}
      >
        {/* Drag handle */}
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-current opacity-20" />

        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold">快速歸類</h3>
            <p className="truncate text-xs opacity-65">{book.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:bg-white/10 hover:opacity-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Color-coded Category Pills (One-Tap Apply & Close) */}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleSelect(null)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${
              isUncategorized
                ? 'bg-rose-500 text-white shadow-sm'
                : isDark
                  ? 'bg-zinc-900 text-zinc-300 ring-1 ring-white/12 hover:bg-zinc-800'
                  : 'bg-stone-200/80 text-stone-700 ring-1 ring-stone-300 hover:bg-stone-300/70'
            }`}
          >
            <Inbox className="h-3.5 w-3.5" />
            未歸類
            {isUncategorized && <Check className="h-3 w-3 stroke-[3]" />}
          </button>

          {categories.map((cat) => {
            const theme = getCategoryColorTheme(cat.color);
            const active = book.categoryIds.includes(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => void handleSelect(cat.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${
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

        {/* Inline + New Category Row */}
        <form
          onSubmit={handleQuickCreate}
          className={`mt-5 rounded-2xl border p-3 ${
            isDark ? 'border-white/10 bg-zinc-900/70' : 'border-stone-200 bg-white'
          }`}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowStylePicker((v) => !v)}
              title="選擇顏色與圖示"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white transition ${
                getCategoryColorTheme(newColor).swatch
              }`}
            >
              <CategoryIcon icon={newIcon} className="h-4 w-4" />
            </button>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="＋ 新增分類並立即套用（如：愛情）"
              className={`flex-1 rounded-xl border px-3 py-2 text-xs outline-none focus:border-amber-500 ${
                isDark
                  ? 'border-white/10 bg-zinc-950 text-zinc-100'
                  : 'border-stone-300 bg-stone-50 text-stone-900'
              }`}
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-zinc-950 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              建立
            </button>
          </div>

          {showStylePicker && (
            <div className="mt-3 space-y-2.5 border-t border-current/10 pt-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {CATEGORY_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setNewColor(c.id)}
                    title={c.label}
                    className={`h-6 w-6 rounded-full ${c.swatch} transition ${
                      newColor === c.id ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-zinc-900' : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORY_ICONS.map((ic) => (
                  <button
                    key={ic.id}
                    type="button"
                    onClick={() => setNewIcon(ic.id)}
                    title={ic.label}
                    className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                      newIcon === ic.id
                        ? 'bg-amber-500 text-zinc-950'
                        : isDark
                          ? 'bg-zinc-800 text-zinc-300'
                          : 'bg-stone-200 text-stone-700'
                    }`}
                  >
                    <CategoryIcon icon={ic.id} className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
