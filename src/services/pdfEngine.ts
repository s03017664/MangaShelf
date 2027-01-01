import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { PdfSource } from './fileStorage';

// Bundle worker locally for 100% offline PWA & Android WebView compatibility
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export type { PDFDocumentProxy, RenderTask };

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
export async function renderPageToCompressedThumb(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  maxWidth = 360,
  quality = 0.78
): Promise<string> {
  const safePage = Math.min(Math.max(1, pageNumber), pdfDoc.numPages);
  const page = await pdfDoc.getPage(safePage);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(maxWidth / baseViewport.width, 1.5);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    page.cleanup();
    return '';
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  try {
    await page.render({ canvasContext: ctx, viewport }).promise;
    const mime = checkWebPSupport() ? 'image/webp' : 'image/jpeg';
    return canvas.toDataURL(mime, quality);
  } finally {
    page.cleanup();
    // Explicitly release backing store memory
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function extractPdfMetaAndCover(
  file: Blob,
  coverPage = 1
): Promise<{ pageCount: number; coverThumb: string }> {
  const pdfDoc = await openPdfFromBlob(file);
  try {
    const pageCount = pdfDoc.numPages;
    const targetCover = Math.min(Math.max(1, coverPage), pageCount);
    const coverThumb = await renderPageToCompressedThumb(pdfDoc, targetCover, 380, 0.78);
    return { pageCount, coverThumb };
  } finally {
    await pdfDoc.destroy();
  }
}

export async function renderPageToCanvas(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  targetCssWidth: number,
  maxDpr = 2,
  maxCssHeight?: number
): Promise<{ task: RenderTask; width: number; height: number }> {
  const page = await pdfDoc.getPage(pageNumber);
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const unscaled = page.getViewport({ scale: 1 });
  const widthScale = targetCssWidth / unscaled.width;
  const heightScale = maxCssHeight ? maxCssHeight / unscaled.height : widthScale;
  // Strictly preserve original aspect ratio (contain)
  const cssScale = Math.max(0.2, Math.min(widthScale, heightScale));
  const cssWidth = Math.floor(unscaled.width * cssScale);
  const cssHeight = Math.floor(unscaled.height * cssScale);
  const renderViewport = page.getViewport({ scale: cssScale * dpr });

  canvas.width = Math.max(1, Math.floor(renderViewport.width));
  canvas.height = Math.max(1, Math.floor(renderViewport.height));
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('無法取得 Canvas 繪圖內容');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const task = page.render({ canvasContext: ctx, viewport: renderViewport });
  task.promise
    .catch(() => {
      // Cancelled render tasks reject cleanly
    })
    .finally(() => {
      page.cleanup();
    });

  return { task, width: cssWidth, height: cssHeight };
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
