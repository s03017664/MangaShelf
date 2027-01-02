import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Loader2, Tag, X } from 'lucide-react';
import type { MangaBook } from '../types';
import { resolveBookPdfSource } from '../services/fileStorage';
import {
  openPdfFromSource,
  renderPageToObjectUrl,
  type PDFDocumentProxy,
} from '../services/pdfEngine';

interface GalleryLightboxProps {
  books: MangaBook[];
  initialBookId: string;
  onClose: () => void;
  onOpenInFullReader: (book: MangaBook) => void;
  onOpenQuickTag: (book: MangaBook) => void;
  onProgressChange: (bookId: string, currentPage: number) => void;
}

interface GallerySlide {
  key: string;
  book: MangaBook;
  pageNumber: number;
}

export const GalleryLightbox: React.FC<GalleryLightboxProps> = ({
  books,
  initialBookId,
  onClose,
  onOpenInFullReader,
  onOpenQuickTag,
  onProgressChange,
}) => {
  // Flatten visible masonry books into a seamless slide timeline (single-page + multi-page PDFs)
  const slides = useMemo<GallerySlide[]>(() => {
    const list: GallerySlide[] = [];
    for (const book of books) {
      if (book.missingFile) continue;
      const pages = Math.max(1, book.pageCount || 1);
      for (let p = 1; p <= pages; p++) {
        list.push({
          key: `${book.id}#${p}`,
          book,
          pageNumber: p,
        });
      }
    }
    return list;
  }, [books]);

  const initialIndex = useMemo(() => {
    const idx = slides.findIndex((s) => s.book.id === initialBookId && s.pageNumber === 1);
    return idx >= 0 ? idx : 0;
  }, [slides, initialBookId]);

  const [slideIndex, setSlideIndex] = useState(initialIndex);
  const [showToolbar, setShowToolbar] = useState(false); // Pure clean artwork by default!
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  // Smooth zoom-in entrance & pull-to-dismiss exit animation
  const [entered, setEntered] = useState(false);
  const [dismissing, setDismissing] = useState(false);

  // Brief filename micro-toast when swiping across into a new book
  const [bookToast, setBookToast] = useState<string>('');
  const lastBookIdRef = useRef<string>(slides[initialIndex]?.book.id ?? '');

  // Rendered Object URL cache state (triggers UI update when slide image arrives)
  const [urlMap, setUrlMap] = useState<Record<string, string>>({});
  const slideUrlCacheRef = useRef<Map<string, string>>(new Map());
  const pdfDocCacheRef = useRef<Map<string, PDFDocumentProxy>>(new Map());
  const pdfPromiseCacheRef = useRef<Map<string, Promise<PDFDocumentProxy | null>>>(new Map());

  // Gesture state: horizontal swipe, pull-to-dismiss, pinch-zoom & double-tap zoom
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragX, setDragX] = useState(0);
  const [dragY, setDragY] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);

  const gestureLockRef = useRef<'none' | 'horizontal' | 'dismiss'>('none');
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartZoom = useRef<number>(1);
  const touchStart = useRef<{ x: number; y: number; time: number; panX: number; panY: number } | null>(null);
  const hasDragged = useRef(false);
  const wasMultiTouch = useRef(false);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const singleTapTimer = useRef<number | null>(null);
  const mouseDownPos = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      setPan({ x: 0, y: 0 });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const currentSlide = slides[slideIndex];

  // Track book changes for subtle filename micro-toast + reading progress sync
  useEffect(() => {
    if (!currentSlide) return;
    onProgressChange(currentSlide.book.id, currentSlide.pageNumber);

    if (lastBookIdRef.current && lastBookIdRef.current !== currentSlide.book.id) {
      setBookToast(currentSlide.book.title);
      const t = window.setTimeout(() => setBookToast(''), 1600);
      lastBookIdRef.current = currentSlide.book.id;
      return () => window.clearTimeout(t);
    }
    lastBookIdRef.current = currentSlide.book.id;
  }, [currentSlide, onProgressChange]);

  // Helper to get or open a PDFDocumentProxy (deduplicated)
  const getOrOpenPdf = useCallback(async (book: MangaBook): Promise<PDFDocumentProxy | null> => {
    const existing = pdfDocCacheRef.current.get(book.id);
    if (existing) return existing;

    const inflight = pdfPromiseCacheRef.current.get(book.id);
    if (inflight) return inflight;

    const promise = (async () => {
      try {
        const source = await resolveBookPdfSource(book);
        if (!source) return null;
        const doc = await openPdfFromSource(source);
        pdfDocCacheRef.current.set(book.id, doc);
        return doc;
      } catch {
        return null;
      } finally {
        pdfPromiseCacheRef.current.delete(book.id);
      }
    })();

    pdfPromiseCacheRef.current.set(book.id, promise);
    return promise;
  }, []);

  // Preload current + ±1..2 slides AND automatically revoke Object URLs > 5 slides away
  useEffect(() => {
    if (slides.length === 0) return;

    // 1. Evict & revoke slides further than 5 away
    const keepKeys = new Set<string>();
    const keepBookIds = new Set<string>();
    const minKeep = Math.max(0, slideIndex - 5);
    const maxKeep = Math.min(slides.length - 1, slideIndex + 5);
    for (let i = minKeep; i <= maxKeep; i++) {
      keepKeys.add(slides[i].key);
      keepBookIds.add(slides[i].book.id);
    }

    let evictedAny = false;
    for (const [key, url] of slideUrlCacheRef.current.entries()) {
      if (!keepKeys.has(key)) {
        URL.revokeObjectURL(url);
        slideUrlCacheRef.current.delete(key);
        evictedAny = true;
      }
    }

    for (const [bookId, doc] of pdfDocCacheRef.current.entries()) {
      if (!keepBookIds.has(bookId)) {
        pdfDocCacheRef.current.delete(bookId);
        void doc.destroy();
      }
    }

    if (evictedAny) {
      setUrlMap(Object.fromEntries(slideUrlCacheRef.current.entries()));
    }

    // 2. Preload priority order: current, +1, -1, +2, -2
    const controller = new AbortController();
    const offsets = [0, 1, -1, 2, -2];
    const targetW = Math.min(viewport.w, 1400);
    const targetH = Math.min(viewport.h, 1800);

    void (async () => {
      for (const offset of offsets) {
        if (controller.signal.aborted) return;
        const targetIdx = slideIndex + offset;
        if (targetIdx < 0 || targetIdx >= slides.length) continue;

        const targetSlide = slides[targetIdx];
        if (slideUrlCacheRef.current.has(targetSlide.key)) continue;

        const doc = await getOrOpenPdf(targetSlide.book);
        if (!doc || controller.signal.aborted) continue;

        try {
          const res = await renderPageToObjectUrl(
            doc,
            targetSlide.pageNumber,
            targetW,
            targetH,
            controller.signal
          );
          if (controller.signal.aborted) {
            URL.revokeObjectURL(res.objectUrl);
            return;
          }
          slideUrlCacheRef.current.set(targetSlide.key, res.objectUrl);
          setUrlMap((prev) => ({ ...prev, [targetSlide.key]: res.objectUrl }));
        } catch {
          // Aborted cleanly on rapid swipes
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [slideIndex, slides, viewport.w, viewport.h, getOrOpenPdf]);

  // Full memory cleanup on lightbox close
  useEffect(() => {
    return () => {
      for (const url of slideUrlCacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      slideUrlCacheRef.current.clear();
      for (const doc of pdfDocCacheRef.current.values()) {
        void doc.destroy();
      }
      pdfDocCacheRef.current.clear();
    };
  }, []);

  const triggerClose = useCallback(() => {
    setDismissing(true);
    window.setTimeout(() => onClose(), 180);
  }, [onClose]);

  const resetZoomAndPan = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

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

  const navigateSlide = useCallback(
    (delta: 1 | -1) => {
      const next = slideIndex + delta;
      if (next < 0 || next >= slides.length) {
        setIsAnimating(true);
        setDragX(0);
        window.setTimeout(() => setIsAnimating(false), 200);
        return;
      }

      setIsAnimating(true);
      setDragX(delta > 0 ? -viewport.w * 0.9 : viewport.w * 0.9);
      window.setTimeout(() => {
        setSlideIndex(next);
        resetZoomAndPan();
        setIsAnimating(false);
        setDragX(0);
      }, 155);
    },
    [resetZoomAndPan, slideIndex, slides.length, viewport.w]
  );

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') triggerClose();
      else if (e.key === 'ArrowRight') navigateSlide(1);
      else if (e.key === 'ArrowLeft') navigateSlide(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigateSlide, triggerClose]);

  const handleDoubleTap = useCallback(
    (clientX: number, clientY: number) => {
      setIsAnimating(true);
      if (zoom > 1.05) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else {
        const nextZoom = 2.0;
        const offsetX = (viewport.w / 2 - clientX) * (nextZoom - 1);
        const offsetY = (viewport.h / 2 - clientY) * (nextZoom - 1);
        setZoom(nextZoom);
        setPan(clampPan(offsetX, offsetY, nextZoom));
      }
      window.setTimeout(() => setIsAnimating(false), 220);
    },
    [clampPan, viewport.h, viewport.w, zoom]
  );

  // Touch Gesture Handlers: Swipe + Pull-to-Dismiss + Pinch-Zoom + Double-Tap + Single-Tap UI Toggle
  const handleTouchStart = (e: React.TouchEvent) => {
    setIsAnimating(false);
    gestureLockRef.current = 'none';

    if (e.touches.length >= 2) {
      wasMultiTouch.current = true;
      hasDragged.current = true;
      if (singleTapTimer.current) {
        window.clearTimeout(singleTapTimer.current);
        singleTapTimer.current = null;
      }
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist.current = Math.hypot(dx, dy);
      pinchStartZoom.current = zoom;
      touchStart.current = null;
      return;
    }

    if (e.touches.length === 1) {
      wasMultiTouch.current = false;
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
    if (e.touches.length >= 2 && pinchStartDist.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const nextZoom = Math.min(4, Math.max(1, pinchStartZoom.current * (dist / pinchStartDist.current)));
      setZoom(nextZoom);
      setPan((prev) => clampPan(prev.x, prev.y, nextZoom));
      return;
    }

    if (e.touches.length === 1 && touchStart.current) {
      const t = e.touches[0];
      const dx = t.clientX - touchStart.current.x;
      const dy = t.clientY - touchStart.current.y;

      if (Math.hypot(dx, dy) > 8) {
        hasDragged.current = true;
      }

      if (zoom > 1.05) {
        const rawX = touchStart.current.panX + dx;
        const rawY = touchStart.current.panY + dy;
        const clamped = clampPan(rawX, rawY, zoom);
        setPan(clamped);

        const overscrollX = rawX - clamped.x;
        setDragX(Math.abs(overscrollX) > 14 ? overscrollX * 0.45 : 0);
        return;
      }

      // Lock axis once past 10px
      if (gestureLockRef.current === 'none' && Math.hypot(dx, dy) > 10) {
        if (dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.15) {
          gestureLockRef.current = 'dismiss';
        } else {
          gestureLockRef.current = 'horizontal';
        }
      }

      if (gestureLockRef.current === 'dismiss') {
        setDragY(Math.max(0, dy));
        setDragX(dx * 0.35);
      } else if (gestureLockRef.current === 'horizontal') {
        const atStart = slideIndex === 0 && dx > 0;
        const atEnd = slideIndex === slides.length - 1 && dx < 0;
        setDragX(atStart || atEnd ? dx * 0.28 : dx);
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (pinchStartDist.current) {
      pinchStartDist.current = null;
      if (zoom < 1.06) resetZoomAndPan();
      return;
    }

    const start = touchStart.current;
    touchStart.current = null;
    if (!start || wasMultiTouch.current) return;

    const changed = e.changedTouches[0];
    const dx = changed.clientX - start.x;
    const dy = changed.clientY - start.y;
    const elapsed = Math.max(1, Date.now() - start.time);
    const velX = dx / elapsed;
    const velY = dy / elapsed;

    // Pure tap -> Double-tap zoom OR Single-tap UI toggle
    if (!hasDragged.current && Math.hypot(dx, dy) <= 8 && elapsed < 350) {
      const now = Date.now();
      const last = lastTapRef.current;
      if (
        last &&
        now - last.time < 260 &&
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
          setShowToolbar((v) => !v);
          singleTapTimer.current = null;
        }, 230);
      }
      return;
    }

    // Pull-to-dismiss evaluation
    if (gestureLockRef.current === 'dismiss') {
      if (dragY > 110 || (dragY > 45 && velY > 0.45)) {
        triggerClose();
      } else {
        setIsAnimating(true);
        setDragX(0);
        setDragY(0);
        window.setTimeout(() => setIsAnimating(false), 200);
      }
      gestureLockRef.current = 'none';
      return;
    }

    // Zoomed overscroll slide switch
    if (zoom > 1.05) {
      if (Math.abs(dragX) > 65) {
        navigateSlide(dragX < 0 ? 1 : -1);
      } else {
        setIsAnimating(true);
        setDragX(0);
        window.setTimeout(() => setIsAnimating(false), 200);
      }
      return;
    }

    // Unzoomed horizontal swipe
    const passed = Math.abs(dx) > viewport.w * 0.18 || (Math.abs(dx) > 36 && Math.abs(velX) > 0.35);
    if (passed) {
      navigateSlide(dx < 0 ? 1 : -1);
    } else {
      setIsAnimating(true);
      setDragX(0);
      window.setTimeout(() => setIsAnimating(false), 200);
    }
    gestureLockRef.current = 'none';
  };

  // Desktop mouse click & double-click
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    mouseDownPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ('ontouchstart' in window && navigator.maxTouchPoints > 0) return;
    if (mouseDownPos.current) {
      if (
        Math.hypot(e.clientX - mouseDownPos.current.x, e.clientY - mouseDownPos.current.y) > 6
      ) {
        return;
      }
    }
    const now = Date.now();
    const last = lastTapRef.current;
    if (last && now - last.time < 260) {
      if (singleTapTimer.current) {
        window.clearTimeout(singleTapTimer.current);
        singleTapTimer.current = null;
      }
      lastTapRef.current = null;
      handleDoubleTap(e.clientX, e.clientY);
      return;
    }
    lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
    singleTapTimer.current = window.setTimeout(() => {
      setShowToolbar((v) => !v);
      singleTapTimer.current = null;
    }, 220);
  };

  if (!currentSlide) return null;

  const currentUrl = urlMap[currentSlide.key];
  const fallbackThumb = currentSlide.pageNumber === 1 ? currentSlide.book.coverThumb : '';
  const displaySrc = currentUrl || fallbackThumb;

  // Dynamic backdrop opacity & dismiss scale for Pull-to-Dismiss
  const dismissScale = dragY > 0 ? Math.max(0.65, 1 - dragY / 880) : 1;
  const backdropOpacity = dismissing
    ? 0
    : entered
      ? Math.max(0.15, 1 - dragY / 420)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col select-none overflow-hidden touch-none transition-colors"
      style={{
        backgroundColor: `rgba(0, 0, 0, ${backdropOpacity})`,
        transition: isAnimating || dismissing || !entered ? 'background-color 200ms ease' : 'none',
      }}
    >
      {/* Brief micro-toast when swiping into a different book */}
      {bookToast && !showToolbar && (
        <div className="pointer-events-none fixed inset-x-0 top-6 z-40 flex justify-center pt-safe">
          <span className="max-w-[80vw] truncate rounded-full bg-black/65 px-3.5 py-1.5 text-xs font-medium text-white/95 backdrop-blur-md ring-1 ring-white/15 shadow-lg">
            {bookToast}
          </span>
        </div>
      )}

      {/* Minimalist Translucent Top Bar (hidden by default; single-tap to toggle) */}
      <header
        className={`fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-b from-black/85 via-black/55 to-transparent px-3.5 pb-6 pt-safe text-white transition-all duration-200 ${
          showToolbar ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={triggerClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/12 backdrop-blur-md hover:bg-white/25"
            aria-label="關閉相簿燈箱"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{currentSlide.book.title}</h2>
            <p className="text-[11px] text-zinc-300">
              {slideIndex + 1} / {slides.length}
              {currentSlide.book.pageCount > 1
                ? ` ・ 本集第 ${currentSlide.pageNumber} / ${currentSlide.book.pageCount} 頁`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenQuickTag(currentSlide.book)}
            className="inline-flex items-center gap-1 rounded-full bg-white/12 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md hover:bg-white/25"
            title="快速加標籤"
          >
            <Tag className="h-3.5 w-3.5 text-[#e2c792]" />
            <span className="hidden sm:inline">標籤</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenInFullReader(currentSlide.book);
            }}
            className="inline-flex items-center gap-1 rounded-full bg-[#c9a96e]/90 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-[#e2c792]"
            title="切換至完整漫畫閱讀器"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">完整閱讀器</span>
          </button>
        </div>
      </header>

      {/* Main Pure Artwork Stage */}
      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden"
        onMouseDown={handleMouseDown}
        onClick={handleStageClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="flex h-full w-full items-center justify-center will-change-transform"
          style={{
            transform: `translate3d(${pan.x + dragX}px, ${pan.y + dragY}px, 0) scale(${
              dismissing ? 0.72 : entered ? zoom * dismissScale : 0.92
            })`,
            opacity: dismissing ? 0 : entered ? 1 : 0,
            transition:
              isAnimating || dismissing || !entered
                ? 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease'
                : 'none',
          }}
        >
          {displaySrc ? (
            <img
              src={displaySrc}
              alt={currentSlide.book.title}
              draggable={false}
              className="max-h-full max-w-full object-contain select-none"
            />
          ) : (
            <Loader2 className="h-7 w-7 animate-spin text-[#c9a96e]/80" />
          )}
        </div>

        {/* Subtle Desktop Left/Right Arrows (only when toolbar is visible) */}
        {showToolbar && slideIndex > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigateSlide(-1);
            }}
            className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md hover:bg-black/75"
            aria-label="上一張"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        {showToolbar && slideIndex < slides.length - 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigateSlide(1);
            }}
            className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md hover:bg-black/75"
            aria-label="下一張"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>
    </div>
  );
};
