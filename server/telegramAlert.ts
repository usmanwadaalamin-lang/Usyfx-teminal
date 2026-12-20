import type { TradeMirrorEvent } from './ledgerStore.ts';

function getTelegramConfig(): { token: string; chatId: string } | null {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim();
  if (!token || !chatId) return null;
  return { token, chatId };
}

export function isTelegramConfigured(): boolean {
  return getTelegramConfig() !== null;
}

function formatDuration(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec < 0) return '-';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function formatActionLabel(event: TradeMirrorEvent): string {
  switch (event.action) {
    case 'OPEN_MARKET':
      return event.side === 'BUY' ? '🟢 MARKET BUY OPENED' : '🔴 MARKET SELL OPENED';
    case 'PENDING_PLACED':
      return `🟡 PENDING ORDER (${event.orderType.replace('_', ' ')})`;
    case 'PENDING_TRIGGERED':
      return `⚡ PENDING TRIGGERED (${event.orderType.replace('_', ' ')})`;
    case 'MODIFY_SLTP':
      return '✏️ SL / TP MODIFIED';
    case 'CLOSE_MANUAL':
      return `🏁 TRADE CLOSED (MANUAL)`;
    case 'CLOSE_AUTO':
      return `🏁 TRADE CLOSED (${event.closeReason || 'AUTO'})`;
    case 'CANCEL_PENDING':
      return '⚪ PENDING ORDER CANCELLED';
    case 'BLOCKED_SHORT_HOLD':
      return '⚠️ SHORT-HOLD RULE (<3m BLOCKED)';
    default:
      return event.action;
  }
}

function formatPrice(symbol: string, value: number | null): string {
  if (value === null || !Number.isFinite(value) || value <= 0) return 'None';
  if (symbol === 'USD/JPY') return value.toFixed(3);
  if (symbol === 'XAU/USD' || symbol === 'BTC/USD' || symbol === 'USD/NGN') {
    return value.toFixed(2);
  }
  return value.toFixed(5);
}

function formatTimestamp(iso: string): string {
  try {
    const dt = new Date(iso);
    return dt.toLocaleString('en-NG', {
      timeZone: 'Africa/Lagos',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }) + ' WAT';
  } catch {
    return iso;
  }
}

export function buildTelegramAlertText(event: TradeMirrorEvent): string {
  const lines = [
    formatActionLabel(event),
    `Usy FX Academy — Trade Mirror`,
    ``,
    `Account: ${event.loginId} (${event.traderName})`,
    `Pair: ${event.symbol}`,
    `Order: ${event.orderType} (${event.side})`,
    `Lot Size: ${event.lotSize.toFixed(2)}`,
    `Entry: ${formatPrice(event.symbol, event.entryPrice)}`,
  ];

  if (event.exitPrice !== null) {
    lines.push(`Exit: ${formatPrice(event.symbol, event.exitPrice)}`);
  }
  lines.push(`SL: ${formatPrice(event.symbol, event.stopLoss)}`);
  lines.push(`TP: ${formatPrice(event.symbol, event.takeProfit)}`);

  if (event.pnlUsd !== null && (event.action === 'CLOSE_MANUAL' || event.action === 'CLOSE_AUTO')) {
    const sign = event.pnlUsd >= 0 ? '+' : '';
    lines.push(`P/L: ${sign}$${event.pnlUsd.toFixed(2)}`);
  }
  if (event.durationSec !== null) {
    lines.push(`Duration: ${formatDuration(event.durationSec)}`);
  }
  lines.push(`Time: ${formatTimestamp(event.createdAt)}`);
  return lines.join('\n');
}

export async function sendTelegramRawMessage(
  text: string,
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  const cfg = getTelegramConfig();
  if (!cfg) {
    return { sent: false, skipped: true };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: cfg.chatId,
        text: text.slice(0, 3900),
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      console.warn(`[TelegramAlert] Telegram API returned HTTP ${res.status}.`);
      return { sent: false, error: `Telegram API HTTP ${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    const name = err instanceof Error ? err.name : 'Error';
    console.warn(`[TelegramAlert] Delivery failed (${name}). Trading unaffected.`);
    return { sent: false, error: 'Telegram request failed.' };
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendTelegramTradeAlert(
  event: TradeMirrorEvent,
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  try {
    return await sendTelegramRawMessage(buildTelegramAlertText(event));
  } catch {
    return { sent: false, error: 'Telegram alert error.' };
  }
}
