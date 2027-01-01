import React, { useMemo, useState } from 'react';
import { Check, Folder, Inbox, Plus, Upload, X } from 'lucide-react';
import type { CategoryColorId, CategoryIconId, MangaCategory, MangaFolder } from '../types';
import { getCategoryColorTheme } from '../constants/categories';
import { CategoryIcon } from './CategoryIcon';

interface ImportModalProps {
  folders: MangaFolder[];
  defaultFolderId: string | null;
  categories: MangaCategory[];
  isDark: boolean;
  onClose: () => void;
  onPickFiles: (options: { folderId: string | null; categoryId: string | null }) => void;
  onQuickCreateCategory: (
    name: string,
    color: CategoryColorId,
    icon: CategoryIconId
  ) => Promise<MangaCategory>;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  folders,
  defaultFolderId,
  categories,
  isDark,
  onClose,
  onPickFiles,
  onQuickCreateCategory,
}) => {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(defaultFolderId);
  const [selectedCatId, setSelectedCatId] = useState<string | null>(null);
  const [newCatName, setNewCatName] = useState('');

  const folderOptions = useMemo(() => {
    const byParent = new Map<string | null, MangaFolder[]>();
    for (const f of folders) {
      const pid = f.parentId ?? null;
      const arr = byParent.get(pid) ?? [];
      arr.push(f);
      byParent.set(pid, arr);
    }
    const list: Array<{ folder: MangaFolder; depth: number }> = [];
    const walk = (pid: string | null, depth: number) => {
      for (const child of byParent.get(pid) ?? []) {
        list.push({ folder: child, depth });
        walk(child.id, depth + 1);
      }
    };
    walk(null, 0);
    return list;
  }, [folders]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    const created = await onQuickCreateCategory(trimmed, 'amber', 'tag');
    setSelectedCatId(created.id);
    setNewCatName('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-t-3xl sm:rounded-2xl border p-5 shadow-2xl pb-safe ${
          isDark
            ? 'border-white/10 bg-[#141418] text-zinc-100'
            : 'border-stone-300 bg-[#faf6ef] text-stone-900'
        }`}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold">批次匯入 PDF 漫畫</h3>
            <p className="text-xs opacity-65">支援一次選取 50+ 個 PDF，自動指紋去重並定位歸類</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:bg-white/10 hover:opacity-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Target Folder */}
        <div className="mt-4">
          <label className="flex items-center gap-1.5 text-xs font-semibold opacity-75">
            <Folder className="h-3.5 w-3.5 text-[#c9a96e]" />
            存入典藏資料夾：
          </label>
          <select
            value={selectedFolderId ?? ''}
            onChange={(e) => setSelectedFolderId(e.target.value || null)}
            className={`mt-1.5 w-full rounded-xl border px-3 py-2.5 text-xs font-semibold outline-none focus:border-[#c9a96e] ${
              isDark
                ? 'border-white/10 bg-zinc-900 text-zinc-100'
                : 'border-stone-300 bg-white text-stone-900'
            }`}
          >
            <option value="">藏書閣根目錄（未放入資料夾）</option>
            {folderOptions.map(({ folder, depth }) => (
              <option key={folder.id} value={folder.id}>
                {'　'.repeat(depth)}
                {depth > 0 ? '└ ' : ''}
                {folder.name}
              </option>
            ))}
          </select>
        </div>

        {/* Target Tag */}
        <div className="mt-4">
          <label className="block text-xs font-semibold opacity-75">同時套用標籤（可選）：</label>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCatId(null)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                selectedCatId === null
                  ? 'bg-rose-500 text-white shadow-sm'
                  : isDark
                    ? 'bg-zinc-900 text-zinc-300 ring-1 ring-white/12 hover:bg-zinc-800'
                    : 'bg-stone-200/80 text-stone-700 ring-1 ring-stone-300'
              }`}
            >
              <Inbox className="h-3.5 w-3.5" />
              先不加標籤
              {selectedCatId === null && <Check className="h-3 w-3 stroke-[3]" />}
            </button>

            {categories.map((cat) => {
              const theme = getCategoryColorTheme(cat.color);
              const active = selectedCatId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCatId(cat.id)}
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
        </div>

        {/* Inline Quick Create Tag */}
        <form onSubmit={handleQuickAdd} className="mt-3.5 flex gap-2">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="或即時建立新標籤..."
            className={`flex-1 rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#c9a96e] ${
              isDark
                ? 'border-white/10 bg-zinc-900 text-zinc-100'
                : 'border-stone-300 bg-white text-stone-900'
            }`}
          />
          <button
            type="submit"
            disabled={!newCatName.trim()}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-40 ${
              isDark
                ? 'bg-zinc-800 text-[#c9a96e] hover:bg-zinc-700'
                : 'bg-stone-200 text-amber-900 hover:bg-stone-300'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            新增
          </button>
        </form>

        <p className="mt-3 text-[11px] opacity-55">
          提示：PDF 會安全儲存於 App 本機空間，匯入完成後您可安心刪除系統下載檔。
        </p>

        <button
          type="button"
          onClick={() => {
            onClose();
            onPickFiles({ folderId: selectedFolderId, categoryId: selectedCatId });
          }}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#c9a96e] py-3 text-sm font-bold text-zinc-950 shadow-lg transition hover:bg-[#d8bc84] active:scale-[0.98]"
        >
          <Upload className="h-4 w-4" />
          選取本機 PDF 檔案（可多選）
        </button>
      </div>
    </div>
  );
};
