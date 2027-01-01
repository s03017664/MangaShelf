import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Loader2,
  Maximize2,
  Minimize2,
  MoveVertical,
  Sun,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { DoublePageMode, MangaBook, ReaderMode } from '../types';
import { getBookFile } from '../services/db';
import {
  openPdfFromBlob,
  releaseCanvasMemory,
  renderPageToCanvas,
  renderPageToCompressedThumb,
  type PDFDocumentProxy,
  type RenderTask,
} from '../services/pdfEngine';

interface MangaReaderProps {
  book: MangaBook;
  readerMode: ReaderMode;
  doublePageMode: DoublePageMode;
  brightness: number;
  onUpdateReaderPrefs: (prefs: {
    readerMode?: ReaderMode;
    doublePageMode?: DoublePageMode;
    brightness?: number;
  }) => void;
  onProgressChange: (bookId: string, currentPage: number) => void;
  onClose: () => void;
}

interface PdfPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  targetWidth: number;
  active: boolean;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = React.memo(
  ({ pdfDoc, pageNumber, targetWidth, active }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [rendering, setRendering] = useState(false);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (!active) {
        releaseCanvasMemory(canvas);
        return;
      }

      let cancelled = false;
      let renderTask: RenderTask | null = null;
      setRendering(true);

      void renderPageToCanvas(pdfDoc, pageNumber, canvas, targetWidth, 2)
        .then(({ task }) => {
          renderTask = task;
          return task.promise;
        })
        .catch(() => {
          // Ignore cancellations
        })
        .finally(() => {
          if (!cancelled) setRendering(false);
        });

      return () => {
        cancelled = true;
        if (renderTask) {
          try {
            renderTask.cancel();
          } catch {
            // Ignore
          }
        }
        releaseCanvasMemory(canvas);
      };
    }, [pdfDoc, pageNumber, targetWidth, active]);

    return (
      <div className="relative flex min-h-[260px] items-center justify-center">
        {rendering && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-amber-400/80" />
          </div>
        )}
        <canvas ref={canvasRef} className="block max-w-full shadow-2xl" />
      </div>
    );
  }
);

export const MangaReader: React.FC<MangaReaderProps> = ({
  book,
  readerMode,
  doublePageMode,
  brightness,
  onUpdateReaderPrefs,
  onProgressChange,
  onClose,
}) => {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [currentPage, setCurrentPage] = useState(Math.max(1, book.currentPage || 1));
  const [showToolbar, setShowToolbar] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  // Scrubber preview thumbnail
  const [scrubberPage, setScrubberPage] = useState<number | null>(null);
  const [scrubberThumb, setScrubberThumb] = useState<string>('');

  // Pinch zoom state
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartZoom = useRef<number>(1);
  const verticalContainerRef = useRef<HTMLDivElement | null>(null);
  const verticalPageRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Load PDF document
  useEffect(() => {
    let active = true;
    let instance: PDFDocumentProxy | null = null;

    void (async () => {
      try {
        const blob = await getBookFile(book.id);
        if (!blob) {
          throw new Error('找不到本機 PDF 檔案，請回到書架重新匯入該 PDF。');
        }
        instance = await openPdfFromBlob(blob);
        if (active) {
          setPdfDoc(instance);
          setCurrentPage((prev) => Math.min(Math.max(1, prev), instance!.numPages));
          setLoading(false);
        } else {
          await instance.destroy();
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : '無法開啟此 PDF 漫畫');
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
      if (instance) {
        void instance.destroy();
      }
    };
  }, [book.id]);

  // Save reading progress immediately whenever currentPage changes
  useEffect(() => {
    if (!pdfDoc) return;
    onProgressChange(book.id, currentPage);
  }, [book.id, currentPage, pdfDoc, onProgressChange]);

  const totalPages = pdfDoc?.numPages || book.pageCount || 1;

  // Determine whether double-page spread is active
  const isDoublePage = useMemo(() => {
    if (readerMode === 'vertical') return false;
    if (doublePageMode === 'on') return true;
    if (doublePageMode === 'off') return false;
    // Auto: landscape tablet / unfolded foldable
    return viewport.w >= 820 && viewport.w > viewport.h;
  }, [readerMode, doublePageMode, viewport.w, viewport.h]);

  // Compute pages displayed in current spread (page 1 cover stays single in double-page mode)
  const spreadPages = useMemo(() => {
    if (!isDoublePage) return [currentPage];
    if (currentPage === 1) return [1];
    const first = currentPage % 2 === 0 ? currentPage : currentPage - 1;
    const second = first + 1 <= totalPages ? first + 1 : null;
    if (!second) return [first];
    return readerMode === 'rtl' ? [second, first] : [first, second];
  }, [isDoublePage, currentPage, totalPages, readerMode]);

  const stepAmount = isDoublePage && currentPage > 1 ? 2 : 1;

  const goNext = useCallback(() => {
    setCurrentPage((prev) => {
      if (isDoublePage) {
        if (prev === 1) return Math.min(2, totalPages);
        const aligned = prev % 2 === 0 ? prev : prev - 1;
        return Math.min(aligned + 2, totalPages);
      }
      return Math.min(prev + 1, totalPages);
    });
  }, [isDoublePage, totalPages]);

  const goPrev = useCallback(() => {
    setCurrentPage((prev) => {
      if (isDoublePage) {
        if (prev <= 2) return 1;
        const aligned = prev % 2 === 0 ? prev : prev - 1;
        return Math.max(aligned - 2, 1);
      }
      return Math.max(prev - 1, 1);
    });
  }, [isDoublePage]);

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (readerMode === 'vertical') return;
      if (e.key === 'ArrowLeft') {
        if (readerMode === 'rtl') goNext();
        else goPrev();
      } else if (e.key === 'ArrowRight') {
        if (readerMode === 'rtl') goPrev();
        else goNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNext, goPrev, onClose, readerMode]);

  // Scrubber live thumbnail preview
  useEffect(() => {
    if (!pdfDoc || scrubberPage === null) return;
    let cancelled = false;
    const t = window.setTimeout(() => {
      void renderPageToCompressedThumb(pdfDoc, scrubberPage, 160, 0.65).then((url) => {
        if (!cancelled) setScrubberThumb(url);
      });
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [pdfDoc, scrubberPage]);

  // Scroll to target page when entering vertical mode or jumping via scrubber
  const scrollToVerticalPage = useCallback((pageNum: number) => {
    const el = verticalPageRefs.current.get(pageNum);
    if (el) {
      el.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'start' });
    }
  }, []);

  useEffect(() => {
    if (readerMode === 'vertical' && pdfDoc) {
      const t = window.setTimeout(() => scrollToVerticalPage(currentPage), 60);
      return () => window.clearTimeout(t);
    }
  }, [readerMode, pdfDoc]);

  // Track visible page in vertical scroll mode
  useEffect(() => {
    if (readerMode !== 'vertical' || !pdfDoc || !verticalContainerRef.current) return;
    const root = verticalContainerRef.current;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestPage = currentPage;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const p = Number((entry.target as HTMLElement).dataset.page);
            if (p) {
              bestRatio = entry.intersectionRatio;
              bestPage = p;
            }
          }
        }
        if (bestRatio > 0 && bestPage !== currentPage) {
          setCurrentPage(bestPage);
        }
      },
      { root, threshold: [0.25, 0.55] }
    );

    verticalPageRefs.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [readerMode, pdfDoc, totalPages]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // iOS Safari PWA is already standalone fullscreen
    }
  };

  // Tap zone handler (left 30% / center 40% / right 30%)
  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (readerMode === 'vertical') {
      setShowToolbar((v) => !v);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    if (relX < 0.3) {
      if (readerMode === 'rtl') goNext();
      else goPrev();
    } else if (relX > 0.7) {
      if (readerMode === 'rtl') goPrev();
      else goNext();
    } else {
      setShowToolbar((v) => !v);
    }
  };

  // Two-finger pinch zoom handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist.current = Math.hypot(dx, dy);
      pinchStartZoom.current = zoom;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDist.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const nextZoom = Math.min(3, Math.max(1, pinchStartZoom.current * (dist / pinchStartDist.current)));
      setZoom(Number(nextZoom.toFixed(2)));
    }
  };

  const handleTouchEnd = () => {
    pinchStartDist.current = null;
  };

  const targetPageWidth = useMemo(() => {
    const padding = 24;
    if (readerMode === 'vertical') {
      return Math.min(viewport.w - padding, 920) * zoom;
    }
    if (isDoublePage && spreadPages.length === 2) {
      return Math.floor(((viewport.w - 36) / 2) * zoom);
    }
    return Math.min(viewport.w - padding, 960) * zoom;
  }, [readerMode, isDoublePage, spreadPages.length, viewport.w, zoom]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black text-zinc-100 select-none"
      style={{ filter: `brightness(${brightness})` }}
    >
      {/* Top Immersive Toolbar */}
      <header
        className={`fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-b from-black/90 via-black/75 to-transparent px-3 pb-5 pt-safe transition-all duration-200 ${
          showToolbar ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
            aria-label="返回書架"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold">{book.title}</h2>
            <p className="text-[11px] text-zinc-400">
              第 {currentPage} / {totalPages} 頁
              {isDoublePage ? ' ・ 雙頁跨頁' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Mode Switcher */}
          <div className="flex items-center rounded-full bg-white/10 p-0.5 text-[11px] font-semibold">
            {(
              [
                { id: 'rtl', label: '日漫右→左' },
                { id: 'ltr', label: '左→右' },
                { id: 'vertical', label: '長捲動' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdateReaderPrefs({ readerMode: m.id })}
                className={`rounded-full px-2.5 py-1 transition ${
                  readerMode === m.id ? 'bg-amber-500 text-zinc-950' : 'text-zinc-300 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Double Page Toggle */}
          {readerMode !== 'vertical' && (
            <button
              type="button"
              onClick={() => {
                const next: DoublePageMode =
                  doublePageMode === 'auto' ? 'on' : doublePageMode === 'on' ? 'off' : 'auto';
                onUpdateReaderPrefs({ doublePageMode: next });
              }}
              title={`雙頁併排：${
                doublePageMode === 'auto' ? '自動' : doublePageMode === 'on' ? '強制開啟' : '關閉'
              }`}
              className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold ${
                isDoublePage ? 'bg-amber-500/25 text-amber-300 ring-1 ring-amber-400/40' : 'bg-white/10 text-zinc-300'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {doublePageMode === 'auto' ? '雙頁:自動' : doublePageMode === 'on' ? '雙頁:開' : '雙頁:關'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
            title="全螢幕"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Reader Stage */}
      <main
        className="flex-1 overflow-auto"
        ref={verticalContainerRef}
        onClick={handleStageClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {loading && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
            <p className="text-sm">正在載入漫畫頁面...</p>
          </div>
        )}

        {error && (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <p className="rounded-xl bg-rose-500/15 px-4 py-3 text-sm text-rose-400">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950"
            >
              返回書架
            </button>
          </div>
        )}

        {pdfDoc && !loading && !error && (
          <>
            {readerMode === 'vertical' ? (
              /* Vertical Continuous Scroll with ±2 Page Memory Window */
              <div className="mx-auto flex flex-col items-center gap-2 py-14 px-2">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                  const withinWindow = Math.abs(pageNum - currentPage) <= 2;
                  return (
                    <div
                      key={pageNum}
                      data-page={pageNum}
                      ref={(el) => {
                        if (el) verticalPageRefs.current.set(pageNum, el);
                        else verticalPageRefs.current.delete(pageNum);
                      }}
                      className="flex w-full justify-center"
                      style={{ minHeight: withinWindow ? undefined : '72vh' }}
                    >
                      {withinWindow ? (
                        <PdfPageCanvas
                          pdfDoc={pdfDoc}
                          pageNumber={pageNum}
                          targetWidth={targetPageWidth}
                          active={true}
                        />
                      ) : (
                        <div className="flex h-[70vh] w-full max-w-xl items-center justify-center rounded-lg bg-zinc-950 text-xs text-zinc-600">
                          第 {pageNum} 頁（延遲載入中）
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Single or Double-Page Spread Mode */
              <div className="flex min-h-full w-full items-center justify-center p-2">
                <div className="flex items-center justify-center gap-1">
                  {spreadPages.map((p) => (
                    <PdfPageCanvas
                      key={`${p}-${Math.round(targetPageWidth)}`}
                      pdfDoc={pdfDoc}
                      pageNumber={p}
                      targetWidth={targetPageWidth}
                      active={true}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Bottom Scrubber, Zoom & Brightness Bar */}
      <footer
        className={`fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/95 via-black/85 to-transparent px-4 pt-6 pb-safe transition-all duration-200 ${
          showToolbar ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        {/* Live Scrubber Thumbnail Bubble */}
        {scrubberPage !== null && (
          <div className="mb-3 flex justify-center">
            <div className="flex flex-col items-center rounded-xl border border-white/15 bg-zinc-900/95 p-2 shadow-2xl">
              <div className="h-32 w-22 overflow-hidden rounded-md bg-zinc-800">
                {scrubberThumb ? (
                  <img
                    src={scrubberThumb}
                    alt={`第 ${scrubberPage} 頁`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                  </div>
                )}
              </div>
              <span className="mt-1 text-xs font-bold text-amber-400">
                第 {scrubberPage} / {totalPages} 頁
              </span>
            </div>
          </div>
        )}

        {/* Page Scrubber Slider */}
        <div className="mx-auto max-w-2xl">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={readerMode === 'rtl' ? goNext : goPrev}
              className="rounded-full bg-white/10 p-1.5 hover:bg-white/20"
              aria-label="上一動作"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <input
              type="range"
              min={1}
              max={totalPages}
              value={scrubberPage ?? currentPage}
              onChange={(e) => setScrubberPage(Number(e.target.value))}
              onPointerUp={() => {
                if (scrubberPage !== null) {
                  setCurrentPage(scrubberPage);
                  if (readerMode === 'vertical') scrollToVerticalPage(scrubberPage);
                  setScrubberPage(null);
                  setScrubberThumb('');
                }
              }}
              onTouchEnd={() => {
                if (scrubberPage !== null) {
                  setCurrentPage(scrubberPage);
                  if (readerMode === 'vertical') scrollToVerticalPage(scrubberPage);
                  setScrubberPage(null);
                  setScrubberThumb('');
                }
              }}
              className={`h-1.5 flex-1 cursor-pointer accent-amber-500 ${
                readerMode === 'rtl' ? 'rotate-180' : ''
              }`}
            />

            <button
              type="button"
              onClick={readerMode === 'rtl' ? goPrev : goNext}
              className="rounded-full bg-white/10 p-1.5 hover:bg-white/20"
              aria-label="下一動作"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Secondary controls: Zoom & Brightness */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-300">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
                title="縮小"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
                title="放大"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Sun className="h-3.5 w-3.5 text-amber-400" />
              <input
                type="range"
                min={0.5}
                max={1.2}
                step={0.05}
                value={brightness}
                onChange={(e) => onUpdateReaderPrefs({ brightness: Number(e.target.value) })}
                className="w-24 accent-amber-500"
                aria-label="螢幕亮度"
              />
            </div>

            <div className="hidden sm:flex items-center gap-1 text-[11px] text-zinc-400">
              {readerMode === 'vertical' ? (
                <>
                  <MoveVertical className="h-3.5 w-3.5" /> 連續捲動
                </>
              ) : (
                <>
                  <BookOpen className="h-3.5 w-3.5" /> 點擊左右邊緣翻頁（每次 {stepAmount} 頁）
                </>
              )}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
