import type { Conversation, PublicProfile } from '../types';

export const ONLINE_WINDOW_MS = 120_000;

export type MessageTickStatus = 'sent' | 'delivered' | 'read';

export function formatShortDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
}

export function formatCompactRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  if (!timestampMs || timestampMs <= 0) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  const diffWk = Math.floor(diffDay / 7);
  if (diffWk < 52) return `${diffWk}w`;
  return `${Math.floor(diffWk / 52)}y`;
}

export function formatCompactCount(count: number): string {
  const n = Math.max(0, Math.floor(count || 0));
  if (n < 1000) return String(n);
  if (n < 1_000_000) {
    const val = n / 1000;
    return val >= 10 || Number.isInteger(val) ? `${Math.round(val)}k` : `${val.toFixed(1)}k`;
  }
  const val = n / 1_000_000;
  return val >= 10 || Number.isInteger(val) ? `${Math.round(val)}m` : `${val.toFixed(1)}m`;
}

export function getPersonInitial(name: string): string {
  const clean = name.trim();
  return (clean[0] || '?').toUpperCase();
}

export function formatTimeHHMM(timestamp: number): string {
  const d = new Date(timestamp);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function isYesterday(target: Date, now: Date): boolean {
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  return isSameCalendarDay(target, y);
}

export function isProfileOnline(
  profile: Pick<PublicProfile, 'isOnline' | 'lastSeenAtMs'> | undefined,
  nowMs: number
): boolean {
  if (!profile?.isOnline || !profile.lastSeenAtMs) return false;
  return nowMs - profile.lastSeenAtMs < ONLINE_WINDOW_MS;
}

export function formatLastSeen(timestampMs: number, nowMs: number): string {
  if (!timestampMs || timestampMs <= 0) return '';
  const target = new Date(timestampMs);
  const now = new Date(nowMs);
  const time = formatTimeHHMM(timestampMs);
  if (isSameCalendarDay(target, now)) {
    return `last seen today at ${time}`;
  }
  if (isYesterday(target, now)) {
    return `last seen yesterday at ${time}`;
  }
  const dateOpts: Intl.DateTimeFormatOptions =
    target.getFullYear() === now.getFullYear()
      ? { day: 'numeric', month: 'short' }
      : { day: 'numeric', month: 'short', year: 'numeric' };
  const dateLabel = target.toLocaleDateString('en-GB', dateOpts);
  return `last seen ${dateLabel} at ${time}`;
}

export function formatChatDayLabel(timestampMs: number, nowMs: number): string {
  const target = new Date(timestampMs);
  const now = new Date(nowMs);
  if (isSameCalendarDay(target, now)) return 'Today';
  if (isYesterday(target, now)) return 'Yesterday';
  const dateOpts: Intl.DateTimeFormatOptions =
    target.getFullYear() === now.getFullYear()
      ? { day: 'numeric', month: 'short' }
      : { day: 'numeric', month: 'short', year: 'numeric' };
  return target.toLocaleDateString('en-GB', dateOpts);
}

export function getDayKey(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function formatConversationTime(timestampMs: number, nowMs: number): string {
  if (!timestampMs || timestampMs <= 0) return '';
  const target = new Date(timestampMs);
  const now = new Date(nowMs);
  if (isSameCalendarDay(target, now)) return formatTimeHHMM(timestampMs);
  if (isYesterday(target, now)) return 'Yesterday';
  return formatShortDate(timestampMs);
}

export function getPeerReceiptTimestamps(
  conv: Conversation | undefined,
  peerUid: string
): { deliveredAtMs: number; readAtMs: number } {
  if (!conv) return { deliveredAtMs: 0, readAtMs: 0 };
  if (conv.participants[0] === peerUid) {
    return {
      deliveredAtMs: conv.deliveredAt0Ms || 0,
      readAtMs: conv.readAt0Ms || 0,
    };
  }
  if (conv.participants[1] === peerUid) {
    return {
      deliveredAtMs: conv.deliveredAt1Ms || 0,
      readAtMs: conv.readAt1Ms || 0,
    };
  }
  return { deliveredAtMs: 0, readAtMs: 0 };
}

export function getMessageTickStatus(params: {
  sentAtMs: number;
  peerDeliveredAtMs: number;
  peerReadAtMs: number;
  peerOnline: boolean;
  peerLastSeenAtMs: number;
}): MessageTickStatus {
  const { sentAtMs, peerDeliveredAtMs, peerReadAtMs, peerOnline, peerLastSeenAtMs } = params;
  if (peerReadAtMs > 0 && peerReadAtMs >= sentAtMs) return 'read';
  if (
    peerOnline ||
    (peerDeliveredAtMs > 0 && peerDeliveredAtMs >= sentAtMs) ||
    (peerLastSeenAtMs > 0 && peerLastSeenAtMs >= sentAtMs)
  ) {
    return 'delivered';
  }
  return 'sent';
}

export const PUBLIC_APP_ORIGIN = 'https://conect-phi.vercel.app';

export function getPublicAppOrigin(): string {
  if (typeof window === 'undefined') return PUBLIC_APP_ORIGIN;
  const host = window.location.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app')
  ) {
    return PUBLIC_APP_ORIGIN;
  }
  return window.location.origin;
}
