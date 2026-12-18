import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Lang } from '../lib/i18n';

interface Props {
  lang: Lang;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<Props> = ({ lang, compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`flex items-center justify-center gap-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold transition hover:bg-emerald-400 whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'w-full min-h-[44px] px-4 py-2.5 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{lang === 'ha' ? 'Sanya App (PWA)' : 'Install App (PWA)'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 text-slate-100 font-medium transition hover:border-emerald-500/60 whitespace-nowrap shrink-0 ${
            compact ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'w-full min-h-[44px] px-4 py-2.5 text-sm'
          }`}
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{lang === 'ha' ? 'Sanya a iPhone' : 'Install on iOS'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
              <h3 className="text-base font-semibold text-white">
                {lang === 'ha' ? 'Sanya Usy FX Academy a iPhone / iPad' : 'Install Usy FX Academy on iOS'}
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                {lang === 'ha'
                  ? '1. Danna alamar Share a kasan Safari. 2. Gungura kasa ka zabi "Add to Home Screen".'
                  : '1. Tap the Share icon in the Safari toolbar. 2. Scroll down and select "Add to Home Screen".'}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 text-sm font-medium text-white hover:bg-slate-700 transition"
              >
                {lang === 'ha' ? 'Rufe' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
