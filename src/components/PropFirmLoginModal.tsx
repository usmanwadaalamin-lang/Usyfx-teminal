import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, X } from 'lucide-react';
import { DISCLAIMER_TEXT, Lang } from '../lib/i18n';
import { PropSessionState } from '../types';

interface Props {
  lang: Lang;
  initialLoginId?: string;
  standalone?: boolean;
  externalError?: string | null;
  onAdminSignIn?: () => void;
  onSuccess: (session: PropSessionState) => void;
  onClose?: () => void;
}

export const PropFirmLoginModal: React.FC<Props> = ({
  lang,
  initialLoginId = '',
  standalone = false,
  externalError = null,
  onAdminSignIn,
  onSuccess,
  onClose,
}) => {
  const [loginId, setLoginId] = useState(() =>
    initialLoginId.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24),
  );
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
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        },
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
      className={
        standalone
          ? 'min-h-[100dvh] w-full bg-[#090C11] flex flex-col items-center justify-center p-4 overflow-x-hidden'
          : 'fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm'
      }
      onClick={standalone ? undefined : onClose}
    >
      <div
        className={
          standalone
            ? 'w-full max-w-md rounded-2xl border border-zinc-800 bg-[#0D1117] p-6 space-y-5 shadow-2xl'
            : 'w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-[#0D1117] p-5 space-y-4 shadow-2xl'
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#089981]/15 border border-[#089981]/40 flex items-center justify-center text-[#089981] shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {standalone
                  ? lang === 'ha'
                    ? 'Savannah Trader Login'
                    : 'Savannah Trader Login'
                  : lang === 'ha'
                    ? 'Shiga Asusun Gasa (Login)'
                    : 'Competition Account Login'}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {lang === 'ha'
                  ? 'Shigar da Login ID da Password da aka ba ka bayan biya'
                  : 'Enter your Login ID & Password to access your live account'}
              </p>
            </div>
          </div>
          {!standalone && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-zinc-900 flex items-center justify-center text-zinc-400 hover:text-white shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-zinc-300">
              {lang === 'ha'
                ? 'Login ID (misali SF5-9124178 ko UFX-482910)'
                : 'Login ID (e.g. SF5-9124178 or UFX-482910)'}
            </span>
            <input
              type="text"
              autoCapitalize="characters"
              autoComplete="username"
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
              placeholder="SF5-9124178 / UFX-123456"
              className="w-full min-h-[46px] rounded-xl border border-zinc-700 bg-black px-3.5 text-sm font-mono uppercase tracking-wide text-white placeholder:text-zinc-600 focus:border-[#089981] focus:outline-none"
            />
          </label>
          <p className="text-[10px] leading-relaxed text-zinc-500">
            {lang === 'ha'
              ? 'Asusun Prop Firm na waje (kamar Savannah Funded) suna haɗuwa ta partner API (/api/propfirm/provision) sannan ka shiga da Login ID dinka anan.'
              : 'Partner prop firm accounts (e.g. SF5-*) connect through our partner bridge (/api/propfirm/provision); log in here using your issued Login ID and password.'}
          </p>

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

          {(error || externalError) && (
            <p className="rounded-xl border border-[#F23645]/40 bg-[#F23645]/10 px-3 py-2 text-xs text-red-200">
              {error || externalError}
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

        {standalone && onAdminSignIn && (
          <div className="pt-2 border-t border-zinc-800/80 text-center">
            <button
              type="button"
              onClick={onAdminSignIn}
              className="text-[11px] text-zinc-500 hover:text-zinc-300 transition"
            >
              {lang === 'ha' ? 'Shigar Admin (Google)' : 'Admin sign in (Google)'}
            </button>
          </div>
        )}

        <p className="text-[10px] text-zinc-500 text-center">{DISCLAIMER_TEXT[lang]}</p>
      </div>
    </div>
  );
};
