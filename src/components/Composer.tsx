import React, { useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import type { PostItem } from '../types';
import { Avatar } from './Avatar';

interface ComposerProps {
  userName: string;
  avatarSrc?: string;
  onOpenProfile: () => void;
  onAddPost: (post: PostItem) => Promise<boolean>;
}

export function Composer({ userName, avatarSrc, onOpenProfile, onAddPost }: ComposerProps) {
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

  const handleTextSubmit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    const ok = await onAddPost({
      n: userName,
      t: text,
      at: Date.now(),
    });
    setText('');
    if (textRef.current) textRef.current.style.height = '';
    setNotice(ok ? '' : 'Could not save on this device. It will disappear when you close the app.');
    setBusy(false);
  };

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const totalSize = files.reduce((sum, f) => sum + f.size, 0);
    if (files.length > 10) {
      setNotice('Choose up to 10 files.');
      e.target.value = '';
      return;
    }
    if (totalSize > 50e6) {
      setNotice('Choose files under 50 MB in total.');
      e.target.value = '';
      return;
    }
    setBusy(true);
    setNotice('');
    const ok = await onAddPost({
      n: userName,
      t: text,
      file: files[0],
      files,
      at: Date.now(),
    });
    setText('');
    if (textRef.current) textRef.current.style.height = '';
    e.target.value = '';
    setNotice(
      ok
        ? files.some((f) => f.type.startsWith('video'))
          ? 'Video posted and added to Reels.'
          : ''
        : 'Could not save on this device. It will disappear when you close the app.'
    );
    setBusy(false);
  };

  return (
    <div className="bg-[#202124] rounded-none sm:rounded-2xl p-3.5 border-y border-x-0 sm:border-x border-[#34373c]/80">
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={onOpenProfile}
          aria-label="Your profile picture"
          className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6cc85a]"
        >
          <Avatar name={userName} src={avatarSrc} size="md" />
        </button>

        <textarea
          ref={textRef}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            resizeTextarea(e.target);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              handleTextSubmit();
            }
          }}
          placeholder="What's on your mind?"
          aria-label="What's on your mind?"
          className="flex-1 min-w-0 min-h-[44px] max-h-[220px] py-2.5 px-4 rounded-2xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a] resize-none overflow-y-auto whitespace-pre-wrap break-words leading-relaxed"
        />

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          aria-label="Add photos or videos"
          title="Add photos or videos"
          className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-[#e8e9eb] hover:bg-[#2a2c30] transition-colors cursor-pointer disabled:opacity-50"
        >
          <ImagePlus className="w-6 h-6 text-[#9fe08f]" />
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
          onClick={handleTextSubmit}
          disabled={busy}
          className="w-full mt-3 h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
        >
          Post text
        </button>
      )}

      {notice && (
        <p className="mt-2.5 text-xs text-[#ffe9a0] bg-[#4a3f10] rounded-lg px-3 py-2">{notice}</p>
      )}

      <p className="mt-2 text-xs text-[#9aa0a6]">
        Videos you post also appear in the Reels tab on this device.
      </p>
    </div>
  );
}
