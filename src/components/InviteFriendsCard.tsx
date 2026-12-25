import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Share2 } from 'lucide-react';
import { getPublicAppOrigin } from '../utils/storage';
import { ShareAppsGrid } from './ShareAppsGrid';

interface InviteFriendsCardProps {
  senderName: string;
}

export function InviteFriendsCard({ senderName }: InviteFriendsCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const inviteUrl = getPublicAppOrigin();
  const shortInviteText = `Join me (${senderName}) on Conect — chat, share stories, and connect with friends!`;
  const fullInviteMessage = `${shortInviteText}\n${inviteUrl}`;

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
          <ShareAppsGrid
            title="Join me on Conect"
            text={shortInviteText}
            url={inviteUrl}
            copiedFeedback="Invite link copied — paste it anywhere to invite friends."
            instagramFeedback="Invite message copied — paste it in Instagram DM or Story."
            tiktokFeedback="Invite message copied — paste it in TikTok messages or bio."
            contactsFallbackFeedback="Direct phone contact picker works in Android Chrome; invite link copied — tap SMS below to select contacts in Messages."
            onStatus={setStatusMsg}
          />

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
