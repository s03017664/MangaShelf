export type ReadingStatus = 'unread' | 'reading' | 'completed';

export type ShelfTheme = 'dark-gallery' | 'warm-wood';

export type SortField = 'title' | 'fileSize' | 'lastReadAt' | 'addedAt';
export type SortDirection = 'asc' | 'desc';

export type ReaderMode = 'rtl' | 'ltr' | 'vertical';
export type DoublePageMode = 'auto' | 'on' | 'off';

export type CategoryColorId =
  | 'rose'
  | 'amber'
  | 'emerald'
  | 'sky'
  | 'violet'
  | 'teal'
  | 'pink'
  | 'indigo';

export type CategoryIconId =
  | 'heart'
  | 'compass'
  | 'crown'
  | 'flame'
  | 'sparkles'
  | 'star'
  | 'ghost'
  | 'rocket'
  | 'coffee'
  | 'tag';

export type FolderAccentColor =
  | 'champagne'
  | 'rosewood'
  | 'sage'
  | 'slate'
  | 'plum'
  | 'terracotta'
  | 'bronze'
  | 'indigo';

export type FolderIconId =
  | 'book-open'
  | 'sparkles'
  | 'image'
  | 'library'
  | 'folder'
  | 'layers'
  | 'star'
  | 'heart'
  | 'archive'
  | 'compass';

export type FolderViewMode = 'bookshelf' | 'masonry';

export interface MangaFolder {
  id: string;
  name: string;
  /** null means root level inside 藏書閣 */
  parentId: string | null;
  coverBookId?: string | null;
  customCover?: string | null;
  accentColor: FolderAccentColor;
  icon: FolderIconId;
  /** Per-folder display style: 'bookshelf' (hardcover shelf) or 'masonry' (borderless gallery) */
  viewMode: FolderViewMode;
  /** Independent folder lock: hides cover thumbnails on home & requires biometric/PIN to enter */
  isLocked: boolean;
  sortOrder: number;
  createdAt: number;
}

export interface MangaBook {
  id: string;
  fileName: string;
  title: string;
  fileSize: number;
  /** File fingerprint: `${fileSize}:${sha256}` for content-based duplicate detection */
  contentHash?: string;
  /** Relative path under Capacitor Directory.Data (e.g. `comics/<id>.pdf`) on Android native */
  nativeFilePath?: string;
  /** Folder location (null/undefined = root / unfiled) */
  folderId?: string | null;
  pageCount: number;
  currentPage: number;
  /** Multi-dimensional tags (kept alongside folderId) */
  categoryIds: string[];
  coverPage: number;
  coverThumb: string; // Compressed WebP/JPEG data URL
  /** Original aspect-preserving thumbnail dimensions for zero-jump masonry layout */
  coverWidth?: number;
  coverHeight?: number;
  addedAt: number;
  lastReadAt: number | null;
  /** True when restored from JSON backup before the user re-imports the matching PDF file */
  missingFile?: boolean;
}

export interface MigrationProgress {
  active: boolean;
  total: number;
  completed: number;
  currentTitle: string;
}

export type DuplicateResolution = 'skip' | 'overwrite' | 'keepBoth';

export interface DuplicateCandidate {
  id: string;
  file: File;
  contentHash: string;
  existingBook: MangaBook;
  matchType: 'fingerprint' | 'fileName';
}

export interface MangaCategory {
  id: string;
  name: string;
  color: CategoryColorId;
  icon: CategoryIconId;
  order: number;
  createdAt: number;
}

export interface AppLockConfig {
  enabled: boolean;
  pinHash: string;
  pinSalt: string;
  biometricEnabled: boolean;
  webAuthnCredentialId: string | null;
  privacyShieldEnabled: boolean;
}

export interface AppSettings {
  theme: ShelfTheme;
  /** 0 means responsive auto; 2..6 means manual column count */
  gridColumns: number;
  sortField: SortField;
  sortDirection: SortDirection;
  readerMode: ReaderMode;
  doublePageMode: DoublePageMode;
  brightness: number; // 0.5 to 1.2
  defaultFoldersSeeded?: boolean;
  appLock: AppLockConfig;
}

export interface MangaShelfBackup {
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  folders?: MangaFolder[];
  categories: MangaCategory[];
  books: Array<{
    fileName: string;
    title: string;
    fileSize: number;
    contentHash?: string;
    folderId?: string | null;
    pageCount: number;
    currentPage: number;
    categoryIds: string[];
    coverPage: number;
    addedAt: number;
    lastReadAt: number | null;
  }>;
}

export interface ImportProgress {
  active: boolean;
  total: number;
  completed: number;
  currentFileName: string;
  errors: string[];
}

export function getReadingStatus(book: Pick<MangaBook, 'currentPage' | 'pageCount' | 'lastReadAt'>): ReadingStatus {
  if (book.pageCount > 0 && book.currentPage >= book.pageCount) {
    return 'completed';
  }
  if (book.currentPage > 1 || book.lastReadAt !== null) {
    return 'reading';
  }
  return 'unread';
}
