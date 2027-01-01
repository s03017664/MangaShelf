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
import { resolveBookPdfSource } from '../services/fileStorage';
import {
  openPdfFromSource,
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
  maxWidth: number;
  maxHeight?: number;
  active: boolean;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = React.memo(
  ({ pdfDoc, pageNumber, maxWidth, maxHeight, active }) => {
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

      void renderPageToCanvas(pdfDoc, pageNumber, canvas, maxWidth, 2, maxHeight)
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
    }, [pdfDoc, pageNumber, maxWidth, maxHeight, active]);

    return (
      <div className="relative flex items-center justify-center">
        {rendering && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-amber-400/80" />
          </div>
        )}
        <canvas
          ref={canvasRef}
          className="block max-h-full max-w-full object-contain shadow-2xl"
        />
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
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  // Gallery-grade zoom, pan & swipe state (strict aspect ratio via uniform GPU scale)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);

  // Scrubber preview thumbnail
  const [scrubberPage, setScrubberPage] = useState<number | null>(null);
  const [scrubberThumb, setScrubberThumb] = useState<string>('');

  // Gesture refs
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartZoom = useRef<number>(1);
  const touchStart = useRef<{ x: number; y: number; time: number; panX: number; panY: number } | null>(null);
  const hasDragged = useRef(false);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const singleTapTimer = useRef<number | null>(null);

  const verticalContainerRef = useRef<HTMLDivElement | null>(null);
  const verticalPageRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      setPan({ x: 0, y: 0 });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Load PDF document
  useEffect(() => {
    let active = true;
    let instance: PDFDocumentProxy | null = null;

    void (async () => {
      try {
        const source = await resolveBookPdfSource(book);
        if (!source) {
          throw new Error('找不到本機 PDF 檔案，請回到書架重新匯入該 PDF。');
        }
        instance = await openPdfFromSource(source);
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
  }, [book.id, book.nativeFilePath]);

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
    return viewport.w >= 820 && viewport.w > viewport.h;
  }, [readerMode, doublePageMode, viewport.w, viewport.h]);

  // Compute pages displayed in current spread
  const spreadPages = useMemo(() => {
    if (!isDoublePage) return [currentPage];
    if (currentPage === 1) return [1];
    const first = currentPage % 2 === 0 ? currentPage : currentPage - 1;
    const second = first + 1 <= totalPages ? first + 1 : null;
    if (!second) return [first];
    return readerMode === 'rtl' ? [second, first] : [first, second];
  }, [isDoublePage, currentPage, totalPages, readerMode]);

  const canGoNext = useMemo(() => {
    if (isDoublePage) {
      const maxInSpread = Math.max(...spreadPages);
      return maxInSpread < totalPages;
    }
    return currentPage < totalPages;
  }, [isDoublePage, spreadPages, currentPage, totalPages]);

  const canGoPrev = currentPage > 1;

  const resetZoomAndPan = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const turnPageWithAnimation = useCallback(
    (direction: 'next' | 'prev') => {
      if (direction === 'next' && !canGoNext) {
        setIsAnimating(true);
        setSwipeOffsetX(0);
        window.setTimeout(() => setIsAnimating(false), 220);
        return;
      }
      if (direction === 'prev' && !canGoPrev) {
        setIsAnimating(true);
        setSwipeOffsetX(0);
        window.setTimeout(() => setIsAnimating(false), 220);
        return;
      }

      // Slide direction matches reading mode
      const slideOutSign =
        readerMode === 'rtl'
          ? direction === 'next'
            ? 1
            : -1
          : direction === 'next'
            ? -1
            : 1;

      setIsAnimating(true);
      setSwipeOffsetX(slideOutSign * viewport.w * 0.85);

      window.setTimeout(() => {
        setCurrentPage((prev) => {
          if (direction === 'next') {
            if (isDoublePage) {
              if (prev === 1) return Math.min(2, totalPages);
              const aligned = prev % 2 === 0 ? prev : prev - 1;
              return Math.min(aligned + 2, totalPages);
            }
            return Math.min(prev + 1, totalPages);
          } else {
            if (isDoublePage) {
              if (prev <= 2) return 1;
              const aligned = prev % 2 === 0 ? prev : prev - 1;
              return Math.max(aligned - 2, 1);
            }
            return Math.max(prev - 1, 1);
          }
        });
        resetZoomAndPan();
        setIsAnimating(false);
        setSwipeOffsetX(0);
      }, 170);
    },
    [canGoNext, canGoPrev, isDoublePage, readerMode, resetZoomAndPan, totalPages, viewport.w]
  );

  const goNext = useCallback(() => turnPageWithAnimation('next'), [turnPageWithAnimation]);
  const goPrev = useCallback(() => turnPageWithAnimation('prev'), [turnPageWithAnimation]);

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

  // Clamp pan within zoomed bounds
  const clampPan = useCallback(
    (x: number, y: number, targetZoom: number) => {
      if (targetZoom <= 1) return { x: 0, y: 0 };
      const maxX = ((targetZoom - 1) * viewport.w) / 2;
      const maxY = ((targetZoom - 1) * viewport.h) / 2;
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    [viewport.w, viewport.h]
  );

  // Double-tap zoom centered around tap point
  const handleDoubleTap = useCallback(
    (clientX: number, clientY: number) => {
      setIsAnimating(true);
      if (zoom > 1.05) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else {
        const nextZoom = 2.2;
        const offsetX = (viewport.w / 2 - clientX) * (nextZoom - 1);
        const offsetY = (viewport.h / 2 - clientY) * (nextZoom - 1);
        setZoom(nextZoom);
        setPan(clampPan(offsetX, offsetY, nextZoom));
      }
      window.setTimeout(() => setIsAnimating(false), 240);
    },
    [clampPan, viewport.h, viewport.w, zoom]
  );

  const handleSingleTapZone = useCallback(
    (clientX: number) => {
      if (readerMode === 'vertical') {
        setShowToolbar((v) => !v);
        return;
      }
      const relX = clientX / viewport.w;
      if (zoom <= 1.05 && relX < 0.28) {
        if (readerMode === 'rtl') goNext();
        else goPrev();
      } else if (zoom <= 1.05 && relX > 0.72) {
        if (readerMode === 'rtl') goPrev();
        else goNext();
      } else {
        setShowToolbar((v) => !v);
      }
    },
    [goNext, goPrev, readerMode, viewport.w, zoom]
  );

  // Gallery-grade Touch Handlers (Pinch-Zoom + Pan + Edge-Guard Swipe + Double-Tap)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (readerMode === 'vertical') return;
    setIsAnimating(false);

    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist.current = Math.hypot(dx, dy);
      pinchStartZoom.current = zoom;
      touchStart.current = null;
      hasDragged.current = true;
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      touchStart.current = {
        x: t.clientX,
        y: t.clientY,
        time: Date.now(),
        panX: pan.x,
        panY: pan.y,
      };
      hasDragged.current = false;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (readerMode === 'vertical') return;

    if (e.touches.length === 2 && pinchStartDist.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const nextZoom = Math.min(3.5, Math.max(1, pinchStartZoom.current * (dist / pinchStartDist.current)));
      setZoom(nextZoom);
      setPan((prev) => clampPan(prev.x, prev.y, nextZoom));
      return;
    }

    if (e.touches.length === 1 && touchStart.current) {
      const t = e.touches[0];
      const dx = t.clientX - touchStart.current.x;
      const dy = t.clientY - touchStart.current.y;

      if (Math.hypot(dx, dy) > 6) {
        hasDragged.current = true;
      }

      if (zoom > 1.05) {
        // Pan zoomed image; only overscroll into swipeOffsetX once hitting horizontal pan boundary
        const maxPanX = ((zoom - 1) * viewport.w) / 2;
        const rawX = touchStart.current.panX + dx;
        const rawY = touchStart.current.panY + dy;
        const clamped = clampPan(rawX, rawY, zoom);
        setPan(clamped);

        const overscrollX = rawX - clamped.x;
        if (Math.abs(overscrollX) > 12) {
          setSwipeOffsetX(overscrollX * 0.45);
        } else {
          setSwipeOffsetX(0);
        }
      } else {
        // Unzoomed gallery swipe with smooth edge damping
        const swipingTowardNext = readerMode === 'rtl' ? dx > 0 : dx < 0;
        const blockedAtEdge = swipingTowardNext ? !canGoNext : !canGoPrev;
        setSwipeOffsetX(blockedAtEdge ? dx * 0.28 : dx);
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (readerMode === 'vertical') return;

    if (pinchStartDist.current) {
      pinchStartDist.current = null;
      if (zoom < 1.06) resetZoomAndPan();
      return;
    }

    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;

    const changed = e.changedTouches[0];
    const dx = changed.clientX - start.x;
    const elapsed = Math.max(1, Date.now() - start.time);
    const velocity = dx / elapsed; // px/ms

    if (!hasDragged.current) {
      // Detect double-tap vs single-tap
      const now = Date.now();
      const last = lastTapRef.current;
      if (
        last &&
        now - last.time < 280 &&
        Math.hypot(changed.clientX - last.x, changed.clientY - last.y) < 36
      ) {
        if (singleTapTimer.current) {
          window.clearTimeout(singleTapTimer.current);
          singleTapTimer.current = null;
        }
        lastTapRef.current = null;
        handleDoubleTap(changed.clientX, changed.clientY);
      } else {
        lastTapRef.current = { time: now, x: changed.clientX, y: changed.clientY };
        singleTapTimer.current = window.setTimeout(() => {
          handleSingleTapZone(changed.clientX);
          singleTapTimer.current = null;
        }, 230);
      }
      return;
    }

    // Evaluate swipe page turn
    if (zoom > 1.05) {
      // Only trigger page turn when dragged well past zoomed image edge
      if (Math.abs(swipeOffsetX) > 65) {
        const towardNext = readerMode === 'rtl' ? swipeOffsetX > 0 : swipeOffsetX < 0;
        turnPageWithAnimation(towardNext ? 'next' : 'prev');
      } else {
        setIsAnimating(true);
        setSwipeOffsetX(0);
        window.setTimeout(() => setIsAnimating(false), 200);
      }
    } else {
      const passedThreshold =
        Math.abs(dx) > viewport.w * 0.18 || (Math.abs(dx) > 36 && Math.abs(velocity) > 0.35);
      if (passedThreshold) {
        const towardNext = readerMode === 'rtl' ? dx > 0 : dx < 0;
        turnPageWithAnimation(towardNext ? 'next' : 'prev');
      } else {
        setIsAnimating(true);
        setSwipeOffsetX(0);
        window.setTimeout(() => setIsAnimating(false), 220);
      }
    }
  };

  // Desktop mouse click & double-click fallback
  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Touch devices already handled via handleTouchEnd
    if ('ontouchstart' in window && navigator.maxTouchPoints > 0) return;
    handleSingleTapZone(e.clientX);
  };

  const handleStageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (readerMode === 'vertical') return;
    handleDoubleTap(e.clientX, e.clientY);
  };

  // Strict contain target dimensions (never distorted!)
  const pageBounds = useMemo(() => {
    if (readerMode === 'vertical') {
      return {
        maxWidth: Math.min(viewport.w - 16, 920),
        maxHeight: undefined as number | undefined,
      };
    }
    const availH = Math.max(240, viewport.h - 16);
    if (isDoublePage && spreadPages.length === 2) {
      return {
        maxWidth: Math.floor((viewport.w - 24) / 2),
        maxHeight: availH,
      };
    }
    return {
      maxWidth: Math.min(viewport.w - 12, 1100),
      maxHeight: availH,
    };
  }, [readerMode, isDoublePage, spreadPages.length, viewport.w, viewport.h]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black text-zinc-100 select-none overflow-hidden"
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
                onClick={() => {
                  resetZoomAndPan();
                  onUpdateReaderPrefs({ readerMode: m.id });
                }}
                className={`rounded-full px-2.5 py-1 transition ${
                  readerMode === m.id ? 'bg-amber-500 text-zinc-950' : 'text-zinc-300 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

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
                isDoublePage
                  ? 'bg-amber-500/25 text-amber-300 ring-1 ring-amber-400/40'
                  : 'bg-white/10 text-zinc-300'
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
        className={`flex-1 ${readerMode === 'vertical' ? 'overflow-y-auto' : 'overflow-hidden touch-none'}`}
        ref={verticalContainerRef}
        onClick={handleStageClick}
        onDoubleClick={handleStageDoubleClick}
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
                          maxWidth={pageBounds.maxWidth}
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
              /* Gallery-Grade Single / Double-Page Stage with GPU Swipe + Proportional Zoom */
              <div className="flex h-full w-full items-center justify-center overflow-hidden">
                <div
                  className="flex items-center justify-center gap-1 will-change-transform"
                  style={{
                    transform: `translate3d(${pan.x + swipeOffsetX}px, ${pan.y}px, 0) scale(${zoom})`,
                    transition: isAnimating
                      ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
                      : 'none',
                  }}
                >
                  {spreadPages.map((p) => (
                    <PdfPageCanvas
                      key={`${p}-${pageBounds.maxWidth}-${pageBounds.maxHeight}`}
                      pdfDoc={pdfDoc}
                      pageNumber={p}
                      maxWidth={pageBounds.maxWidth}
                      maxHeight={pageBounds.maxHeight}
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
        {scrubberPage !== null && (
          <div className="mb-3 flex justify-center">
            <div className="flex flex-col items-center rounded-xl border border-white/15 bg-zinc-900/95 p-2 shadow-2xl">
              <div className="h-32 w-22 overflow-hidden rounded-md bg-zinc-800">
                {scrubberThumb ? (
                  <img
                    src={scrubberThumb}
                    alt={`第 ${scrubberPage} 頁`}
                    className="h-full w-full object-contain"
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
                  resetZoomAndPan();
                  if (readerMode === 'vertical') scrollToVerticalPage(scrubberPage);
                  setScrubberPage(null);
                  setScrubberThumb('');
                }
              }}
              onTouchEnd={() => {
                if (scrubberPage !== null) {
                  setCurrentPage(scrubberPage);
                  resetZoomAndPan();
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

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-300">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = Math.max(1, Number((zoom - 0.3).toFixed(2)));
                  setZoom(next);
                  setPan((p) => clampPan(p.x, p.y, next));
                }}
                className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
                title="縮小"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={resetZoomAndPan}
                className="rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = Math.min(3.5, Number((zoom + 0.3).toFixed(2)));
                  setZoom(next);
                  setPan((p) => clampPan(p.x, p.y, next));
                }}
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
                  <BookOpen className="h-3.5 w-3.5" /> 左右滑動翻頁 ・ 雙擊/雙指等比例縮放
                </>
              )}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
