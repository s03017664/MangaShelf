import React from 'react';
import { BookOpen, EyeOff } from 'lucide-react';
import { APP_NAME } from '../constants/version';

interface PrivacyShieldProps {
  visible: boolean;
}

export const PrivacyShield: React.FC<PrivacyShieldProps> = ({ visible }) => {
  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-zinc-950/95 text-zinc-200 backdrop-blur-3xl select-none">
      <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-amber-500/10 text-amber-400 ring-1 ring-amber-500/25">
        <BookOpen className="h-10 w-10" />
      </div>
      <h2 className="mt-4 text-lg font-semibold tracking-wider text-zinc-100">{APP_NAME}</h2>
      <div className="mt-2 flex items-center gap-1.5 text-xs text-zinc-400">
        <EyeOff className="h-3.5 w-3.5" />
        <span>隱私防偷窺保護已啟動</span>
      </div>
    </div>
  );
};
