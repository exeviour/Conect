import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, CirclePlus, Copy, Loader2, Play, Repeat2, X } from 'lucide-react';
import type { CloudPost, PublicProfile, SharedFromRef } from '../types';
import { createCloudPost, incrementPostShare } from '../services/firestore';
import { getFriendlyError } from '../lib/firebase';
import { registerOverlayBack } from '../utils/overlayBack';
import { getPublicAppOrigin } from '../utils/storage';
import { ShareAppsGrid } from './ShareAppsGrid';

interface ShareSheetProps {
  post: CloudPost;
  authorName: string;
  authorAvatar?: string;
  me: PublicProfile;
  onClose: () => void;
  onSharedFeedback?: (msg: string) => void;
}

export function ShareSheet({
  post,
  authorName,
  authorAvatar,
  me,
  onClose,
  onSharedFeedback,
}: ShareSheetProps) {
  const [busyAction, setBusyAction] = useState<'feed' | 'story' | null>(null);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const onCloseRef = useRef(onClose);
  const overlayRef = useRef<ReturnType<typeof registerOverlayBack> | null>(null);
  const countedShareRef = useRef(false);
  const dragStartYRef = useRef<number | null>(null);
  const dragCurrentYRef = useRef(0);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const controller = registerOverlayBack(() => {
      onCloseRef.current();
    }, 'share');
    overlayRef.current = controller;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        controller.closeWithBack();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      overlayRef.current = null;
      controller.unregister();
    };
  }, []);

  const handleRequestClose = () => {
    if (overlayRef.current) overlayRef.current.closeWithBack();
    else onCloseRef.current();
  };

  const handleHeaderTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    dragStartYRef.current = e.touches[0].clientY;
    dragCurrentYRef.current = 0;
  };

  const handleHeaderTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - dragStartYRef.current;
    if (dy > 0) {
      dragCurrentYRef.current = dy;
      setDragOffsetY(dy);
    } else {
      dragCurrentYRef.current = 0;
      setDragOffsetY(0);
    }
  };

  const handleHeaderTouchEnd = () => {
    const shouldClose = dragCurrentYRef.current >= 72;
    dragStartYRef.current = null;
    dragCurrentYRef.current = 0;
    setDragOffsetY(0);
    if (shouldClose) handleRequestClose();
  };

  const firstMedia = post.media[0];
  const hasMedia = post.media.length > 0;
  const originalText = post.text || '';
  const originUrl = getPublicAppOrigin();
  const originalAuthorName = post.sharedFromAuthorName || authorName;
  const externalText = originalText || `${originalAuthorName} on Conect`;
  const copyPayload = originalText ? `${originalText}\n${originUrl}` : `${externalText}\n${originUrl}`;

  // Always preserve the true original creator attribution if reposting a repost
  const sharedFrom: SharedFromRef = post.sharedFromAuthorId
    ? {
        postId: post.sharedFromPostId || post.id,
        authorId: post.sharedFromAuthorId,
        authorName: post.sharedFromAuthorName || authorName,
        authorAvatar: post.sharedFromAuthorAvatar || authorAvatar,
      }
    : {
        postId: post.id,
        authorId: post.authorId,
        authorName,
        authorAvatar,
      };

  const countShareOnce = () => {
    if (countedShareRef.current) return;
    countedShareRef.current = true;
    void incrementPostShare(post.id);
  };

  const handleShareToFeed = async () => {
    if (busyAction) return;
    setBusyAction('feed');
    setErrorMsg('');
    setStatusMsg(null);
    try {
      await createCloudPost({
        author: me,
        kind: 'post',
        text: originalText,
        media: post.media,
        sharedFrom,
      });
      countShareOnce();
      onSharedFeedback?.('Shared to your feed.');
      handleRequestClose();
    } catch (err) {
      setErrorMsg(getFriendlyError(err, 'Could not share to your feed.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareToStory = async () => {
    if (busyAction || !hasMedia) return;
    setBusyAction('story');
    setErrorMsg('');
    setStatusMsg(null);
    try {
      await createCloudPost({
        author: me,
        kind: 'story',
        text: originalText,
        media: post.media,
        sharedFrom,
      });
      countShareOnce();
      onSharedFeedback?.('Shared to your story.');
      handleRequestClose();
    } catch (err) {
      setErrorMsg(getFriendlyError(err, 'Could not share to your story.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopy = async () => {
    setErrorMsg('');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(copyPayload);
      }
      setCopied(true);
      setStatusMsg('Copied with original text.');
      countShareOnce();
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setErrorMsg('Could not copy on this device.');
    }
  };

  return createPortal(
    <div
      onClick={handleRequestClose}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share post"
        onClick={(e) => e.stopPropagation()}
        style={
          dragOffsetY > 0
            ? { transform: `translate3d(0, ${dragOffsetY}px, 0)`, transition: 'none' }
            : undefined
        }
        className="w-full max-w-lg max-h-[88vh] bg-[var(--c-surface)] text-[var(--c-text)] border-t sm:border border-[var(--c-line)] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl transition-transform duration-150"
      >
        <div
          onTouchStart={handleHeaderTouchStart}
          onTouchMove={handleHeaderTouchMove}
          onTouchEnd={handleHeaderTouchEnd}
          onTouchCancel={handleHeaderTouchEnd}
          className="shrink-0 pt-2.5 pb-2.5 px-4 border-b border-[var(--c-line-subtle)] touch-none"
        >
          <div className="w-10 h-1 rounded-full bg-[var(--c-text-dim)]/50 mx-auto mb-2.5 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[var(--c-text-strong)]">Share</h2>
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Close share menu"
              className="w-9 h-9 rounded-full bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text-muted)] hover:text-[var(--c-text-strong)] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4">
          {/* Post preview preserving original text & media */}
          <div className="flex items-center gap-3 rounded-2xl bg-[var(--c-raised)] p-3">
            {firstMedia && (
              <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-black shrink-0">
                {firstMedia.type === 'video' ? (
                  <>
                    <video
                      src={`${firstMedia.url}#t=0.1`}
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white">
                      <Play className="w-4 h-4 fill-white" />
                    </span>
                  </>
                ) : (
                  <img
                    src={firstMedia.url}
                    alt={originalAuthorName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[var(--c-text-strong)] truncate">
                {originalAuthorName}
                {post.media.length > 1 && (
                  <span className="font-normal text-[var(--c-text-dim)] tabular-nums">
                    {' '}· {post.media.length} items
                  </span>
                )}
              </p>
              <p className="text-xs text-[var(--c-text-muted)] line-clamp-2 mt-0.5 break-words">
                {originalText || (firstMedia?.type === 'video' ? 'Video post' : 'Photo post')}
              </p>
            </div>
          </div>

          {/* In-app Conect sharing: Story & Feed (keeps original text) */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--c-text-muted)]">Share on Conect</p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleShareToFeed()}
                className="min-h-[58px] px-3 py-2.5 rounded-2xl bg-[#1c7c0f] hover:bg-[#229613] disabled:opacity-60 text-white flex items-center gap-2.5 text-left cursor-pointer transition-colors"
              >
                <span className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                  {busyAction === 'feed' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Repeat2 className="w-4 h-4" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold leading-tight whitespace-nowrap">
                    Your feed
                  </span>
                  <span className="block text-[11px] text-white/80 truncate">
                    Keeps original text
                  </span>
                </span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null || !hasMedia}
                onClick={() => void handleShareToStory()}
                className="min-h-[58px] px-3 py-2.5 rounded-2xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] disabled:opacity-50 disabled:cursor-not-allowed text-[var(--c-text-strong)] flex items-center gap-2.5 text-left cursor-pointer transition-colors"
              >
                <span className="w-9 h-9 rounded-full bg-[#1c7c0f]/15 text-[var(--c-accent-bright)] flex items-center justify-center shrink-0">
                  {busyAction === 'story' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CirclePlus className="w-4 h-4" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold leading-tight whitespace-nowrap">
                    Your story
                  </span>
                  <span className="block text-[11px] text-[var(--c-text-dim)] truncate">
                    {hasMedia ? 'Photo/video · 24h' : 'Needs photo or video'}
                  </span>
                </span>
              </button>
            </div>
          </div>

          {/* All invite apps */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--c-text-muted)]">Send to apps</p>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="h-9 px-3 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-xs font-semibold text-[var(--c-text)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--c-accent-bright)]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy text & link</span>
                  </>
                )}
              </button>
            </div>

            <ShareAppsGrid
              title={`${originalAuthorName} on Conect`}
              text={externalText}
              url={originUrl}
              copiedFeedback="Post text & link copied — paste it anywhere to share."
              instagramFeedback="Original text & link copied — paste it in Instagram DM or Story."
              tiktokFeedback="Original text & link copied — paste it in TikTok messages or bio."
              contactsFallbackFeedback="Direct phone contact picker works in Android Chrome; original text copied — tap SMS below to pick contacts."
              onStatus={setStatusMsg}
              onShared={countShareOnce}
            />
          </div>

          {errorMsg && (
            <p className="text-xs text-[var(--c-warn-text)] bg-[var(--c-warn-bg)] rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}
          {statusMsg && !errorMsg && (
            <p className="text-xs text-[var(--c-text-muted)] bg-[var(--c-raised)] rounded-lg px-3 py-2">
              {statusMsg}
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
