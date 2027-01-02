import React, { useRef, useState } from 'react';
import { AlertTriangle, BookOpen, Check, ImagePlus, LayoutDashboard, Lock, RotateCcw, Trash2, X } from 'lucide-react';
import type { FolderAccentColor, FolderIconId, FolderViewMode, MangaBook, MangaFolder } from '../types';
import { FOLDER_ACCENTS, FOLDER_ICONS } from '../constants/folders';
import { FolderIcon } from './FolderIcon';

interface FolderEditorModalProps {
  mode: 'create' | 'edit';
  parentFolderName: string;
  defaultViewMode?: FolderViewMode;
  defaultLocked?: boolean;
  folder?: MangaFolder;
  booksInFolder?: MangaBook[];
  isDark: boolean;
  onClose: () => void;
  onSave: (data: {
    name: string;
    accentColor: FolderAccentColor;
    icon: FolderIconId;
    viewMode: FolderViewMode;
    isLocked: boolean;
    coverBookId: string | null;
    customCover: string | null;
  }) => Promise<void>;
  onDeleteKeepBooks?: (folderId: string) => Promise<void>;
  onDeleteAll?: (folderId: string) => Promise<void>;
}

export const FolderEditorModal: React.FC<FolderEditorModalProps> = ({
  mode,
  parentFolderName,
  defaultViewMode = 'bookshelf',
  defaultLocked = false,
  folder,
  booksInFolder = [],
  isDark,
  onClose,
  onSave,
  onDeleteKeepBooks,
  onDeleteAll,
}) => {
  const [name, setName] = useState(folder?.name ?? '');
  const [accentColor, setAccentColor] = useState<FolderAccentColor>(
    folder?.accentColor ?? 'champagne'
  );
  const [icon, setIcon] = useState<FolderIconId>(folder?.icon ?? 'book-open');
  const [viewMode, setViewMode] = useState<FolderViewMode>(folder?.viewMode ?? defaultViewMode);
  const [isLocked, setIsLocked] = useState<boolean>(folder?.isLocked ?? defaultLocked);
  const [coverBookId, setCoverBookId] = useState<string | null>(folder?.coverBookId ?? null);
  const [customCover, setCustomCover] = useState<string | null>(folder?.customCover ?? null);

  const [showDeleteOptions, setShowDeleteOptions] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadCustomCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const maxW = 540;
      const scale = Math.min(1, maxW / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(img.width * scale));
      canvas.height = Math.max(1, Math.floor(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setCustomCover(canvas.toDataURL('image/jpeg', 0.82));
        setCoverBookId(null);
      }
      canvas.width = 0;
      canvas.height = 0;
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    await onSave({
      name: trimmed,
      accentColor,
      icon,
      viewMode,
      isLocked,
      coverBookId,
      customCover,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border shadow-2xl ${
          isDark
            ? 'border-white/10 bg-[#141418] text-zinc-100'
            : 'border-stone-300 bg-[#faf6ef] text-stone-900'
        }`}
      >
        <div
          className={`flex items-center justify-between border-b px-5 py-4 ${
            isDark ? 'border-white/10' : 'border-stone-200'
          }`}
        >
          <div>
            <h3 className="text-base font-bold">
              {mode === 'create' ? '新建典藏資料夾' : '編輯典藏資料夾'}
            </h3>
            <p className="text-[11px] opacity-60">位置：{parentFolderName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:bg-white/10 hover:opacity-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5 pb-safe">
          {/* Folder Name */}
          <div>
            <label className="block text-xs font-semibold opacity-75">資料夾名稱</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：漫畫、AI 圖、短篇集..."
              autoFocus
              className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:border-[#c9a96e] ${
                isDark
                  ? 'border-white/10 bg-zinc-900 text-zinc-100'
                  : 'border-stone-300 bg-white text-stone-900'
              }`}
            />
          </div>

          {/* Independent Folder Lock Toggle */}
          <div
            className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
              isDark ? 'border-white/10 bg-zinc-900/70' : 'border-stone-200 bg-white'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Lock className="h-4 w-4 text-[#c9a96e]" />
              <div>
                <p className="text-xs font-bold">資料夾獨立上鎖（防劇透封面）</p>
                <p className="text-[10px] opacity-60">
                  隱藏首頁縮圖並於進入前要求指紋／PIN 驗證
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsLocked((v) => !v)}
              className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                isLocked
                  ? 'bg-[#c9a96e] text-zinc-950'
                  : isDark
                    ? 'bg-zinc-800 text-zinc-400'
                    : 'bg-stone-200 text-stone-600'
              }`}
            >
              {isLocked ? '已上鎖' : '未上鎖'}
            </button>
          </div>

          {/* Per-Folder View Mode Selector */}
          <div>
            <label className="block text-xs font-semibold opacity-75">資料夾專屬檢視模式</label>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setViewMode('bookshelf')}
                className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                  viewMode === 'bookshelf'
                    ? 'border-[#c9a96e] bg-[#c9a96e]/15 ring-1 ring-[#c9a96e]/40'
                    : isDark
                      ? 'border-white/10 bg-zinc-900/70'
                      : 'border-stone-200 bg-white'
                }`}
              >
                <BookOpen className="h-4 w-4 shrink-0 text-[#c9a96e]" />
                <div>
                  <p className="text-xs font-bold">質感書架</p>
                  <p className="text-[10px] opacity-60">適合漫畫與書籍</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('masonry')}
                className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                  viewMode === 'masonry'
                    ? 'border-[#c9a96e] bg-[#c9a96e]/15 ring-1 ring-[#c9a96e]/40'
                    : isDark
                      ? 'border-white/10 bg-zinc-900/70'
                      : 'border-stone-200 bg-white'
                }`}
              >
                <LayoutDashboard className="h-4 w-4 shrink-0 text-[#c9a96e]" />
                <div>
                  <p className="text-xs font-bold">無邊框瀑布流</p>
                  <p className="text-[10px] opacity-60">適合 AI 圖與畫集</p>
                </div>
              </button>
            </div>
          </div>

          {/* Morandi Accent Color */}
          <div>
            <label className="block text-xs font-semibold opacity-75">莫蘭迪典雅主題色</label>
            <div className="mt-2 flex flex-wrap gap-2.5">
              {FOLDER_ACCENTS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setAccentColor(c.id)}
                  title={c.label}
                  className={`flex h-7 w-7 items-center justify-center rounded-full ${c.swatch} transition ${
                    accentColor === c.id
                      ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-zinc-900'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  {accentColor === c.id && <Check className="h-3.5 w-3.5 text-white stroke-[3]" />}
                </button>
              ))}
            </div>
          </div>

          {/* Icon Picker */}
          <div>
            <label className="block text-xs font-semibold opacity-75">典藏圖示</label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {FOLDER_ICONS.map((ic) => (
                <button
                  key={ic.id}
                  type="button"
                  onClick={() => setIcon(ic.id)}
                  title={ic.label}
                  className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                    icon === ic.id
                      ? 'bg-[#c9a96e] text-zinc-950 shadow-sm'
                      : isDark
                        ? 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                        : 'bg-stone-200 text-stone-700 hover:bg-stone-300'
                  }`}
                >
                  <FolderIcon icon={ic.id} className="h-4 w-4" />
                </button>
              ))}
            </div>
          </div>

          {/* Custom Cover Options (Edit mode) */}
          {mode === 'edit' && (
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold opacity-75">資料夾封面樣式</label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#c9a96e]/15 px-2.5 py-1 text-[11px] font-semibold text-[#c9a96e] hover:bg-[#c9a96e]/25"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    自訂圖片
                  </button>
                  {(customCover || coverBookId) && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomCover(null);
                        setCoverBookId(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] opacity-80 hover:opacity-100"
                    >
                      <RotateCcw className="h-3 w-3" />
                      恢復自動疊層
                    </button>
                  )}
                </div>
              </div>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadCustomCover}
                className="hidden"
              />

              {customCover && (
                <div className="mt-2 h-24 w-36 overflow-hidden rounded-xl border border-white/15">
                  <img src={customCover} alt="自訂封面" className="h-full w-full object-cover" />
                </div>
              )}

              {booksInFolder.length > 0 && (
                <div className="mt-2">
                  <p className="mb-1.5 text-[11px] opacity-55">或點選資料夾內書籍作為專屬封面：</p>
                  <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                    {booksInFolder
                      .filter((b) => b.coverThumb)
                      .slice(0, 12)
                      .map((b) => {
                        const selected = coverBookId === b.id && !customCover;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              setCoverBookId(b.id);
                              setCustomCover(null);
                            }}
                            className={`relative h-16 w-11 shrink-0 overflow-hidden rounded-md transition ${
                              selected ? 'ring-2 ring-[#c9a96e]' : 'opacity-75 hover:opacity-100'
                            }`}
                          >
                            <img
                              src={b.coverThumb}
                              alt={b.title}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Save Button */}
          <button
            type="submit"
            disabled={!name.trim()}
            className="w-full rounded-xl bg-[#c9a96e] py-2.5 text-sm font-bold text-zinc-950 shadow-md transition hover:bg-[#d8bc84] disabled:opacity-40"
          >
            {mode === 'create' ? '建立資料夾' : '儲存變更'}
          </button>

          {/* Safe Delete Section (Edit mode only) */}
          {mode === 'edit' && folder && onDeleteKeepBooks && onDeleteAll && (
            <div
              className={`border-t pt-4 ${isDark ? 'border-white/10' : 'border-stone-200'}`}
            >
              {!showDeleteOptions ? (
                <button
                  type="button"
                  onClick={() => setShowDeleteOptions(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-400 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  刪除此資料夾...
                </button>
              ) : (
                <div className="space-y-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-rose-400">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>請選擇資料夾刪除方式：</span>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteKeepBooks(folder.id);
                      onClose();
                    }}
                    className={`w-full rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                      isDark
                        ? 'bg-zinc-900 text-zinc-100 hover:bg-zinc-800'
                        : 'bg-white text-stone-900 hover:bg-stone-100'
                    }`}
                  >
                    僅刪除資料夾（安全）
                    <span className="block text-[10px] font-normal opacity-65">
                      內部書籍與子資料夾將安全移回上層／未整理區，絕不刪除檔案
                    </span>
                  </button>

                  {!confirmDeleteAll ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAll(true)}
                      className="w-full rounded-xl bg-rose-500/20 px-3 py-2 text-left text-xs font-semibold text-rose-400 hover:bg-rose-500/30"
                    >
                      連同內部所有子資料夾與檔案一併刪除
                      <span className="block text-[10px] font-normal opacity-80">
                        此操作將永久移除本資料夾內的所有 PDF 檔案
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteAll(folder.id);
                        onClose();
                      }}
                      className="w-full rounded-xl bg-rose-600 px-3 py-2 text-center text-xs font-bold text-white hover:bg-rose-500"
                    >
                      確認永久刪除資料夾及內部所有 PDF 檔案
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
