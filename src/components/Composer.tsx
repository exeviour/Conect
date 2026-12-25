import React, { useEffect, useRef, useState } from 'react';
import { Globe, ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import type { MediaEntry, PostKind, PublicProfile } from '../types';
import { createCloudPost } from '../services/firestore';
import { uploadMediaFile } from '../services/media';
import { getFriendlyError } from '../lib/firebase';
import { Avatar } from './Avatar';

interface ComposerProps {
  me: PublicProfile;
  onOpenProfile: () => void;
}

interface StagedMediaItem {
  id: string;
  file: File;
  previewUrl: string;
  type: 'image' | 'video';
}

export function Composer({ me, onOpenProfile }: ComposerProps) {
  const [text, setText] = useState('');
  const [stagedMedia, setStagedMedia] = useState<StagedMediaItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const modalTextRef = useRef<HTMLTextAreaElement>(null);
  const stagedRef = useRef<StagedMediaItem[]>([]);

  stagedRef.current = stagedMedia;

  useEffect(() => {
    return () => {
      stagedRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  useEffect(() => {
    if (modalOpen) {
      requestAnimationFrame(() => {
        modalTextRef.current?.focus();
        resizeTextarea(modalTextRef.current);
      });
    }
  }, [modalOpen]);

  const resizeTextarea = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  };

  const clearStagedMedia = (items: StagedMediaItem[]) => {
    items.forEach((item) => URL.revokeObjectURL(item.previewUrl));
  };

  const resetComposer = () => {
    clearStagedMedia(stagedRef.current);
    setStagedMedia([]);
    setModalOpen(false);
    setText('');
    if (textRef.current) textRef.current.style.height = '';
  };

  const handleCloseModal = () => {
    if (busy) return;
    clearStagedMedia(stagedMedia);
    setStagedMedia([]);
    setModalOpen(false);
    setNotice('');
  };

  const handleRemoveStaged = (id: string) => {
    if (busy) return;
    setStagedMedia((prev) => {
      const removed = prev.find((item) => item.id === id);
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      const next = prev.filter((item) => item.id !== id);
      if (next.length === 0 && !text.trim()) {
        setModalOpen(false);
      }
      return next;
    });
  };

  const handleFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    const combinedCount = stagedMedia.length + files.length;
    if (combinedCount > 10) {
      setNotice('Choose up to 10 files.');
      return;
    }

    const existingSize = stagedMedia.reduce((sum, item) => sum + item.file.size, 0);
    const addedSize = files.reduce((sum, f) => sum + f.size, 0);
    if (existingSize + addedSize > 50e6) {
      setNotice('Choose files under 50 MB in total.');
      return;
    }

    setNotice('');
    const nextItems: StagedMediaItem[] = files.map((file, idx) => ({
      id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      type: file.type.startsWith('video/') ? 'video' : 'image',
    }));

    setStagedMedia((prev) => [...prev, ...nextItems]);
    setModalOpen(true);
  };

  const handlePublish = async () => {
    if (busy) return;
    if (!text.trim() && stagedMedia.length === 0) return;

    setBusy(true);
    setNotice(stagedMedia.length > 0 ? 'Uploading...' : 'Posting...');
    try {
      const uploaded: MediaEntry[] = [];
      for (const item of stagedMedia) {
        uploaded.push(await uploadMediaFile(me.uid, 'posts', item.file));
      }
      const hasVideo = uploaded.some((m) => m.type === 'video');
      const kind: PostKind = 'post';
      await createCloudPost({
        author: me,
        kind,
        text,
        media: uploaded,
      });
      resetComposer();
      setNotice(hasVideo ? 'Video shared to Feeds and Reels!' : '');
    } catch (err) {
      setNotice(
        err instanceof Error &&
        (err.message.includes('Vercel Blob') || err.message.includes('Video'))
          ? err.message
          : getFriendlyError(err, 'Could not publish your post right now.')
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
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
                void handlePublish();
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
            {busy && !modalOpen ? (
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

        {text.trim() && !modalOpen && (
          <button
            type="button"
            onClick={() => void handlePublish()}
            disabled={busy}
            className="w-full mt-3 h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Posting...' : 'Post'}
          </button>
        )}

        {notice && !modalOpen && (
          <p className="mt-2.5 text-xs text-[var(--c-warn-text)] bg-[var(--c-warn-bg)] rounded-lg px-3 py-2">
            {notice}
          </p>
        )}

        <p className="mt-2 text-xs text-[var(--c-text-dim)]">
          Posts are shared live with everyone on Conect. Videos also appear in Reels.
        </p>
      </div>

      {/* New Post Preview & Caption Screen */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center sm:p-4">
          <div className="flex flex-col w-full h-full sm:h-auto sm:max-h-[90dvh] sm:max-w-xl bg-[var(--c-surface)] sm:rounded-3xl sm:border sm:border-[var(--c-line)] shadow-2xl overflow-hidden">
            {/* Top Bar */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-3 py-2.5 border-b border-[var(--c-line-subtle)] bg-[var(--c-surface)]">
              <button
                type="button"
                disabled={busy}
                onClick={handleCloseModal}
                aria-label="Discard post"
                className="w-11 h-11 rounded-full hover:bg-[var(--c-raised)] text-[var(--c-text)] flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>

              <h2 className="text-base font-bold text-[var(--c-text-strong)]">New post</h2>

              <button
                type="button"
                disabled={busy || (!text.trim() && stagedMedia.length === 0)}
                onClick={() => void handlePublish()}
                className="h-10 px-5 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {busy ? 'Posting...' : 'Post'}
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-4 space-y-4">
              {/* Author & Audience Row */}
              <div className="flex items-center gap-3">
                <Avatar name={me.displayName} src={me.avatarUrl} size="md" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[var(--c-text-strong)] truncate">
                    {me.displayName}
                  </p>
                  <p className="text-xs text-[var(--c-text-dim)] flex items-center gap-1 mt-0.5">
                    <Globe className="w-3.5 h-3.5" />
                    <span>Public</span>
                  </p>
                </div>
              </div>

              {/* Caption Input */}
              <textarea
                ref={modalTextRef}
                rows={3}
                value={text}
                disabled={busy}
                onChange={(e) => {
                  setText(e.target.value);
                  resizeTextarea(e.target);
                }}
                placeholder="What's on your mind?"
                aria-label="Write a caption for your post"
                className="w-full min-h-[84px] max-h-[220px] bg-transparent text-base text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none resize-none overflow-y-auto whitespace-pre-wrap break-words leading-relaxed"
              />

              {notice && (
                <p className="text-xs text-[var(--c-warn-text)] bg-[var(--c-warn-bg)] rounded-lg px-3 py-2">
                  {notice}
                </p>
              )}

              {/* Staged Media Preview */}
              {stagedMedia.length === 1 ? (
                <div className="relative rounded-2xl overflow-hidden bg-black/90 border border-[var(--c-line)]">
                  {stagedMedia[0].type === 'video' ? (
                    <video
                      src={stagedMedia[0].previewUrl}
                      controls
                      playsInline
                      className="w-full max-h-[52dvh] object-contain"
                    />
                  ) : (
                    <img
                      src={stagedMedia[0].previewUrl}
                      alt="Selected preview"
                      className="w-full max-h-[52dvh] object-contain"
                    />
                  )}

                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => fileRef.current?.click()}
                      className="pointer-events-auto h-10 px-3.5 rounded-xl bg-black/70 hover:bg-black/85 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm cursor-pointer disabled:opacity-50"
                    >
                      <ImagePlus className="w-4 h-4" />
                      Add media
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRemoveStaged(stagedMedia[0].id)}
                      aria-label="Remove media"
                      className="pointer-events-auto w-10 h-10 rounded-full bg-black/70 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : stagedMedia.length > 1 ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--c-text-muted)] tabular-nums">
                      {stagedMedia.length} items selected
                    </span>
                    {stagedMedia.length < 10 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => fileRef.current?.click()}
                        className="h-9 px-3 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-xs font-semibold text-[var(--c-text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <ImagePlus className="w-4 h-4" />
                        Add media
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {stagedMedia.map((item) => (
                      <div
                        key={item.id}
                        className="relative aspect-square rounded-2xl overflow-hidden bg-black/85 border border-[var(--c-line)]"
                      >
                        {item.type === 'video' ? (
                          <video
                            src={item.previewUrl}
                            muted
                            playsInline
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={item.previewUrl}
                            alt="Selected media preview"
                            className="w-full h-full object-cover"
                          />
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRemoveStaged(item.id)}
                          aria-label="Remove item"
                          className="absolute top-2 right-2 w-9 h-9 rounded-full bg-black/70 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                  className="w-full h-12 rounded-2xl border border-dashed border-[var(--c-line-input)] hover:bg-[var(--c-raised)] text-sm font-medium text-[var(--c-text-muted)] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ImagePlus className="w-5 h-5 text-[var(--c-accent-text)]" />
                  Add photos or videos
                </button>
              )}
            </div>

            {/* Bottom Action Bar for Easy Mobile Thumb Reach */}
            <div className="shrink-0 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-[var(--c-line-subtle)] bg-[var(--c-surface)] flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={busy || stagedMedia.length >= 10}
                onClick={() => fileRef.current?.click()}
                className="h-11 px-4 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-xs font-semibold text-[var(--c-text)] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <ImagePlus className="w-4 h-4 text-[var(--c-accent-text)]" />
                {stagedMedia.length > 0 ? 'Add more' : 'Add photo/video'}
              </button>
              <button
                type="button"
                disabled={busy || (!text.trim() && stagedMedia.length === 0)}
                onClick={() => void handlePublish()}
                className="h-11 px-6 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {busy ? 'Posting...' : 'Post now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
