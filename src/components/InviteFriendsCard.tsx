import { useState } from 'react';
import {
  BookUser,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  MessageSquare,
  Share2,
  X,
} from 'lucide-react';

interface PickedContact {
  name: string;
  phone: string;
}

interface ContactsNavigator extends Navigator {
  contacts?: {
    select: (
      properties: Array<'name' | 'tel' | 'email'>,
      options?: { multiple?: boolean },
    ) => Promise<Array<{ name?: string[]; tel?: string[]; email?: string[] }>>;
  };
}

interface InviteFriendsCardProps {
  senderName: string;
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
      <path d="M12.04 2C6.51 2 2.02 6.48 2.02 12c0 1.77.46 3.5 1.34 5.02L2 22l5.12-1.34A9.96 9.96 0 0 0 12.04 22c5.52 0 10-4.48 10-10S17.56 2 12.04 2Zm5.82 14.12c-.24.69-1.41 1.31-1.95 1.39-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.2-1.18-1.57-1.18-2.99 0-1.42.74-2.12 1.01-2.41.26-.29.58-.36.77-.36h.55c.18 0 .42-.07.65.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.2-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.59.17.29.74 1.22 1.59 1.98 1.09.97 2.01 1.27 2.3 1.41.29.14.46.12.63-.07.17-.2.72-.84.91-1.13.19-.29.38-.24.65-.14.26.1 1.68.79 1.97.94.29.14.48.22.55.34.07.12.07.7-.17 1.39Z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-none stroke-current" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" className="fill-current stroke-none" />
    </svg>
  );
}

function TwitterIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
    </svg>
  );
}

function TikTokIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
      <path d="M16.6 5.82s.51.5 0 0A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48Z" />
    </svg>
  );
}

function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
      <path d="M21.94 4.66a1.5 1.5 0 0 0-1.56-.24L3.06 11.46a1.25 1.25 0 0 0 .06 2.33l4.29 1.43 1.65 5.09a1.1 1.1 0 0 0 1.84.42l2.44-2.42 4.38 3.22a1.35 1.35 0 0 0 2.11-.81l2.58-14.48a1.5 1.5 0 0 0-.47-1.58Zm-4.03 3.43-7.79 6.95-.44 3.49-1.19-3.68 9.42-6.76Z" />
    </svg>
  );
}

export function InviteFriendsCard({ senderName }: InviteFriendsCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pickedContacts, setPickedContacts] = useState<PickedContact[]>([]);

  const inviteUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://conect.app';
  const shortInviteText = `Join me (${senderName}) on Conect — chat, share stories, and connect with friends!`;
  const fullInviteMessage = `${shortInviteText} ${inviteUrl}`;

  const copyInviteText = async (feedback?: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullInviteMessage);
      }
      setCopied(true);
      if (feedback) setStatusMsg(feedback);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      if (feedback) setStatusMsg(feedback);
    }
  };

  const handleNativeShare = async () => {
    setStatusMsg(null);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join me on Conect',
          text: shortInviteText,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    await copyInviteText('Invite link copied — paste it anywhere to invite friends.');
  };

  const handlePickContacts = async () => {
    setStatusMsg(null);
    const nav = navigator as ContactsNavigator;

    if (nav.contacts && typeof nav.contacts.select === 'function') {
      try {
        const selected = await nav.contacts.select(['name', 'tel'], { multiple: true });
        if (!selected || selected.length === 0) return;

        const mapped: PickedContact[] = [];
        const seenPhones = new Set<string>();
        for (const item of selected) {
          const rawTel = item.tel?.[0] ?? '';
          const cleaned = rawTel.replace(/[^\d+]/g, '');
          if (!cleaned || seenPhones.has(cleaned)) continue;
          seenPhones.add(cleaned);
          mapped.push({
            name: item.name?.[0]?.trim() || cleaned,
            phone: cleaned,
          });
        }

        if (mapped.length === 0) {
          setStatusMsg('No phone numbers were found on the selected contacts.');
          return;
        }

        setPickedContacts(mapped);
        setStatusMsg(
          `${mapped.length} contact${mapped.length === 1 ? '' : 's'} ready — tap Send SMS to invite.`,
        );
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join me on Conect',
          text: shortInviteText,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }

    await copyInviteText(
      'Direct phone contact picker works in Android Chrome; invite link copied — tap SMS below to select contacts in Messages.',
    );
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(fullInviteMessage)}`;
  const telegramHref = `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(shortInviteText)}`;
  const twitterHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shortInviteText)}&url=${encodeURIComponent(inviteUrl)}`;
  const smsHref = `sms:?body=${encodeURIComponent(fullInviteMessage)}`;
  const batchPhones = pickedContacts.map((c) => c.phone).join(',');
  const batchSmsHref = `sms:${batchPhones}?body=${encodeURIComponent(fullInviteMessage)}`;

  return (
    <section
      aria-label="Invite friends"
      className="bg-[var(--c-surface)] rounded-2xl border border-[var(--c-line)]/80 p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer py-0.5"
        >
          <span className="w-9 h-9 rounded-xl bg-[#1c7c0f]/15 text-[var(--c-accent-bright)] flex items-center justify-center shrink-0">
            <Share2 className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--c-text)] truncate">
              Invite friends to Conect
            </p>
            <p className="text-xs text-[var(--c-text-dim)] truncate">
              {expanded
                ? 'Choose an app or Contacts to invite'
                : 'Tap to show Contacts, WhatsApp, SMS & more'}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void copyInviteText('Invite link copied to clipboard.')}
            aria-label="Copy invite link"
            className="h-10 px-3 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-xs font-semibold text-[var(--c-text)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[var(--c-accent-bright)]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Hide invite apps' : 'Show invite apps'}
            className="w-11 h-11 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text-muted)] flex items-center justify-center cursor-pointer transition-colors"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => void handlePickContacts()}
              className="min-h-[68px] p-2 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <span className="w-9 h-9 rounded-full bg-[#1c7c0f] text-white flex items-center justify-center">
                <BookUser className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-medium text-[var(--c-text)] whitespace-nowrap">
                Contacts
              </span>
            </button>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[68px] p-2 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] flex flex-col items-center justify-center gap-1.5 transition-colors"
            >
              <span className="w-9 h-9 rounded-full bg-[#25D366] text-white flex items-center justify-center">
                <WhatsAppIcon />
              </span>
              <span className="text-[11px] font-medium text-[var(--c-text)] whitespace-nowrap">
                WhatsApp
              </span>
            </a>

            <a
              href="https://www.instagram.com/direct/inbox/"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                void copyInviteText('Invite message copied — paste it in Instagram DM or Story.')
              }
              className="min-h-[68px] p-2 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] flex flex-col items-center justify-center gap-1.5 transition-colors"
            >
              <span className="w-9 h-9 rounded-full bg-[#E1306C] text-white flex items-center justify-center">
                <InstagramIcon />
              </span>
              <span className="text-[11px] font-medium text-[var(--c-text)] whitespace-nowrap">
                Instagram
              </span>
            </a>

            <a
              href={twitterHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[68px] p-2 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] flex flex-col items-center justify-center gap-1.5 transition-colors"
            >
              <span className="w-9 h-9 rounded-full bg-[#111827] text-white flex items-center justify-center">
                <TwitterIcon />
              </span>
              <span className="text-[11px] font-medium text-[var(--c-text)] whitespace-nowrap">
                Twitter
              </span>
            </a>

            <a
              href="https://www.tiktok.com/"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                void copyInviteText('Invite message copied — paste it in TikTok messages or bio.')
              }
              className="min-h-[68px] p-2 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] flex flex-col items-center justify-center gap-1.5 transition-colors"
            >
              <span className="w-9 h-9 rounded-full bg-[#0f0f0f] text-white flex items-center justify-center">
                <TikTokIcon />
              </span>
              <span className="text-[11px] font-medium text-[var(--c-text)] whitespace-nowrap">
                TikTok
              </span>
            </a>

            <a
              href={telegramHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[68px] p-2 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] flex flex-col items-center justify-center gap-1.5 transition-colors"
            >
              <span className="w-9 h-9 rounded-full bg-[#229ED9] text-white flex items-center justify-center">
                <TelegramIcon />
              </span>
              <span className="text-[11px] font-medium text-[var(--c-text)] whitespace-nowrap">
                Telegram
              </span>
            </a>

            <a
              href={smsHref}
              className="min-h-[68px] p-2 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] flex flex-col items-center justify-center gap-1.5 transition-colors"
            >
              <span className="w-9 h-9 rounded-full bg-[#2563EB] text-white flex items-center justify-center">
                <MessageSquare className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-medium text-[var(--c-text)] whitespace-nowrap">
                SMS
              </span>
            </a>

            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="min-h-[68px] p-2 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <span className="w-9 h-9 rounded-full bg-[var(--c-surface)] border border-[var(--c-line)] text-[var(--c-text)] flex items-center justify-center">
                <Share2 className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-medium text-[var(--c-text)] whitespace-nowrap">
                More
              </span>
            </button>
          </div>

          {pickedContacts.length > 0 && (
            <div className="rounded-xl bg-[var(--c-raised)] p-3 space-y-2.5 border border-[var(--c-line)]/80">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--c-text)] tabular-nums">
                  {pickedContacts.length} contact{pickedContacts.length === 1 ? '' : 's'} selected
                </p>
                <button
                  type="button"
                  onClick={() => setPickedContacts([])}
                  aria-label="Clear selected contacts"
                  className="text-xs text-[var(--c-text-dim)] hover:text-[var(--c-text)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear
                </button>
              </div>

              <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                {pickedContacts.map((c) => (
                  <div
                    key={c.phone}
                    className="flex items-center justify-between gap-2 text-xs py-1 border-b border-[var(--c-line)]/50 last:border-b-0"
                  >
                    <span className="text-[var(--c-text)] truncate">{c.name}</span>
                    <a
                      href={`sms:${c.phone}?body=${encodeURIComponent(fullInviteMessage)}`}
                      className="text-[var(--c-accent-bright)] font-semibold shrink-0 hover:underline"
                    >
                      SMS
                    </a>
                  </div>
                ))}
              </div>

              <a
                href={batchSmsHref}
                className="w-full h-10 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <MessageSquare className="w-4 h-4" />
                Send SMS invite to all ({pickedContacts.length})
              </a>
            </div>
          )}

          {statusMsg && (
            <p className="text-xs text-[var(--c-text-muted)] bg-[var(--c-raised)] rounded-lg px-3 py-2">
              {statusMsg}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
