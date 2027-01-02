import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, RotateCcw, X } from 'lucide-react';
import type { MangaBook } from '../types';
import { resolveBookPdfSource } from '../services/fileStorage';
import {
  openPdfFromSource,
  renderPageToCompressedThumb,
  renderPageToCompressedThumbWithMeta,
  type PDFDocumentProxy,
} from '../services/pdfEngine';

interface CoverPickerModalProps {
  book: MangaBook;
  isDark: boolean;
  onClose: () => void;
  onSelectCover: (
    pageNumber: number,
    coverThumb: string,
    coverWidth: number,
    coverHeight: number
  ) => Promise<void>;
}

interface LazyThumbTileProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  isSelected: boolean;
  isDark: boolean;
  onSelect: (page: number) => void;
}

const LazyThumbTile: React.FC<LazyThumbTileProps> = ({
  pdfDoc,
  pageNumber,
  isSelected,
  isDark,
  onSelect,
}) => {
  const tileRef = useRef<HTMLButtonElement | null>(null);
  const [thumbUrl, setThumbUrl] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const el = tileRef.current;
    if (!el) return;
    let cancelled = false;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting) {
          setLoading(true);
          void renderPageToCompressedThumb(pdfDoc, pageNumber, 220, 0.72)
            .then((url) => {
              if (!cancelled) {
                setThumbUrl(url);
                setLoading(false);
              }
            })
            .catch(() => {
              if (!cancelled) setLoading(false);
            });
        } else {
          // Release thumbnail URL reference when scrolled far out of view
          setThumbUrl('');
        }
      },
      { rootMargin: '240px 0px' }
    );

    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [pdfDoc, pageNumber]);

  return (
    <button
      ref={tileRef}
      type="button"
      onClick={() => onSelect(pageNumber)}
      className={`group relative aspect-[2/3] w-full overflow-hidden rounded-lg border text-left transition ${
        isSelected
          ? 'border-amber-400 ring-2 ring-amber-400/70'
          : isDark
            ? 'border-white/10 bg-zinc-900 hover:border-amber-400/60'
            : 'border-stone-300 bg-stone-200/70 hover:border-amber-600/60'
      }`}
    >
      {thumbUrl ? (
        <img
          src={thumbUrl}
          alt={`第 ${pageNumber} 頁`}
          className="h-full w-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-xs opacity-60">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : `P.${pageNumber}`}
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 to-transparent px-2 py-1 text-[11px] font-medium text-white">
        <span>第 {pageNumber} 頁</span>
        {isSelected && (
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-zinc-950">
            <Check className="h-3 w-3 stroke-[3]" />
          </span>
        )}
      </div>
    </button>
  );
};

export const CoverPickerModal: React.FC<CoverPickerModalProps> = ({
  book,
  isDark,
  onClose,
  onSelectCover,
}) => {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [savingPage, setSavingPage] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let docInstance: PDFDocumentProxy | null = null;

    void (async () => {
      try {
        const source = await resolveBookPdfSource(book);
        if (!source) {
          throw new Error('找不到本機 PDF 檔案，請先重新匯入該 PDF');
        }
        docInstance = await openPdfFromSource(source);
        if (active) {
          setPdfDoc(docInstance);
          setLoadingDoc(false);
        } else {
          await docInstance.destroy();
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : '無法開啟 PDF');
          setLoadingDoc(false);
        }
      }
    })();

    return () => {
      active = false;
      if (docInstance) {
        void docInstance.destroy();
      }
    };
  }, [book.id, book.nativeFilePath]);

  const handlePick = async (pageNum: number) => {
    if (!pdfDoc || savingPage !== null) return;
    setSavingPage(pageNum);
    try {
      const { dataUrl, width, height } = await renderPageToCompressedThumbWithMeta(
        pdfDoc,
        pageNum,
        420,
        0.8
      );
      await onSelectCover(pageNum, dataUrl, width, height);
      onClose();
    } catch {
      setError('更新封面失敗，請重試');
      setSavingPage(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-sm">
      <div
        className={`flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${
          isDark
            ? 'border-white/10 bg-zinc-950 text-zinc-100'
            : 'border-stone-300 bg-[#fbf7f0] text-stone-900'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between border-b px-4 py-3.5 ${
            isDark ? 'border-white/10' : 'border-stone-200'
          }`}
        >
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold">更換封面 — {book.title}</h3>
            <p className="text-xs opacity-65">
              點選任意頁面設為專屬封面（目前使用第 {book.coverPage} 頁，共 {book.pageCount} 頁）
            </p>
          </div>
          <div className="flex items-center gap-2">
            {pdfDoc && book.coverPage !== 1 && (
              <button
                type="button"
                disabled={savingPage !== null}
                onClick={() => handlePick(1)}
                className="flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-500 hover:bg-amber-500/25"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                恢復第 1 頁
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 opacity-70 hover:bg-white/10 hover:opacity-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {loadingDoc && (
            <div className="flex flex-col items-center justify-center py-16 opacity-70">
              <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
              <p className="mt-3 text-sm">正在載入 PDF 頁面縮圖...</p>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-500/15 p-4 text-center text-sm text-rose-400">
              {error}
            </div>
          )}

          {pdfDoc && !loadingDoc && (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
              {Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1).map((pageNum) => (
                <LazyThumbTile
                  key={pageNum}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNum}
                  isSelected={pageNum === book.coverPage}
                  isDark={isDark}
                  onSelect={handlePick}
                />
              ))}
            </div>
          )}
        </div>

        {savingPage !== null && (
          <div className="flex items-center justify-center gap-2 border-t border-amber-500/20 bg-amber-500/10 py-2.5 text-xs font-medium text-amber-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            正在壓縮並儲存第 {savingPage} 頁為封面...
          </div>
        )}
      </div>
    </div>
  );
};
