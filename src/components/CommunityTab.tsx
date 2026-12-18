import React, { useState } from 'react';
import { Send, Trash2 } from 'lucide-react';
import { Lang, UI_COPY } from '../lib/i18n';
import { CommunityMessageItem } from '../types';

type ChannelKey = 'general' | 'hausa' | 'setups' | 'vip';

interface Props {
  lang: Lang;
  messages: CommunityMessageItem[];
  currentUid: string | null;
  isAdmin: boolean;
  onSignIn: () => void;
  onSendMessage: (channel: ChannelKey, text: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
}

const CHANNELS: ChannelKey[] = ['general', 'hausa', 'setups', 'vip'];

export const CommunityTab: React.FC<Props> = ({
  lang,
  messages,
  currentUid,
  isAdmin,
  onSignIn,
  onSendMessage,
  onDeleteMessage,
}) => {
  const t = UI_COPY[lang].community;
  const [channel, setChannel] = useState<ChannelKey>('general');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filtered = messages.filter((m) => m.channel === channel);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUid) {
      onSignIn();
      return;
    }
    const clean = text.trim();
    if (!clean || sending) return;
    if (clean.length > 1000) {
      setErrorMsg(lang === 'ha' ? 'Sakon ya yi tsawo (iya haruffa 1000).' : 'Message max length is 1000 characters.');
      return;
    }

    setSending(true);
    setErrorMsg(null);
    try {
      await onSendMessage(channel, clean);
      setText('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-160px)] min-h-[440px] max-w-3xl mx-auto space-y-3 pb-4">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-base font-bold text-white">{t.title}</h2>
        <span className="text-xs text-zinc-400">
          {filtered.length} {lang === 'ha' ? 'sakwanni' : 'messages'}
        </span>
      </div>

      {/* Channel Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {CHANNELS.map((ch) => (
          <button
            key={ch}
            type="button"
            onClick={() => setChannel(ch)}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 ${
              channel === ch
                ? 'bg-[#089981] text-white'
                : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:border-zinc-700'
            }`}
          >
            <span>{t.channels[ch]}</span>
          </button>
        ))}
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto rounded-2xl border border-zinc-800 bg-[#0A0D12] p-4 space-y-3">
        {!currentUid ? (
          <div className="h-full flex flex-col items-center justify-center text-center space-y-3 p-4">
            <p className="text-sm text-zinc-300">
              {lang === 'ha'
                ? 'Shiga da Google don karanta da tattaunawa a dandalin traders.'
                : 'Sign in with Google to join the live Hausa & English traders community.'}
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="min-h-[44px] px-5 rounded-xl bg-[#089981] text-white text-sm font-semibold hover:opacity-90 transition"
            >
              {UI_COPY[lang].signInGoogle}
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-zinc-400 text-center py-10">{t.empty}</p>
        ) : (
          filtered.map((msg) => {
            const isMine = msg.authorUid === currentUid;
            const canDelete = isMine || isAdmin;
            return (
              <div
                key={msg.id}
                className={`rounded-2xl border p-3.5 space-y-1.5 ${
                  isMine
                    ? 'border-[#089981]/40 bg-[#089981]/10 ml-6'
                    : 'border-zinc-800 bg-zinc-900/80 mr-6'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-white truncate">
                    {msg.authorName}
                  </p>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => void onDeleteMessage(msg.id)}
                      aria-label="Delete message"
                      className="min-h-[32px] min-w-[32px] flex items-center justify-center text-zinc-400 hover:text-[#F23645] transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-sm text-zinc-100 leading-relaxed break-words">{msg.text}</p>
              </div>
            );
          })
        )}
      </div>

      {errorMsg && <p className="text-xs text-[#F23645] px-1">{errorMsg}</p>}

      {/* Composer */}
      <form onSubmit={(e) => void handleSubmit(e)} className="flex items-center gap-2">
        <input
          type="text"
          maxLength={1000}
          disabled={!currentUid}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t.placeholder}
          className="flex-1 min-h-[46px] rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#089981] focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!currentUid || sending || !text.trim()}
          className="min-h-[46px] px-4 rounded-xl bg-[#089981] text-white font-semibold text-sm flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50 transition shrink-0"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">{t.send}</span>
        </button>
      </form>
    </div>
  );
};
