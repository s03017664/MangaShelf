import React, { useEffect, useState } from 'react';
import { Delete, Fingerprint, Lock, ShieldCheck } from 'lucide-react';
import type { AppLockConfig } from '../types';
import { verifyBiometric, verifyPin } from '../services/security';
import { APP_NAME, APP_VERSION } from '../constants/version';

interface LockScreenProps {
  config: AppLockConfig;
  onUnlock: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ config, onUnlock }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const canUseBiometric = config.biometricEnabled;

  const triggerBiometric = async () => {
    if (!canUseBiometric) return;
    setError('');
    setChecking(true);
    try {
      const ok = await verifyBiometric(config.webAuthnCredentialId);
      if (ok) {
        onUnlock();
      } else {
        setError('生物辨識驗證未通過，請改用 PIN 碼');
      }
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (canUseBiometric) {
      const t = setTimeout(() => {
        void triggerBiometric();
      }, 250);
      return () => clearTimeout(t);
    }
  }, []);

  const handleDigit = (digit: string) => {
    if (pin.length >= 6 || checking) return;
    setError('');
    const next = pin + digit;
    setPin(next);
  };

  const handleBackspace = () => {
    setError('');
    setPin((prev) => prev.slice(0, -1));
  };

  const handleSubmit = async () => {
    if (pin.length < 4 || checking) return;
    setChecking(true);
    try {
      const ok = await verifyPin(pin, config.pinSalt, config.pinHash);
      if (ok) {
        setPin('');
        onUnlock();
      } else {
        setError('PIN 碼錯誤，請重新輸入');
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (pin.length >= 4) {
      void (async () => {
        const ok = await verifyPin(pin, config.pinSalt, config.pinHash);
        if (ok) {
          setPin('');
          onUnlock();
        }
      })();
    }
  }, [pin, config.pinHash, config.pinSalt, onUnlock]);

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-zinc-950/98 px-6 text-zinc-100 backdrop-blur-xl pt-safe pb-safe">
      <div className="flex w-full max-w-xs flex-col items-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30 shadow-lg shadow-amber-950/40">
          <Lock className="h-8 w-8" />
        </div>
        <h1 className="text-xl font-bold tracking-wide text-zinc-50">
          {APP_NAME}
          <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-300">
            {APP_VERSION}
          </span>
        </h1>
        <p className="mt-1.5 text-sm text-zinc-400">請輸入 4–6 位數 PIN 碼解鎖書閣</p>

        {/* PIN Dots */}
        <div className="mt-7 flex items-center gap-3">
          {Array.from({ length: 6 }).map((_, idx) => {
            const filled = idx < pin.length;
            return (
              <div
                key={idx}
                className={`h-3.5 w-3.5 rounded-full transition-all duration-150 ${
                  filled
                    ? 'scale-110 bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.7)]'
                    : idx < 4
                      ? 'border border-zinc-600 bg-zinc-900'
                      : 'border border-zinc-800 bg-zinc-900/50'
                }`}
              />
            );
          })}
        </div>

        <div className="mt-3 h-5 text-center text-xs text-rose-400">
          {error && <span>{error}</span>}
        </div>

        {/* Numeric Keypad */}
        <div className="mt-5 grid w-full grid-cols-3 gap-3.5">
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => handleDigit(k)}
              className="flex h-16 items-center justify-center rounded-2xl bg-zinc-900 text-2xl font-semibold text-zinc-100 ring-1 ring-white/10 transition active:scale-95 active:bg-amber-500/20"
            >
              {k}
            </button>
          ))}

          {canUseBiometric ? (
            <button
              type="button"
              onClick={triggerBiometric}
              title="使用生物辨識解鎖"
              className="flex h-16 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30 transition active:scale-95"
            >
              <Fingerprint className="h-7 w-7" />
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="flex h-16 items-center justify-center rounded-2xl bg-zinc-900 text-2xl font-semibold text-zinc-100 ring-1 ring-white/10 transition active:scale-95 active:bg-amber-500/20"
          >
            0
          </button>

          <button
            type="button"
            onClick={handleBackspace}
            aria-label="刪除"
            className="flex h-16 items-center justify-center rounded-2xl bg-zinc-900/70 text-zinc-300 ring-1 ring-white/5 transition active:scale-95"
          >
            <Delete className="h-6 w-6" />
          </button>
        </div>

        {pin.length >= 4 && (
          <button
            type="button"
            onClick={handleSubmit}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 font-semibold text-zinc-950 transition hover:bg-amber-400 active:scale-[0.98]"
          >
            <ShieldCheck className="h-5 w-5" />
            確認解鎖
          </button>
        )}
      </div>
    </div>
  );
};
