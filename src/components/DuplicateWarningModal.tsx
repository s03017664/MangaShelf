import React, { useState } from 'react';
import { AlertTriangle, BookOpen, Copy, FastForward, RefreshCw, SkipForward, X } from 'lucide-react';
import type { DuplicateCandidate, DuplicateResolution } from '../types';
import { formatBytes } from '../utils/format';

interface DuplicateWarningModalProps {
  duplicates: DuplicateCandidate[];
  newFileCount: number;
  isDark: boolean;
  onCancel: () => void;
  onResolve: (resolutions: Record<string, DuplicateResolution>) => void;
}

export const DuplicateWarningModal: React.FC<DuplicateWarningModalProps> = ({
  duplicates,
  newFileCount,
  isDark,
  onCancel,
  onResolve,
}) => {
  const [choices, setChoices] = useState<Record<string, DuplicateResolution>>(() => {
    const initial: Record<string, DuplicateResolution> = {};
    for (const d of duplicates) {
      initial[d.id] = 'skip'; // Default: 略過重複
    }
    return initial;
  });

  const setAll = (mode: DuplicateResolution) => {
    const next: Record<string, DuplicateResolution> = {};
    for (const d of duplicates) {
      next[d.id] = mode;
    }
    setChoices(next);
  };

  const handleSkipAllAndProceed = () => {
    const skipAll: Record<string, DuplicateResolution> = {};
    for (const d of duplicates) {
      skipAll[d.id] = 'skip';
    }
    onResolve(skipAll);
  };

  const summaryCounts = Object.values(choices).reduce(
    (acc, v) => {
      acc[v]++;
      return acc;
    },
    { skip: 0, overwrite: 0, keepBoth: 0 }
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm">
      <div
        className={`flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border shadow-2xl ${
          isDark
            ? 'border-amber-500/30 bg-zinc-950 text-zinc-100'
            : 'border-amber-600/30 bg-[#fbf7f0] text-stone-900'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-start justify-between gap-3 border-b px-5 py-4 ${
            isDark ? 'border-white/10 bg-amber-500/10' : 'border-stone-200 bg-amber-100/70'
          }`}
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-zinc-950 shadow-sm">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">
                偵測到 {duplicates.length} 個重複 PDF 檔案
              </h3>
              <p className="mt-0.5 text-xs opacity-75">
                系統透過檔案大小與內容指紋（SHA-256）比對發現書庫已有相同漫畫
                {newFileCount > 0 ? `（另有 ${newFileCount} 本新書將正常匯入）` : ''}。
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 opacity-70 hover:bg-white/10 hover:opacity-100"
            aria-label="取消匯入"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Quick Global Actions */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-5 py-2.5 text-xs ${
            isDark ? 'border-white/10 bg-zinc-900/60' : 'border-stone-200 bg-white/70'
          }`}
        >
          <span className="font-semibold opacity-70">批次套用至全部重複項：</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAll('skip')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                summaryCounts.skip === duplicates.length
                  ? 'bg-amber-500 text-zinc-950'
                  : isDark
                    ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                    : 'bg-stone-200 text-stone-800 hover:bg-stone-300'
              }`}
            >
              <SkipForward className="h-3.5 w-3.5" />
              全選略過
            </button>
            <button
              type="button"
              onClick={() => setAll('overwrite')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                summaryCounts.overwrite === duplicates.length
                  ? 'bg-sky-500 text-zinc-950'
                  : isDark
                    ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                    : 'bg-stone-200 text-stone-800 hover:bg-stone-300'
              }`}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              全選覆蓋舊檔
            </button>
            <button
              type="button"
              onClick={() => setAll('keepBoth')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                summaryCounts.keepBoth === duplicates.length
                  ? 'bg-emerald-500 text-zinc-950'
                  : isDark
                    ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                    : 'bg-stone-200 text-stone-800 hover:bg-stone-300'
              }`}
            >
              <Copy className="h-3.5 w-3.5" />
              全選保留兩者
            </button>
          </div>
        </div>

        {/* Duplicate Items List */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
          {duplicates.map((item) => {
            const selected = choices[item.id] ?? 'skip';
            const renamedMatch =
              item.matchType === 'fingerprint' &&
              item.file.name.toLowerCase() !== item.existingBook.fileName.toLowerCase();

            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-3.5 ${
                  isDark ? 'border-white/10 bg-zinc-900/70' : 'border-stone-200 bg-white'
                }`}
              >
                <div className="flex gap-3">
                  {/* Existing Book Cover Thumb */}
                  <div className="h-16 w-11 shrink-0 overflow-hidden rounded-md bg-zinc-800 shadow-sm">
                    {item.existingBook.coverThumb ? (
                      <img
                        src={item.existingBook.coverThumb}
                        alt={item.existingBook.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-zinc-400">
                        <BookOpen className="h-4 w-4" />
                      </div>
                    )}
                  </div>

                  {/* Comparison Info */}
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate font-bold">{item.file.name}</span>
                      <span className="shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-500">
                        {formatBytes(item.file.size)}
                      </span>
                      {renamedMatch && (
                        <span className="shrink-0 rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-400">
                          不同檔名但內容相同
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate opacity-70">
                      書庫現有：<strong>{item.existingBook.title}</strong>（
                      {item.existingBook.fileName} ・ 第 {item.existingBook.currentPage} /{' '}
                      {item.existingBook.pageCount} 頁）
                    </p>

                    {/* Per-item 3 Options */}
                    <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => setChoices((prev) => ({ ...prev, [item.id]: 'skip' }))}
                        className={`rounded-xl px-2.5 py-1.5 text-left text-[11px] font-semibold transition ${
                          selected === 'skip'
                            ? 'bg-amber-500 text-zinc-950 shadow-xs'
                            : isDark
                              ? 'bg-zinc-800/90 text-zinc-300 hover:bg-zinc-700'
                              : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        }`}
                      >
                        略過重複（預設）
                      </button>

                      <button
                        type="button"
                        onClick={() => setChoices((prev) => ({ ...prev, [item.id]: 'overwrite' }))}
                        className={`rounded-xl px-2.5 py-1.5 text-left text-[11px] font-semibold transition ${
                          selected === 'overwrite'
                            ? 'bg-sky-500 text-zinc-950 shadow-xs'
                            : isDark
                              ? 'bg-zinc-800/90 text-zinc-300 hover:bg-zinc-700'
                              : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        }`}
                        title="保留原有分類、自訂封面與閱讀進度"
                      >
                        覆蓋舊檔（保留設定進度）
                      </button>

                      <button
                        type="button"
                        onClick={() => setChoices((prev) => ({ ...prev, [item.id]: 'keepBoth' }))}
                        className={`rounded-xl px-2.5 py-1.5 text-left text-[11px] font-semibold transition ${
                          selected === 'keepBoth'
                            ? 'bg-emerald-500 text-zinc-950 shadow-xs'
                            : isDark
                              ? 'bg-zinc-800/90 text-zinc-300 hover:bg-zinc-700'
                              : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        }`}
                      >
                        保留兩者
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3.5 pb-safe ${
            isDark ? 'border-white/10 bg-zinc-950' : 'border-stone-200 bg-[#fbf7f0]'
          }`}
        >
          <button
            type="button"
            onClick={handleSkipAllAndProceed}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
              isDark
                ? 'bg-zinc-800 text-amber-400 hover:bg-zinc-700'
                : 'bg-stone-200 text-amber-900 hover:bg-stone-300'
            }`}
          >
            <FastForward className="h-4 w-4" />
            一鍵全部略過
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl px-3.5 py-2.5 text-xs font-semibold opacity-70 hover:opacity-100"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => onResolve(choices)}
              className="rounded-xl bg-amber-500 px-5 py-2.5 text-xs sm:text-sm font-bold text-zinc-950 shadow-md shadow-amber-500/20 hover:bg-amber-400"
            >
              確認處理（略過 {summaryCounts.skip} ・ 覆蓋 {summaryCounts.overwrite} ・ 保留{' '}
              {summaryCounts.keepBoth}）
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
