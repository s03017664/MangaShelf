import React, { useMemo, useState } from 'react';
import { Check, FolderPlus, Home, Plus, X } from 'lucide-react';
import type { MangaFolder } from '../types';
import { getFolderAccentTheme } from '../constants/folders';
import { FolderIcon } from './FolderIcon';

interface MoveToFolderSheetProps {
  title: string;
  currentFolderId: string | null;
  folders: MangaFolder[];
  bookCountByFolder: Map<string, number>;
  isDark: boolean;
  onClose: () => void;
  onMoveTo: (targetFolderId: string | null) => Promise<void>;
  onCreateSubfolderAndMove: (name: string, parentId: string | null) => Promise<void>;
}

interface TreeRow {
  folder: MangaFolder;
  depth: number;
}

export const MoveToFolderSheet: React.FC<MoveToFolderSheetProps> = ({
  title,
  currentFolderId,
  folders,
  bookCountByFolder,
  isDark,
  onClose,
  onMoveTo,
  onCreateSubfolderAndMove,
}) => {
  const [newName, setNewName] = useState('');
  const [newParentId, setNewParentId] = useState<string | null>(currentFolderId);

  // Build hierarchical indented tree list
  const treeRows = useMemo<TreeRow[]>(() => {
    const byParent = new Map<string | null, MangaFolder[]>();
    for (const f of folders) {
      const pid = f.parentId ?? null;
      const arr = byParent.get(pid) ?? [];
      arr.push(f);
      byParent.set(pid, arr);
    }

    const rows: TreeRow[] = [];
    const visited = new Set<string>();
    const walk = (parentId: string | null, depth: number) => {
      const children = byParent.get(parentId) ?? [];
      for (const child of children) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        rows.push({ folder: child, depth });
        walk(child.id, depth + 1);
      }
    };
    walk(null, 0);
    return rows;
  }, [folders]);

  const handleSelect = async (targetId: string | null) => {
    await onMoveTo(targetId);
    onClose();
  };

  const handleCreateAndMove = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    await onCreateSubfolderAndMove(trimmed, newParentId);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[82vh] w-full max-w-lg flex-col rounded-t-3xl border-t p-5 shadow-2xl pb-safe ${
          isDark
            ? 'border-white/12 bg-[#141418] text-zinc-100'
            : 'border-stone-300 bg-[#faf6ef] text-stone-900'
        }`}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-current opacity-20" />

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold">移至典藏資料夾</h3>
            <p className="truncate text-xs opacity-65">{title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:bg-white/10 hover:opacity-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tree Folder List */}
        <div className="mt-3 flex-1 space-y-1.5 overflow-y-auto pr-1">
          {/* Root option */}
          <button
            type="button"
            onClick={() => void handleSelect(null)}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition ${
              currentFolderId === null
                ? 'bg-[#c9a96e]/20 text-[#c9a96e] ring-1 ring-[#c9a96e]/40'
                : isDark
                  ? 'bg-zinc-900/70 hover:bg-zinc-800'
                  : 'bg-white hover:bg-stone-100'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Home className="h-4 w-4 opacity-75" />
              藏書閣根目錄（未放入資料夾）
            </span>
            {currentFolderId === null && <Check className="h-4 w-4" />}
          </button>

          {treeRows.map(({ folder, depth }) => {
            const theme = getFolderAccentTheme(folder.accentColor);
            const active = currentFolderId === folder.id;
            const count = bookCountByFolder.get(folder.id) ?? 0;

            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => void handleSelect(folder.id)}
                style={{ paddingLeft: `${12 + depth * 20}px` }}
                className={`flex w-full items-center justify-between rounded-xl py-2.5 pr-3 text-left text-xs font-semibold transition ${
                  active
                    ? 'bg-[#c9a96e]/20 text-[#c9a96e] ring-1 ring-[#c9a96e]/40'
                    : isDark
                      ? 'bg-zinc-900/60 hover:bg-zinc-800'
                      : 'bg-white/90 hover:bg-stone-100'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      isDark ? theme.iconBgDark : theme.iconBgLight
                    }`}
                  >
                    <FolderIcon icon={folder.icon} className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate">{folder.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-[10px] opacity-60">{count} 本</span>
                  {active && <Check className="h-4 w-4 text-[#c9a96e]" />}
                </span>
              </button>
            );
          })}
        </div>

        {/* Inline + Create New Subfolder & Move Immediately */}
        <form
          onSubmit={handleCreateAndMove}
          className={`mt-4 space-y-2 rounded-2xl border p-3 ${
            isDark ? 'border-white/10 bg-zinc-900/70' : 'border-stone-200 bg-white'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] opacity-70">
            <span className="flex items-center gap-1 font-semibold">
              <FolderPlus className="h-3.5 w-3.5 text-[#c9a96e]" />
              建立新資料夾並立即移入：
            </span>
            <select
              value={newParentId ?? ''}
              onChange={(e) => setNewParentId(e.target.value || null)}
              className={`max-w-[140px] truncate rounded-lg border px-2 py-0.5 text-[11px] outline-none ${
                isDark ? 'border-white/10 bg-zinc-950' : 'border-stone-300 bg-stone-50'
              }`}
            >
              <option value="">於根目錄</option>
              {treeRows.map(({ folder, depth }) => (
                <option key={folder.id} value={folder.id}>
                  {'—'.repeat(depth)} {folder.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="輸入新資料夾名稱..."
              className={`flex-1 rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#c9a96e] ${
                isDark
                  ? 'border-white/10 bg-zinc-950 text-zinc-100'
                  : 'border-stone-300 bg-stone-50 text-stone-900'
              }`}
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="inline-flex items-center gap-1 rounded-xl bg-[#c9a96e] px-3.5 py-2 text-xs font-bold text-zinc-950 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              建立並移入
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
