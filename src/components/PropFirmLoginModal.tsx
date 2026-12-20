import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, X } from 'lucide-react';
import { DISCLAIMER_TEXT, Lang } from '../lib/i18n';
import { PropSessionState } from '../types';

interface Props {
  lang: Lang;
  onSuccess: (session: PropSessionState) => void;
  onClose: () => void;
}

export const PropFirmLoginModal: React.FC<Props> = ({ lang, onSuccess, onClose }) => {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = loginId.trim();
    if (!cleanId || !password) {
      setError(
        lang === 'ha'
          ? 'Shigar da Login ID da Password dinka.'
          : 'Enter your Login ID and Password.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/propfirm/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: cleanId, password }),
      });
      const data = (await res.json()) as {
        error?: string;
        token?: string;
        account?: {
          loginId: string;
          traderName: string;
          accountSize: number;
          competitionName: string;
          partnerId?: string;
          partnerName?: string;
        };
      };
      if (!res.ok || !data.token || !data.account) {
        setError(
          data.error ||
            (lang === 'ha'
              ? 'Login ID ko Password ba daidai ba.'
              : 'Invalid Login ID or Password.'),
        );
        return;
      }
      onSuccess({
        token: data.token,
        loginId: data.account.loginId,
        traderName: data.account.traderName,
        accountSize: data.account.accountSize,
        competitionName: data.account.competitionName,
        partnerId: data.account.partnerId,
        partnerName: data.account.partnerName,
      });
    } catch {
      setError(
        lang === 'ha'
          ? 'Ba a iya haɗawa da server ba. Sake gwadawa.'
          : 'Could not reach server. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-[#0D1117] p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#089981]/15 border border-[#089981]/40 flex items-center justify-center text-[#089981] shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {lang === 'ha' ? 'Shiga Asusun Gasa (Login)' : 'Competition Account Login'}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {lang === 'ha'
                  ? 'Shigar da Login ID da Password da aka ba ka bayan biya'
                  : 'Enter the Login ID & Password issued after registration'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-zinc-900 flex items-center justify-center text-zinc-400 hover:text-white shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-zinc-300">
              {lang === 'ha' ? 'Login ID (misali UFX-482910 ko APX-482910)' : 'Login ID (e.g. UFX-482910 or APX-482910)'}
            </span>
            <input
              type="text"
              autoCapitalize="characters"
              autoComplete="username"
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
              placeholder="UFX-123456 / APX-123456"
              className="w-full min-h-[46px] rounded-xl border border-zinc-700 bg-black px-3.5 text-sm font-mono uppercase tracking-wide text-white placeholder:text-zinc-600 focus:border-[#089981] focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-zinc-300">
              {lang === 'ha' ? 'Password (Kalmar Sirri)' : 'Password'}
            </span>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••"
                className="w-full min-h-[46px] rounded-xl border border-zinc-700 bg-black px-3.5 pr-11 text-sm font-mono text-white placeholder:text-zinc-600 focus:border-[#089981] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-zinc-400 hover:text-white"
                aria-label={showPass ? 'Hide password' : 'Show password'}
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          {error && (
            <p className="rounded-xl border border-[#F23645]/40 bg-[#F23645]/10 px-3 py-2 text-xs text-red-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[46px] rounded-xl bg-[#089981] text-white text-sm font-bold flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50 transition"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {busy
                ? lang === 'ha'
                  ? 'Ana dubawa...'
                  : 'Verifying...'
                : lang === 'ha'
                  ? 'Buɗe Asusun Gasar'
                  : 'Open Competition Account'}
            </span>
          </button>
        </form>

        <p className="text-[10px] text-zinc-500 text-center">{DISCLAIMER_TEXT[lang]}</p>
      </div>
    </div>
  );
};
