import React, { useState } from 'react';
import { Check, FolderPlus, Pencil, Trash2, X } from 'lucide-react';
import type { CategoryColorId, CategoryIconId, MangaCategory } from '../types';
import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  PRESET_CATEGORIES,
  getCategoryColorTheme,
} from '../constants/categories';
import { CategoryIcon } from './CategoryIcon';

interface CategoryManagerModalProps {
  categories: MangaCategory[];
  isDark: boolean;
  onClose: () => void;
  onAdd: (name: string, color: CategoryColorId, icon: CategoryIconId) => Promise<void>;
  onUpdate: (
    id: string,
    name: string,
    color: CategoryColorId,
    icon: CategoryIconId
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const CategoryManagerModal: React.FC<CategoryManagerModalProps> = ({
  categories,
  isDark,
  onClose,
  onAdd,
  onUpdate,
  onDelete,
}) => {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<CategoryColorId>('rose');
  const [newIcon, setNewIcon] = useState<CategoryIconId>('heart');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingColor, setEditingColor] = useState<CategoryColorId>('amber');
  const [editingIcon, setEditingIcon] = useState<CategoryIconId>('tag');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    await onAdd(trimmed, newColor, newIcon);
    setNewName('');
  };

  const handleConfirmUpdate = async (id: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    await onUpdate(id, trimmed, editingColor, editingIcon);
    setEditingId(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm">
      <div
        className={`flex max-h-[90vh] w-full max-w-md flex-col rounded-t-3xl sm:rounded-2xl border p-5 shadow-2xl pb-safe ${
          isDark
            ? 'border-white/10 bg-zinc-950 text-zinc-100'
            : 'border-stone-300 bg-[#fbf7f0] text-stone-900'
        }`}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold">管理彩色自訂分類</h3>
            <p className="text-[11px] opacity-60">
              刪除分類時，該分類內的漫畫會安全退回「未歸類」，不會刪除檔案。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:bg-white/10 hover:opacity-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Add Form with Color & Icon Picker */}
        <form
          onSubmit={handleAdd}
          className={`mt-4 space-y-3 rounded-2xl border p-3.5 ${
            isDark ? 'border-white/10 bg-zinc-900/70' : 'border-stone-200 bg-white'
          }`}
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="輸入新分類名稱（如：愛情、冒險）"
              className={`flex-1 rounded-xl border px-3 py-2 text-sm outline-none focus:border-amber-500 ${
                isDark
                  ? 'border-white/10 bg-zinc-950 text-zinc-100'
                  : 'border-stone-300 bg-stone-50 text-stone-900'
              }`}
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
            >
              <FolderPlus className="h-4 w-4" />
              新增
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] opacity-60">主題色：</span>
            {CATEGORY_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setNewColor(c.id)}
                title={c.label}
                className={`h-5 w-5 rounded-full ${c.swatch} transition ${
                  newColor === c.id
                    ? 'scale-115 ring-2 ring-white ring-offset-2 ring-offset-zinc-900'
                    : 'opacity-70 hover:opacity-100'
                }`}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] opacity-60">圖示：</span>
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
                      ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                      : 'bg-stone-200 text-stone-700 hover:bg-stone-300'
                }`}
              >
                <CategoryIcon icon={ic.id} className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
        </form>

        {/* Quick Preset Suggestions */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] opacity-55">一鍵推薦：</span>
          {PRESET_CATEGORIES.filter((p) => !categories.some((c) => c.name === p.name)).map((p) => {
            const theme = getCategoryColorTheme(p.color);
            return (
              <button
                key={p.name}
                type="button"
                onClick={() => void onAdd(p.name, p.color, p.icon)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  isDark ? theme.pillInactiveDark : theme.pillInactiveLight
                }`}
              >
                <CategoryIcon icon={p.icon} className="h-3 w-3" />
                + {p.name}
              </button>
            );
          })}
        </div>

        {/* Existing Category List */}
        <div className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1">
          {categories.length === 0 ? (
            <p className="py-8 text-center text-xs opacity-55">
              尚未建立自訂分類，建立後即可享受彩色膠囊分頁與「未歸類」批次極速整理。
            </p>
          ) : (
            categories.map((cat) => {
              const theme = getCategoryColorTheme(cat.color);
              return (
                <div
                  key={cat.id}
                  className={`rounded-xl border px-3 py-2.5 ${
                    isDark ? 'border-white/10 bg-zinc-900/80' : 'border-stone-200 bg-white'
                  }`}
                >
                  {editingId === cat.id ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleConfirmUpdate(cat.id);
                          }}
                          className={`flex-1 rounded-lg border px-2.5 py-1 text-sm outline-none focus:border-amber-500 ${
                            isDark ? 'border-white/15 bg-zinc-950' : 'border-stone-300 bg-stone-50'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => void handleConfirmUpdate(cat.id)}
                          className="rounded-lg bg-amber-500 p-1.5 text-zinc-950"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {CATEGORY_COLORS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setEditingColor(c.id)}
                            className={`h-5 w-5 rounded-full ${c.swatch} ${
                              editingColor === c.id ? 'ring-2 ring-white ring-offset-1 ring-offset-zinc-900' : 'opacity-65'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {CATEGORY_ICONS.map((ic) => (
                          <button
                            key={ic.id}
                            type="button"
                            onClick={() => setEditingIcon(ic.id)}
                            className={`flex h-6 w-6 items-center justify-center rounded-md ${
                              editingIcon === ic.id
                                ? 'bg-amber-500 text-zinc-950'
                                : isDark
                                  ? 'bg-zinc-800 text-zinc-300'
                                  : 'bg-stone-200 text-stone-700'
                            }`}
                          >
                            <CategoryIcon icon={ic.id} className="h-3 w-3" />
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                          isDark ? theme.pillInactiveDark : theme.pillInactiveLight
                        }`}
                      >
                        <CategoryIcon icon={cat.icon} className="h-3.5 w-3.5" />
                        {cat.name}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(cat.id);
                            setEditingName(cat.name);
                            setEditingColor(cat.color ?? 'amber');
                            setEditingIcon(cat.icon ?? 'tag');
                          }}
                          className="rounded-lg p-1.5 opacity-65 hover:bg-white/10 hover:opacity-100"
                          title="編輯名稱、顏色與圖示"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDelete(cat.id)}
                          className="rounded-lg p-1.5 text-rose-400 opacity-75 hover:bg-rose-500/15 hover:opacity-100"
                          title="刪除分類（書籍將退回未歸類）"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
