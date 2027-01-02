import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { PdfSource } from './fileStorage';

// Bundle worker locally for 100% offline PWA & Android WebView compatibility
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export type { PDFDocumentProxy, RenderTask };

// Hard pixel caps to prevent mobile/tablet GPU canvas eviction (black screen) on high-DPI scans
const MAX_RENDER_PIXEL_WIDTH = 2048;
const MAX_RENDER_PIXEL_HEIGHT = 3200;
const MAX_DPR = 2;

export async function openPdfFromBlob(blob: Blob): Promise<PDFDocumentProxy> {
  const data = await blob.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(data),
    useSystemFonts: true,
    isEvalSupported: false,
  });
  return loadingTask.promise;
}

/**
 * Opens a PDF from either a local Capacitor file URL (streaming/chunked via
 * `Capacitor.convertFileSrc` on Android Native) or a Blob (IndexedDB on iPad/Web PWA).
 */
export async function openPdfFromSource(source: PdfSource): Promise<PDFDocumentProxy> {
  if (source.type === 'url') {
    const loadingTask = pdfjsLib.getDocument({
      url: source.url,
      rangeChunkSize: 65536,
      disableAutoFetch: true,
      disableStream: false,
      useSystemFonts: true,
      isEvalSupported: false,
    });
    return loadingTask.promise;
  }
  return openPdfFromBlob(source.blob);
}

let supportsWebP: boolean | null = null;
function checkWebPSupport(): boolean {
  if (supportsWebP !== null) return supportsWebP;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    supportsWebP = c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    supportsWebP = false;
  }
  return supportsWebP;
}

/**
 * Renders a single PDF page to a compressed WebP/JPEG data URL and immediately
 * frees the offscreen canvas memory (critical for iPad / mobile RAM limits).
 */
export async function renderPageToCompressedThumbWithMeta(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  maxWidth = 380,
  quality = 0.8
): Promise<{ dataUrl: string; width: number; height: number }> {
  const safePage = Math.min(Math.max(1, pageNumber), pdfDoc.numPages);
  const page = await pdfDoc.getPage(safePage);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(maxWidth / baseViewport.width, 1.5);
  const viewport = page.getViewport({ scale });

  const width = Math.max(1, Math.floor(viewport.width));
  const height = Math.max(1, Math.floor(viewport.height));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    page.cleanup();
    return { dataUrl: '', width, height };
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  try {
    await page.render({ canvasContext: ctx, viewport }).promise;
    const mime = checkWebPSupport() ? 'image/webp' : 'image/jpeg';
    return { dataUrl: canvas.toDataURL(mime, quality), width, height };
  } finally {
    page.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function renderPageToCompressedThumb(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  maxWidth = 360,
  quality = 0.78
): Promise<string> {
  const res = await renderPageToCompressedThumbWithMeta(pdfDoc, pageNumber, maxWidth, quality);
  return res.dataUrl;
}

export async function extractPdfMetaAndCover(
  file: Blob,
  coverPage = 1
): Promise<{ pageCount: number; coverThumb: string; coverWidth: number; coverHeight: number }> {
  const pdfDoc = await openPdfFromBlob(file);
  try {
    const pageCount = pdfDoc.numPages;
    const targetCover = Math.min(Math.max(1, coverPage), pageCount);
    const { dataUrl, width, height } = await renderPageToCompressedThumbWithMeta(
      pdfDoc,
      targetCover,
      420,
      0.8
    );
    return { pageCount, coverThumb: dataUrl, coverWidth: width, coverHeight: height };
  } finally {
    await pdfDoc.destroy();
  }
}

/**
 * Reads page aspect ratio (height / width) without rendering pixel data.
 */
export async function getPageAspectRatio(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number
): Promise<number> {
  const safePage = Math.min(Math.max(1, pageNumber), pdfDoc.numPages);
  const page = await pdfDoc.getPage(safePage);
  const vp = page.getViewport({ scale: 1 });
  page.cleanup();
  return vp.width > 0 ? vp.height / vp.width : 1.42;
}

/**
 * Simple concurrency limiter (max 2 simultaneous PDF page renders) so high-DPI
 * 50MB+ PDFs never thrash GPU/RAM or fight over worker threads during fast scrolling.
 */
class RenderSemaphore {
  private active = 0;
  private queue: Array<() => void> = [];
  constructor(private readonly maxConcurrent: number) {}

  async acquire(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (this.active < this.maxConcurrent) {
      this.active++;
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        const idx = this.queue.indexOf(grant);
        if (idx >= 0) this.queue.splice(idx, 1);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      const grant = () => {
        signal?.removeEventListener('abort', onAbort);
        this.active++;
        resolve();
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.queue.push(grant);
    });
  }

  release(): void {
    this.active = Math.max(0, this.active - 1);
    const next = this.queue.shift();
    if (next) next();
  }
}

const pageRenderSemaphore = new RenderSemaphore(2);

/**
 * Offscreen Double-Buffered Page Renderer:
 * 1. Renders onto a detached offscreen canvas (never mutating or flashing any live DOM canvas).
 * 2. Caps pixel dimensions (<= 2048px wide, <= 3200px tall, DPR <= 2) to avoid GPU blackouts.
 * 3. Encodes to a lightweight Blob Object URL (`canvas.toBlob`), then immediately frees canvas RAM.
 */
export async function renderPageToObjectUrl(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  targetCssWidth: number,
  maxCssHeight?: number,
  signal?: AbortSignal
): Promise<{ objectUrl: string; aspectRatio: number; cssWidth: number; cssHeight: number }> {
  await pageRenderSemaphore.acquire(signal);

  let canvas: HTMLCanvasElement | null = null;
  let renderTask: RenderTask | null = null;

  try {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    const safePage = Math.min(Math.max(1, pageNumber), pdfDoc.numPages);
    const page = await pdfDoc.getPage(safePage);

    if (signal?.aborted) {
      page.cleanup();
      throw new DOMException('Aborted', 'AbortError');
    }

    const unscaled = page.getViewport({ scale: 1 });
    const aspectRatio = unscaled.width > 0 ? unscaled.height / unscaled.width : 1.42;

    const widthScale = targetCssWidth / unscaled.width;
    const heightScale = maxCssHeight ? maxCssHeight / unscaled.height : widthScale;
    const cssScale = Math.max(0.2, Math.min(widthScale, heightScale));
    const cssWidth = Math.max(1, Math.floor(unscaled.width * cssScale));
    const cssHeight = Math.max(1, Math.floor(unscaled.height * cssScale));

    // Apply DPR cap (<= 2) and strict max pixel dimensions (<= 2048w x 3200h)
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    let renderScale = cssScale * dpr;
    if (unscaled.width * renderScale > MAX_RENDER_PIXEL_WIDTH) {
      renderScale = MAX_RENDER_PIXEL_WIDTH / unscaled.width;
    }
    if (unscaled.height * renderScale > MAX_RENDER_PIXEL_HEIGHT) {
      renderScale = Math.min(renderScale, MAX_RENDER_PIXEL_HEIGHT / unscaled.height);
    }

    const renderViewport = page.getViewport({ scale: Math.max(0.2, renderScale) });

    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(renderViewport.width));
    canvas.height = Math.max(1, Math.floor(renderViewport.height));

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      page.cleanup();
      throw new Error('無法取得 Offscreen Canvas');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const onAbort = () => {
      try {
        renderTask?.cancel();
      } catch {
        // Ignore
      }
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      renderTask = page.render({ canvasContext: ctx, viewport: renderViewport });
      await renderTask.promise;
    } finally {
      signal?.removeEventListener('abort', onAbort);
      page.cleanup();
    }

    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const mime = checkWebPSupport() ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas!.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error('無法轉換離屏頁面為圖片'));
        },
        mime,
        0.9
      );
    });

    const objectUrl = URL.createObjectURL(blob);
    return { objectUrl, aspectRatio, cssWidth, cssHeight };
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    pageRenderSemaphore.release();
  }
}

export function releaseCanvasMemory(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  canvas.width = 0;
  canvas.height = 0;
}
