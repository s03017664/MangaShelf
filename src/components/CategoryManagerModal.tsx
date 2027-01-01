import React, { useState } from 'react';
import { Check, FolderPlus, Pencil, Trash2, X } from 'lucide-react';
import type { MangaCategory } from '../types';

interface CategoryManagerModalProps {
  categories: MangaCategory[];
  isDark: boolean;
  onClose: () => void;
  onAdd: (name: string) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const CategoryManagerModal: React.FC<CategoryManagerModalProps> = ({
  categories,
  isDark,
  onClose,
  onAdd,
  onRename,
  onDelete,
}) => {
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    await onAdd(trimmed);
    setNewName('');
  };

  const handleConfirmRename = async (id: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    await onRename(id, trimmed);
    setEditingId(null);
    setEditingName('');
  };

  const presetSuggestions = ['愛情', '冒險', '經典', '懸疑', '日常', '科幻'];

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
          <h3 className="text-base font-bold">管理自訂分類</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:bg-white/10 hover:opacity-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Add form */}
        <form onSubmit={handleAdd} className="mt-4 flex gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="輸入新分類名稱（如：愛情、冒險）"
            className={`flex-1 rounded-xl border px-3.5 py-2 text-sm outline-none focus:border-amber-500 ${
              isDark
                ? 'border-white/10 bg-zinc-900 text-zinc-100'
                : 'border-stone-300 bg-white text-stone-900'
            }`}
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
          >
            <FolderPlus className="h-4 w-4" />
            新增
          </button>
        </form>

        {/* Quick suggestions */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] opacity-55">快速建立：</span>
          {presetSuggestions
            .filter((s) => !categories.some((c) => c.name === s))
            .map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void onAdd(s)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  isDark
                    ? 'bg-zinc-800 text-zinc-300 hover:bg-amber-500/20 hover:text-amber-300'
                    : 'bg-stone-200 text-stone-700 hover:bg-amber-500/20 hover:text-amber-800'
                }`}
              >
                + {s}
              </button>
            ))}
        </div>

        {/* Category list */}
        <div className="mt-4 max-h-64 space-y-2 overflow-y-auto pr-1">
          {categories.length === 0 ? (
            <p className="py-8 text-center text-xs opacity-55">
              尚未建立自訂分類，建立後即可使用「多選批次歸類」快速整理書架。
            </p>
          ) : (
            categories.map((cat) => (
              <div
                key={cat.id}
                className={`flex items-center justify-between rounded-xl border px-3 py-2.5 ${
                  isDark ? 'border-white/10 bg-zinc-900/80' : 'border-stone-200 bg-white'
                }`}
              >
                {editingId === cat.id ? (
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleConfirmRename(cat.id);
                      }}
                      className={`flex-1 rounded-lg border px-2.5 py-1 text-sm outline-none focus:border-amber-500 ${
                        isDark ? 'border-white/15 bg-zinc-950' : 'border-stone-300 bg-stone-50'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => void handleConfirmRename(cat.id)}
                      className="rounded-lg bg-amber-500 p-1.5 text-zinc-950"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="text-sm font-medium">{cat.name}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(cat.id);
                          setEditingName(cat.name);
                        }}
                        className="rounded-lg p-1.5 opacity-65 hover:bg-white/10 hover:opacity-100"
                        title="重新命名"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDelete(cat.id)}
                        className="rounded-lg p-1.5 text-rose-400 opacity-75 hover:bg-rose-500/15 hover:opacity-100"
                        title="刪除分類"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
