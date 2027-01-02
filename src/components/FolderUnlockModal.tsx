import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Delete, Fingerprint, Lock, ShieldCheck, X } from 'lucide-react';
import type { AppLockConfig, MangaFolder } from '../types';
import {
  generateSalt,
  hashPin,
  isBiometricAvailable,
  isNativePlatform,
  verifyBiometric,
  verifyPin,
} from '../services/security';
import { FolderIcon } from './FolderIcon';

interface FolderUnlockModalProps {
  folder: MangaFolder;
  appLock: AppLockConfig;
  onSaveNewPin: (pinHash: string, pinSalt: string) => Promise<void>;
  onUnlocked: (folder: MangaFolder) => void;
  onCancel: () => void;
}

/**
 * Fingerprint-first Per-Folder Unlock Modal:
 * - Immediately auto-triggers Android Native Fingerprint / iPad WebAuthn Face ID on open.
 * - Uses configured 4-6 digit PIN as fallback.
 * - If no PIN has been set yet AND biometric is unavailable (e.g. desktop browser), lets user
 *   create their 4-6 digit PIN right here to unlock & protect folders immediately.
 */
export const FolderUnlockModal: React.FC<FolderUnlockModalProps> = ({
  folder,
  appLock,
  onSaveNewPin,
  onUnlocked,
  onCancel,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioLabel, setBioLabel] = useState('指紋 / 生物辨識');

  const biometricInFlight = useRef(false);
  const hasPin = Boolean(appLock.pinHash && appLock.pinSalt);

  // On Android native, biometric works out-of-the-box even before user configures a custom PIN
  const canTryBiometric =
    (isNativePlatform() && bioAvailable) ||
    (bioAvailable && appLock.biometricEnabled && Boolean(appLock.webAuthnCredentialId));

  const triggerBiometric = useCallback(async () => {
    if (biometricInFlight.current) return;
    biometricInFlight.current = true;
    setError('');
    setChecking(true);
    try {
      const ok = await verifyBiometric(appLock.webAuthnCredentialId);
      if (ok) {
        onUnlocked(folder);
      } else {
        setError(
          hasPin
            ? '生物辨識未通過，請重試或輸入 PIN 碼'
            : '生物辨識未通過，可重試或設定 4–6 位數 PIN 碼'
        );
      }
    } finally {
      biometricInFlight.current = false;
      setChecking(false);
    }
  }, [appLock.webAuthnCredentialId, folder, hasPin, onUnlocked]);

  useEffect(() => {
    let active = true;
    void isBiometricAvailable().then((info) => {
      if (!active) return;
      setBioAvailable(info.available);
      setBioLabel(info.label);
      const shouldAutoPrompt =
        (isNativePlatform() && info.available) ||
        (info.available && appLock.biometricEnabled && Boolean(appLock.webAuthnCredentialId));
      if (shouldAutoPrompt) {
        window.setTimeout(() => {
          if (active) void triggerBiometric();
        }, 160);
      }
    });
    return () => {
      active = false;
    };
  }, [appLock.biometricEnabled, appLock.webAuthnCredentialId, triggerBiometric]);

  const handleDigit = (digit: string) => {
    if (pin.length >= 6 || checking) return;
    setError('');
    setPin((prev) => prev + digit);
  };

  const handleBackspace = () => {
    setError('');
    setPin((prev) => prev.slice(0, -1));
  };

  // Auto-verify PIN as digits are entered when PIN already exists
  useEffect(() => {
    if (!hasPin || pin.length < 4) return;
    void (async () => {
      const ok = await verifyPin(pin, appLock.pinSalt, appLock.pinHash);
      if (ok) {
        setPin('');
        onUnlocked(folder);
      }
    })();
  }, [pin, hasPin, appLock.pinHash, appLock.pinSalt, folder, onUnlocked]);

  const handleConfirmPin = async () => {
    if (pin.length < 4 || checking) return;
    setChecking(true);
    try {
      if (!hasPin) {
        // First-time quick PIN setup directly from folder unlock
        const salt = generateSalt();
        const hash = await hashPin(pin, salt);
        await onSaveNewPin(hash, salt);
        setPin('');
        onUnlocked(folder);
        return;
      }
      const ok = await verifyPin(pin, appLock.pinSalt, appLock.pinHash);
      if (ok) {
        setPin('');
        onUnlocked(folder);
      } else {
        setError('PIN 碼錯誤，請重新輸入');
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-black/92 px-6 text-zinc-100 backdrop-blur-2xl pt-safe pb-safe"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex w-full max-w-xs flex-col items-center rounded-3xl border border-white/10 bg-[#141418]/95 p-6 shadow-2xl"
      >
        <button
          type="button"
          onClick={onCancel}
          className="absolute right-3.5 top-3.5 rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
          aria-label="取消解鎖"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#c9a96e]/15 text-[#e2c792] ring-1 ring-[#c9a96e]/35">
          {canTryBiometric ? (
            <Fingerprint className="h-7 w-7" />
          ) : (
            <FolderIcon icon={folder.icon} className="h-7 w-7" />
          )}
        </div>

        <div className="flex items-center gap-1.5 text-base font-bold text-zinc-50">
          <Lock className="h-4 w-4 text-[#c9a96e]" />
          <span>解鎖「{folder.name}」</span>
        </div>

        <p className="mt-1 text-center text-xs text-zinc-400">
          {hasPin
            ? canTryBiometric
              ? `請使用${bioLabel}或輸入 4–6 位數 PIN 碼`
              : '請輸入 4–6 位數 PIN 碼進入資料夾'
            : canTryBiometric
              ? `請驗證${bioLabel}，或輸入 4–6 位數字設定私密 PIN 碼`
              : '首次進入私密資料夾，請設定 4–6 位數 PIN 碼'}
        </p>

        {/* PIN Dots */}
        <div className="mt-6 flex items-center gap-3">
          {Array.from({ length: 6 }).map((_, idx) => {
            const filled = idx < pin.length;
            return (
              <div
                key={idx}
                className={`h-3 w-3 rounded-full transition-all duration-150 ${
                  filled
                    ? 'scale-110 bg-[#e2c792] shadow-[0_0_10px_rgba(201,169,110,0.75)]'
                    : idx < 4
                      ? 'border border-zinc-600 bg-zinc-900'
                      : 'border border-zinc-800 bg-zinc-900/50'
                }`}
              />
            );
          })}
        </div>

        <div className="mt-2.5 min-h-[18px] text-center text-[11px] text-rose-400">
          {error && <span>{error}</span>}
        </div>

        {/* Numeric Keypad */}
        <div className="mt-3 grid w-full grid-cols-3 gap-3">
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => handleDigit(k)}
              className="flex h-14 items-center justify-center rounded-2xl bg-zinc-900 text-xl font-semibold text-zinc-100 ring-1 ring-white/10 transition active:scale-95 active:bg-[#c9a96e]/20"
            >
              {k}
            </button>
          ))}

          {canTryBiometric ? (
            <button
              type="button"
              onClick={() => void triggerBiometric()}
              title={`使用${bioLabel}解鎖`}
              className="flex h-14 items-center justify-center rounded-2xl bg-[#c9a96e]/18 text-[#e2c792] ring-1 ring-[#c9a96e]/35 transition active:scale-95"
            >
              <Fingerprint className="h-6 w-6" />
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="flex h-14 items-center justify-center rounded-2xl bg-zinc-900 text-xl font-semibold text-zinc-100 ring-1 ring-white/10 transition active:scale-95 active:bg-[#c9a96e]/20"
          >
            0
          </button>

          <button
            type="button"
            onClick={handleBackspace}
            aria-label="刪除"
            className="flex h-14 items-center justify-center rounded-2xl bg-zinc-900/70 text-zinc-300 ring-1 ring-white/5 transition active:scale-95"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        {pin.length >= 4 && (
          <button
            type="button"
            onClick={() => void handleConfirmPin()}
            className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#c9a96e] py-2.5 text-sm font-bold text-zinc-950 hover:bg-[#d8bc84]"
          >
            <ShieldCheck className="h-4 w-4" />
            {hasPin ? '確認解鎖' : '設定 PIN 碼並進入'}
          </button>
        )}
      </div>
    </div>
  );
};
