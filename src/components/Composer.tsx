import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2 } from 'lucide-react';
import type { MediaEntry, PostKind, PublicProfile } from '../types';
import { createCloudPost } from '../services/firestore';
import { uploadMediaFile } from '../services/media';
import { getFriendlyError } from '../lib/firebase';
import { Avatar } from './Avatar';

interface ComposerProps {
  me: PublicProfile;
  onOpenProfile: () => void;
}

export function Composer({ me, onOpenProfile }: ComposerProps) {
  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const resizeTextarea = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  };

  const resetInput = () => {
    setText('');
    if (textRef.current) textRef.current.style.height = '';
  };

  const handleTextSubmit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setNotice('');
    try {
      await createCloudPost({
        author: me,
        kind: 'post',
        text,
        media: [],
      });
      resetInput();
    } catch (err) {
      setNotice(getFriendlyError(err, 'Could not publish your post.'));
    } finally {
      setBusy(false);
    }
  };

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    if (files.length > 10) {
      setNotice('Choose up to 10 files.');
      return;
    }
    const totalSize = files.reduce((sum, f) => sum + f.size, 0);
    if (totalSize > 50e6) {
      setNotice('Choose files under 50 MB in total.');
      return;
    }

    setBusy(true);
    setNotice('Uploading...');
    try {
      const uploaded: MediaEntry[] = [];
      for (const file of files) {
        uploaded.push(await uploadMediaFile(me.uid, 'posts', file));
      }
      const hasVideo = uploaded.some((m) => m.type === 'video');
      const kind: PostKind = 'post';
      await createCloudPost({
        author: me,
        kind,
        text,
        media: uploaded,
      });
      resetInput();
      setNotice(hasVideo ? 'Video shared to Feeds and Reels!' : '');
    } catch (err) {
      setNotice(
        err instanceof Error &&
        (err.message.includes('Vercel Blob') || err.message.includes('Video'))
          ? err.message
          : getFriendlyError(err, 'Could not upload media right now.')
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-[var(--c-surface)] rounded-none sm:rounded-2xl p-3.5 border-y border-x-0 sm:border-x border-[var(--c-line)]/80">
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={onOpenProfile}
          aria-label="Your profile picture"
          className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--c-accent-bright)] cursor-pointer"
        >
          <Avatar name={me.displayName} src={me.avatarUrl} size="md" />
        </button>

        <textarea
          ref={textRef}
          rows={1}
          value={text}
          disabled={busy}
          onChange={(e) => {
            setText(e.target.value);
            resizeTextarea(e.target);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void handleTextSubmit();
            }
          }}
          placeholder="What's on your mind?"
          aria-label="What's on your mind?"
          className="flex-1 min-w-0 min-h-[44px] max-h-[220px] py-2.5 px-4 rounded-2xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)] resize-none overflow-y-auto whitespace-pre-wrap break-words leading-relaxed disabled:opacity-60"
        />

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          aria-label="Add photos or videos"
          title="Add photos or videos"
          className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-[var(--c-text)] hover:bg-[var(--c-raised)] transition-colors cursor-pointer disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="w-5 h-5 text-[var(--c-accent-text)] animate-spin" />
          ) : (
            <ImagePlus className="w-6 h-6 text-[var(--c-accent-text)]" />
          )}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={handleFiles}
        />
      </div>

      {text.trim() && (
        <button
          type="button"
          onClick={() => void handleTextSubmit()}
          disabled={busy}
          className="w-full mt-3 h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
        >
          {busy ? 'Posting...' : 'Post'}
        </button>
      )}

      {notice && (
        <p className="mt-2.5 text-xs text-[var(--c-warn-text)] bg-[var(--c-warn-bg)] rounded-lg px-3 py-2">{notice}</p>
      )}

      <p className="mt-2 text-xs text-[var(--c-text-dim)]">
        Posts are shared live with everyone on Conect. Videos also appear in Reels.
      </p>
    </div>
  );
}
