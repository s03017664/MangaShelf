import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  EyeOff,
  Fingerprint,
  HardDrive,
  Lock,
  Moon,
  Shield,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AppSettings, MangaBook, MangaShelfBackup } from '../types';
import {
  cleanupOrphanCache,
  exportBackupData,
  getAllBooks,
  getStorageStats,
  importBackupData,
  type StorageStats,
} from '../services/db';
import {
  cleanupOrphanNativeFiles,
  getNativeStorageInfo,
  isNativeFileStorage,
} from '../services/fileStorage';
import {
  generateSalt,
  hashPin,
  isBiometricAvailable,
  registerWebAuthnPasskey,
} from '../services/security';
import { formatBytes } from '../utils/format';
import { APP_NAME, APP_VERSION } from '../constants/version';

interface SettingsModalProps {
  settings: AppSettings;
  books: MangaBook[];
  isDark: boolean;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onLibraryChanged: () => Promise<void>;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  books,
  isDark,
  onUpdateSettings,
  onLibraryChanged,
  onClose,
}) => {
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [nativeStorage, setNativeStorage] = useState<{
    totalNativeBytes: number;
    orphanNativeFileCount: number;
  }>({ totalNativeBytes: 0, orphanNativeFileCount: 0 });
  const isNative = isNativeFileStorage();
  const [bioInfo, setBioInfo] = useState<{
    available: boolean;
    type: 'native' | 'webauthn' | 'none';
    label: string;
  }>({ available: false, type: 'none', label: '檢查中...' });
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [toast, setToast] = useState('');
  const [showBookSizes, setShowBookSizes] = useState(false);

  const importJsonRef = useRef<HTMLInputElement | null>(null);

  const loadStats = async () => {
    const [s, allBooks] = await Promise.all([getStorageStats(), getAllBooks()]);
    setStats(s);
    if (isNative) {
      const validIds = new Set(allBooks.map((b) => b.id));
      const nativeInfo = await getNativeStorageInfo(validIds);
      setNativeStorage(nativeInfo);
    }
  };

  useEffect(() => {
    void loadStats();
    void isBiometricAvailable().then(setBioInfo);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3500);
  };

  const handleEnableOrUpdatePin = async () => {
    if (!/^\d{4,6}$/.test(newPin)) {
      setPinMsg('PIN 碼必須為 4 至 6 位純數字');
      return;
    }
    if (newPin !== confirmPin) {
      setPinMsg('兩次輸入的 PIN 碼不一致');
      return;
    }
    const salt = generateSalt();
    const pinHash = await hashPin(newPin, salt);
    await onUpdateSettings({
      ...settings,
      appLock: {
        ...settings.appLock,
        enabled: true,
        pinSalt: salt,
        pinHash,
      },
    });
    setNewPin('');
    setConfirmPin('');
    setPinMsg('');
    showToast('已啟用應用程式 PIN 碼鎖定');
  };

  const handleDisableLock = async () => {
    await onUpdateSettings({
      ...settings,
      appLock: {
        ...settings.appLock,
        enabled: false,
        biometricEnabled: false,
      },
    });
    showToast('已關閉應用程式鎖定');
  };

  const handleToggleBiometric = async () => {
    if (!settings.appLock.enabled) {
      showToast('請先設定並啟用 PIN 碼，再開啟生物辨識');
      return;
    }

    if (settings.appLock.biometricEnabled) {
      await onUpdateSettings({
        ...settings,
        appLock: {
          ...settings.appLock,
          biometricEnabled: false,
        },
      });
      showToast('已停用生物辨識解鎖');
      return;
    }

    if (bioInfo.type === 'webauthn') {
      try {
        const credId = await registerWebAuthnPasskey();
        if (!credId) {
          showToast('未完成 Face ID / Touch ID 註冊');
          return;
        }
        await onUpdateSettings({
          ...settings,
          appLock: {
            ...settings.appLock,
            biometricEnabled: true,
            webAuthnCredentialId: credId,
          },
        });
        showToast('已啟用 Face ID / Touch ID（WebAuthn）');
      } catch {
        showToast('裝置取消或環境不支援 WebAuthn 生物辨識');
      }
    } else if (bioInfo.type === 'native') {
      await onUpdateSettings({
        ...settings,
        appLock: {
          ...settings.appLock,
          biometricEnabled: true,
        },
      });
      showToast('已啟用 Android 原生生物辨識解鎖');
    }
  };

  const handleCleanupCache = async () => {
    const [res, allBooks] = await Promise.all([cleanupOrphanCache(), getAllBooks()]);
    let removedNative = 0;
    if (isNative) {
      const validIds = new Set(allBooks.map((b) => b.id));
      removedNative = await cleanupOrphanNativeFiles(validIds);
    }
    await loadStats();
    const totalRemovedFiles = res.removedFiles + removedNative;
    showToast(`清理完成：移除 ${totalRemovedFiles} 個孤立檔案與 ${res.removedCache} 筆快取`);
  };

  const handleExportJson = async () => {
    const backup = await exportBackupData();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    a.href = url;
    a.download = `MangaShelf-backup-${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(
      `已匯出 ${backup.books.length} 本書籍、${backup.folders?.length ?? 0} 個資料夾與 ${backup.categories.length} 個標籤`
    );
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as MangaShelfBackup;
      const result = await importBackupData(parsed);
      await onLibraryChanged();
      await loadStats();
      showToast(
        `還原成功：配對 ${result.matchedBooks} 本、待匯入 PDF ${result.restoredPlaceholders} 本、新增 ${result.importedFolders} 個資料夾與 ${result.importedCategories} 個標籤`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'JSON 備份檔解析失敗');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm">
      <div
        className={`flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border shadow-2xl ${
          isDark
            ? 'border-white/10 bg-zinc-950 text-zinc-100'
            : 'border-stone-300 bg-[#fbf7f0] text-stone-900'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between border-b px-5 py-4 ${
            isDark ? 'border-white/10' : 'border-stone-200'
          }`}
        >
          <div>
            <h2 className="text-base font-bold">書閣設定與隱私安全</h2>
            <p className="text-xs opacity-60">
              {APP_NAME} {APP_VERSION}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-70 hover:bg-white/10 hover:opacity-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {toast && (
          <div className="mx-5 mt-3 flex items-center gap-2 rounded-xl bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-500">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5 pb-safe">
          {/* 1. Shelf Theme */}
          <section>
            <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider opacity-65">
              書架風格與主題
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => void onUpdateSettings({ ...settings, theme: 'dark-gallery' })}
                className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
                  settings.theme === 'dark-gallery'
                    ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/40'
                    : isDark
                      ? 'border-white/10 bg-zinc-900/70'
                      : 'border-stone-200 bg-white'
                }`}
              >
                <Moon className="h-5 w-5 text-amber-400" />
                <div>
                  <p className="text-sm font-bold">深色美術館</p>
                  <p className="text-[11px] opacity-65">預設深色沉靜書櫃</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => void onUpdateSettings({ ...settings, theme: 'warm-wood' })}
                className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
                  settings.theme === 'warm-wood'
                    ? 'border-amber-600 bg-amber-500/15 ring-1 ring-amber-600/40'
                    : isDark
                      ? 'border-white/10 bg-zinc-900/70'
                      : 'border-stone-200 bg-white'
                }`}
              >
                <Sun className="h-5 w-5 text-amber-600" />
                <div>
                  <p className="text-sm font-bold">溫潤木紋書架</p>
                  <p className="text-[11px] opacity-65">淺色擬真原木書櫃</p>
                </div>
              </button>
            </div>
          </section>

          {/* 2. App Lock & Privacy Shield */}
          <section
            className={`rounded-2xl border p-4 ${
              isDark ? 'border-white/10 bg-zinc-900/60' : 'border-stone-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-amber-500" />
                <h3 className="text-sm font-bold">應用程式鎖與防偷窺保護</h3>
              </div>
              {settings.appLock.enabled && (
                <button
                  type="button"
                  onClick={() => void handleDisableLock()}
                  className="rounded-lg bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-400 hover:bg-rose-500/25"
                >
                  停用鎖定
                </button>
              )}
            </div>

            <div className="mt-3 space-y-3">
              {/* PIN Setup */}
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                  placeholder={settings.appLock.enabled ? '輸入新 4–6 位 PIN' : '設定 4–6 位 PIN 碼'}
                  className={`rounded-xl border px-3 py-2 text-xs outline-none focus:border-amber-500 ${
                    isDark ? 'border-white/10 bg-zinc-950' : 'border-stone-300 bg-stone-50'
                  }`}
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="再次確認 PIN 碼"
                  className={`rounded-xl border px-3 py-2 text-xs outline-none focus:border-amber-500 ${
                    isDark ? 'border-white/10 bg-zinc-950' : 'border-stone-300 bg-stone-50'
                  }`}
                />
              </div>
              {pinMsg && <p className="text-xs text-rose-400">{pinMsg}</p>}
              <button
                type="button"
                onClick={() => void handleEnableOrUpdatePin()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
              >
                <Lock className="h-3.5 w-3.5" />
                {settings.appLock.enabled ? '更新 PIN 碼' : '啟用 PIN 碼鎖定'}
              </button>

              {/* Biometric Toggle */}
              <div
                className={`flex items-center justify-between border-t pt-3 ${
                  isDark ? 'border-white/10' : 'border-stone-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Fingerprint className="h-4 w-4 text-amber-500" />
                  <div>
                    <p className="text-xs font-semibold">生物辨識解鎖（{bioInfo.label}）</p>
                    <p className="text-[11px] opacity-60">
                      Android 指紋辨識 / iPad Face ID 與 Touch ID
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!bioInfo.available}
                  onClick={() => void handleToggleBiometric()}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition disabled:opacity-40 ${
                    settings.appLock.biometricEnabled
                      ? 'bg-emerald-500 text-zinc-950'
                      : isDark
                        ? 'bg-zinc-800 text-zinc-300'
                        : 'bg-stone-200 text-stone-700'
                  }`}
                >
                  {settings.appLock.biometricEnabled ? '已開啟' : '開啟'}
                </button>
              </div>

              {/* Privacy Shield Toggle */}
              <div
                className={`flex items-center justify-between border-t pt-3 ${
                  isDark ? 'border-white/10' : 'border-stone-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <EyeOff className="h-4 w-4 text-amber-500" />
                  <div>
                    <p className="text-xs font-semibold">多工畫面防偷窺遮罩</p>
                    <p className="text-[11px] opacity-60">
                      切換至背景或 App Switcher 時自動模糊保護畫面
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void onUpdateSettings({
                      ...settings,
                      appLock: {
                        ...settings.appLock,
                        privacyShieldEnabled: !settings.appLock.privacyShieldEnabled,
                      },
                    })
                  }
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    settings.appLock.privacyShieldEnabled
                      ? 'bg-emerald-500 text-zinc-950'
                      : isDark
                        ? 'bg-zinc-800 text-zinc-300'
                        : 'bg-stone-200 text-stone-700'
                  }`}
                >
                  {settings.appLock.privacyShieldEnabled ? '已開啟' : '已關閉'}
                </button>
              </div>
            </div>
          </section>

          {/* 3. Storage Usage & Cache Cleanup */}
          <section
            className={`rounded-2xl border p-4 ${
              isDark ? 'border-white/10 bg-zinc-900/60' : 'border-stone-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-amber-500" />
                <h3 className="text-sm font-bold">本機儲存空間用量</h3>
              </div>
              <button
                type="button"
                onClick={() => void handleCleanupCache()}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-500 hover:bg-amber-500/25"
              >
                <Trash2 className="h-3.5 w-3.5" />
                一鍵清理無效快取
              </button>
            </div>

            {stats && (
              <div className="mt-3 space-y-2 text-xs">
                {isNative ? (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <span className="opacity-75">
                        已匯入漫畫 PDF 總大小（{books.length} 本）
                        <span className="block text-[10px] font-semibold text-emerald-500">
                          本機原生儲存 — 無瀏覽器配額限制
                        </span>
                      </span>
                      <span className="shrink-0 font-bold">
                        {formatBytes(Math.max(stats.totalPdfBytes, nativeStorage.totalNativeBytes))}
                      </span>
                    </div>
                    {stats.browserUsageBytes !== null && (
                      <div className="flex justify-between">
                        <span className="opacity-70">中繼資料與縮圖快取佔用</span>
                        <span className="font-semibold">
                          {formatBytes(stats.browserUsageBytes)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="opacity-70">待清理孤立檔案 / 快取</span>
                      <span>
                        {stats.orphanFileCount + nativeStorage.orphanNativeFileCount} 檔案 ・{' '}
                        {stats.cacheEntryCount} 筆快取
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span className="opacity-70">已匯入漫畫 PDF 總大小（{books.length} 本）</span>
                      <span className="font-bold">{formatBytes(stats.totalPdfBytes)}</span>
                    </div>
                    {stats.browserUsageBytes !== null && (
                      <div className="flex justify-between">
                        <span className="opacity-70">IndexedDB 總佔用 / 可用配額</span>
                        <span className="font-semibold">
                          {formatBytes(stats.browserUsageBytes)}
                          {stats.browserQuotaBytes ? ` / ${formatBytes(stats.browserQuotaBytes)}` : ''}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="opacity-70">待清理孤立檔案 / 快取</span>
                      <span>
                        {stats.orphanFileCount} 檔案 ・ {stats.cacheEntryCount} 筆快取
                      </span>
                    </div>
                  </>
                )}

                {books.length > 0 && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowBookSizes((v) => !v)}
                      className="text-xs font-semibold text-amber-500 hover:underline"
                    >
                      {showBookSizes ? '隱藏各本 PDF 大小明細' : `檢視各本 PDF 檔案大小（${books.length} 本）`}
                    </button>
                    {showBookSizes && (
                      <div className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-xl bg-black/15 p-2.5">
                        {[...books]
                          .sort((a, b) => b.fileSize - a.fileSize)
                          .map((b) => (
                            <div key={b.id} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="truncate">{b.title}</span>
                              <span className="shrink-0 font-mono opacity-75">
                                {formatBytes(b.fileSize)}
                              </span>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 4. JSON Backup & Restore */}
          <section
            className={`rounded-2xl border p-4 ${
              isDark ? 'border-white/10 bg-zinc-900/60' : 'border-stone-200 bg-white'
            }`}
          >
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-amber-500" />
              <h3 className="text-sm font-bold">書架資料 JSON 備份與還原</h3>
            </div>
            <p className="mt-1.5 text-xs opacity-65">
              完整備份多層級典藏資料夾樹狀結構、自訂標籤（含顏色與圖示）、對應 PDF 檔名、自訂書名、自訂封面頁碼與閱讀進度。重裝或換機後匯入 JSON，再重新匯入 PDF 即可自動對齊所有設定。
            </p>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => void handleExportJson()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
              >
                <Download className="h-3.5 w-3.5" />
                匯出書架資料（JSON）
              </button>
              <button
                type="button"
                onClick={() => importJsonRef.current?.click()}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                  isDark
                    ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                    : 'bg-stone-200 text-stone-800 hover:bg-stone-300'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                匯入還原（JSON）
              </button>
              <input
                ref={importJsonRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportJsonFile}
                className="hidden"
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
