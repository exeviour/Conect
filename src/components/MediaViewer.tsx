import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Download,
  Forward,
  MessageCircle,
  MessageSquareWarning,
  MoreVertical,
  Share2,
  ThumbsUp,
  X,
} from 'lucide-react';
import type { CloudComment, CloudPost, PublicProfile } from '../types';
import {
  addPostComment,
  incrementPostShare,
  submitContentReport,
  subscribePostComments,
} from '../services/firestore';
import { downloadRemoteMedia } from '../services/media';
import { formatShortDate } from '../utils/storage';
import { Avatar } from './Avatar';

interface MediaMenuSheetProps {
  isVideo: boolean;
  onSaveToPhone: () => void;
  onShareExternal: () => void;
  onReport: () => void;
  onClose: () => void;
}

export function MediaMenuSheet({
  isVideo,
  onSaveToPhone,
  onShareExternal,
  onReport,
  onClose,
}: MediaMenuSheetProps) {
  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/55"
      onClick={onClose}
    >
      <div
        className="bg-[var(--c-surface)] border-t border-[var(--c-line)] rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))] pt-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[var(--c-border-hover)] mx-auto mb-2" />

        <button
          type="button"
          onClick={onSaveToPhone}
          className="w-full flex items-center gap-4 px-5 py-3.5 text-left text-[15px] font-medium text-[var(--c-text)] hover:bg-[var(--c-raised)] transition-colors cursor-pointer"
        >
          <Download className="w-5 h-5 text-[var(--c-text)] shrink-0" />
          <span>Save to phone</span>
        </button>

        <button
          type="button"
          onClick={onShareExternal}
          className="w-full flex items-center gap-4 px-5 py-3.5 text-left text-[15px] font-medium text-[var(--c-text)] hover:bg-[var(--c-raised)] transition-colors cursor-pointer"
        >
          <Forward className="w-5 h-5 text-[var(--c-text)] shrink-0" />
          <span>Share external</span>
        </button>

        <button
          type="button"
          onClick={onReport}
          className="w-full flex items-center gap-4 px-5 py-3.5 text-left text-[15px] font-medium text-[var(--c-text)] hover:bg-[var(--c-raised)] transition-colors cursor-pointer"
        >
          <MessageSquareWarning className="w-5 h-5 text-[var(--c-text)] shrink-0" />
          <span>{isVideo ? 'Report video' : 'Report photo'}</span>
        </button>
      </div>
    </div>
  );
}

interface MediaViewerProps {
  post: CloudPost;
  initialIndex?: number;
  me: PublicProfile;
  authorProfile?: PublicProfile;
  isLiked: boolean;
  isSaved: boolean;
  onToggleLike: () => void;
  onToggleSave: () => void;
  onClose: () => void;
  onOpenUser: (uid: string) => void;
}

export function MediaViewer({
  post,
  initialIndex = 0,
  me,
  authorProfile,
  isLiked,
  isSaved,
  onToggleLike,
  onToggleSave,
  onClose,
  onOpenUser,
}: MediaViewerProps) {
  const media = post.media || [];
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(initialIndex);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<CloudComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [captionExpanded, setCaptionExpanded] = useState(false);

  const activeMedia = media[index];
  const activeIsVideo = activeMedia?.type === 'video';
  const authorName = authorProfile?.displayName || post.authorName;
  const authorAvatar = authorProfile?.avatarUrl || post.authorAvatar;

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 2600);
  };

  useEffect(() => {
    const el = scrollerRef.current;
    if (el && initialIndex > 0) {
      el.scrollLeft = initialIndex * el.clientWidth;
    }
  }, [initialIndex]);

  useEffect(() => {
    if (!commentsOpen) return;
    return subscribePostComments(post.id, setComments);
  }, [commentsOpen, post.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (menuOpen) setMenuOpen(false);
        else if (commentsOpen) setCommentsOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen, commentsOpen, onClose]);

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el || !el.clientWidth) return;
    const nextIdx = Math.round(el.scrollLeft / el.clientWidth);
    if (nextIdx !== index) {
      setIndex(nextIdx);
      el.querySelectorAll('video').forEach((v, i) => {
        if (i !== nextIdx) v.pause();
      });
    }
  };

  const handleSaveToPhone = async () => {
    setMenuOpen(false);
    if (!activeMedia) return;
    const ok = await downloadRemoteMedia(activeMedia.url, `conect-${post.id}-${index + 1}`);
    showToast(ok ? 'Saved to your device storage.' : 'Could not save file on this device.');
  };

  const handleShareExternal = async () => {
    setMenuOpen(false);
    const shareText = `${authorName} on Conect${post.text ? `: ${post.text}` : ''}`;
    try {
      if (navigator.share) {
        await navigator.share({
          text: shareText,
          url: activeMedia?.url?.startsWith('http') ? activeMedia.url : window.location.origin,
        });
        void incrementPostShare(post.id);
        return;
      }
    } catch {
      // Fall through to clipboard copy
    }
    try {
      await navigator.clipboard.writeText(shareText);
      void incrementPostShare(post.id);
      showToast('Copied text to share.');
    } catch {
      showToast('Could not share on this device.');
    }
  };

  const handleReport = async () => {
    setMenuOpen(false);
    try {
      await submitContentReport(
        me.uid,
        activeIsVideo ? 'reel' : 'post',
        post.id,
        `User reported ${activeIsVideo ? 'video' : 'photo'}`
      );
      showToast(`Thanks, we received your report for this ${activeIsVideo ? 'video' : 'photo'}.`);
    } catch {
      showToast('Could not submit report right now.');
    }
  };

  const handleSendComment = async () => {
    const t = commentText.trim();
    if (!t) return;
    setCommentText('');
    try {
      await addPostComment(post.id, me, t);
    } catch {
      showToast('Could not send comment.');
    }
  };

  const caption = post.text || '';
  const hasMultipleLines = /\r?\n/.test(caption);
  const isLongCaption = hasMultipleLines || caption.length > 60;
  const firstLine = caption.split(/\r?\n/).find((l) => l.trim().length > 0) || caption;

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col text-white">
      <div className="shrink-0 flex items-center justify-between px-2 py-2 bg-gradient-to-b from-black/80 to-transparent z-10">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
        >
          <X className="w-6 h-6" />
        </button>

        {media.length > 1 && (
          <span className="text-xs font-medium text-white/80 tabular-nums">
            {index + 1} / {media.length}
          </span>
        )}

        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="More options"
          title="More options"
          className="w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
        >
          <MoreVertical className="w-6 h-6" />
        </button>
      </div>

      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
      >
        {media.map((item, i) => (
          <div
            key={`${item.url.slice(0, 32)}-${i}`}
            className="flex-none w-full h-full flex items-center justify-center snap-start"
          >
            {item.type === 'video' ? (
              <video
                src={`${item.url}#t=0.1`}
                controls
                playsInline
                preload="metadata"
                className="w-full max-h-full object-contain bg-black"
              />
            ) : (
              <img
                src={item.url}
                alt={post.text || 'Shared photo'}
                className="w-full max-h-full object-contain"
              />
            )}
          </div>
        ))}
      </div>

      {toast && (
        <div className="pointer-events-none fixed left-1/2 -translate-x-1/2 top-16 z-[70] bg-[var(--c-surface)] border border-[var(--c-line-input)] text-[var(--c-text)] text-xs font-medium px-4 py-2 rounded-full shadow-lg whitespace-nowrap">
          {toast}
        </div>
      )}

      <div className="shrink-0 bg-gradient-to-t from-black via-black/90 to-black/40 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenUser(post.authorId);
            }}
            className="shrink-0 rounded-full cursor-pointer"
          >
            <Avatar name={authorName} src={authorAvatar} size="sm" />
          </button>
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenUser(post.authorId);
              }}
              className="block text-sm font-bold text-white hover:underline truncate cursor-pointer"
            >
              {authorName}
            </button>
            <p className="text-[11px] text-white/70">{formatShortDate(post.createdAtMs)}</p>
          </div>
        </div>

        {caption && (
          <div className="max-h-40 overflow-y-auto">
            <p
              className={`text-sm text-white/95 leading-relaxed break-words ${
                captionExpanded ? 'whitespace-pre-wrap' : 'truncate'
              }`}
            >
              {captionExpanded ? caption : firstLine}
            </p>
            {isLongCaption && (
              <button
                type="button"
                onClick={() => setCaptionExpanded((e) => !e)}
                className="mt-0.5 text-xs font-semibold text-[var(--c-accent-text)] hover:underline cursor-pointer"
              >
                {captionExpanded ? 'Show less' : 'Show more'}
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-white/15 pt-1.5">
          <button
            type="button"
            onClick={onToggleLike}
            aria-label="Like"
            className={`flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-lg text-sm font-medium cursor-pointer ${
              isLiked ? 'text-[var(--c-accent-bright)]' : 'text-white/90 hover:bg-white/10'
            }`}
          >
            <ThumbsUp className={`w-5 h-5 ${isLiked ? 'fill-[var(--c-accent-bright)]/25' : ''}`} />
            <span className="tabular-nums">{post.likesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setCommentsOpen((o) => !o)}
            aria-label="Comment"
            className="flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-lg text-sm font-medium text-white/90 hover:bg-white/10 cursor-pointer"
          >
            <MessageCircle className="w-5 h-5" />
            <span className="tabular-nums">{post.commentsCount}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleShareExternal()}
            aria-label="Share"
            className="flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-lg text-sm font-medium text-white/90 hover:bg-white/10 cursor-pointer"
          >
            <Share2 className="w-5 h-5" />
            <span className="tabular-nums">{post.sharesCount}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSave}
            aria-label="Save post"
            className={`flex items-center justify-center min-h-[40px] min-w-[40px] px-2 rounded-lg cursor-pointer ${
              isSaved ? 'text-[var(--c-accent-bright)]' : 'text-white/90 hover:bg-white/10'
            }`}
          >
            <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-[var(--c-accent-bright)]/25' : ''}`} />
          </button>
        </div>
      </div>

      {commentsOpen && (
        <div className="fixed inset-x-0 bottom-0 z-[55] max-h-[60%] bg-[var(--c-surface)] border-t border-[var(--c-line)] rounded-t-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white">Comments ({comments.length})</span>
            <button
              type="button"
              onClick={() => setCommentsOpen(false)}
              className="text-xs text-[var(--c-text-dim)] hover:text-[var(--c-text-strong)] cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-2">
            {comments.length === 0 ? (
              <p className="text-xs text-[var(--c-text-dim)]">No comments yet.</p>
            ) : (
              comments.map((m) => (
                <p key={m.id} className="bg-[var(--c-raised)] rounded-xl px-3 py-2 text-sm text-[var(--c-text)]">
                  <strong className="mr-1.5">{m.authorName}</strong>
                  {m.text}
                </p>
              ))
            )}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSendComment();
              }}
              placeholder="Write a comment"
              className="flex-1 min-w-0 h-10 px-3.5 rounded-lg bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-white placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />
            <button
              type="button"
              onClick={() => void handleSendComment()}
              className="h-10 px-4 rounded-lg bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
            >
              Send
            </button>
          </div>
        </div>
      )}

      {menuOpen && (
        <MediaMenuSheet
          isVideo={activeIsVideo}
          onSaveToPhone={() => void handleSaveToPhone()}
          onShareExternal={() => void handleShareExternal()}
          onReport={() => void handleReport()}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </div>
  );
}
