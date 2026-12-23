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
import type { PostItem } from '../types';
import { downloadMediaFile, formatShortDate, getBlobUrl, isVideoBlob } from '../utils/storage';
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
        className="bg-[#202124] border-t border-[#34373c] rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))] pt-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[#4a4d54] mx-auto mb-2" />

        <button
          type="button"
          onClick={onSaveToPhone}
          className="w-full flex items-center gap-4 px-5 py-3.5 text-left text-[15px] font-medium text-[#e8e9eb] hover:bg-[#2a2c30] transition-colors cursor-pointer"
        >
          <Download className="w-5 h-5 text-[#e8e9eb] shrink-0" />
          <span>Save to phone</span>
        </button>

        <button
          type="button"
          onClick={onShareExternal}
          className="w-full flex items-center gap-4 px-5 py-3.5 text-left text-[15px] font-medium text-[#e8e9eb] hover:bg-[#2a2c30] transition-colors cursor-pointer"
        >
          <Forward className="w-5 h-5 text-[#e8e9eb] shrink-0" />
          <span>Share external</span>
        </button>

        <button
          type="button"
          onClick={onReport}
          className="w-full flex items-center gap-4 px-5 py-3.5 text-left text-[15px] font-medium text-[#e8e9eb] hover:bg-[#2a2c30] transition-colors cursor-pointer"
        >
          <MessageSquareWarning className="w-5 h-5 text-[#e8e9eb] shrink-0" />
          <span>{isVideo ? 'Report video' : 'Report photo'}</span>
        </button>
      </div>
    </div>
  );
}

interface MediaViewerProps {
  post: PostItem;
  initialIndex?: number;
  userName: string;
  avatarSrc?: string;
  onClose: () => void;
  onOpenProfile: () => void;
  onUpdatePost: (post: PostItem) => Promise<boolean>;
}

export function MediaViewer({
  post,
  initialIndex = 0,
  userName,
  avatarSrc,
  onClose,
  onOpenProfile,
  onUpdatePost,
}: MediaViewerProps) {
  const files = post.files && post.files.length > 0 ? post.files : post.file ? [post.file] : [];
  const totalCount = files.length > 0 ? files.length : post.pic ? 1 : 0;

  const scrollerRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(initialIndex);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [captionExpanded, setCaptionExpanded] = useState(false);

  const activeFile = files[index];
  const activeIsVideo = isVideoBlob(activeFile);
  const authorName = post.n || userName;
  const comments = post.comments || [];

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

  const handleSaveToPhone = () => {
    setMenuOpen(false);
    const ok = downloadMediaFile(activeFile, post.pic, `conect-${post.at}-${index + 1}`);
    showToast(ok ? 'Saved to your device storage.' : 'Could not save file on this device.');
  };

  const handleShareExternal = async () => {
    setMenuOpen(false);
    const shareText = `${authorName} on Conect${post.t ? `: ${post.t}` : ''}`;
    try {
      if (navigator.share) {
        if (activeFile instanceof File && navigator.canShare?.({ files: [activeFile] })) {
          await navigator.share({ files: [activeFile], text: shareText });
        } else {
          await navigator.share({ text: shareText });
        }
        onUpdatePost({ ...post, shares: (post.shares || 0) + 1 });
        return;
      }
    } catch {
      // Fall through to clipboard copy if share sheet dismissed/unsupported
    }
    try {
      await navigator.clipboard.writeText(shareText);
      onUpdatePost({ ...post, shares: (post.shares || 0) + 1 });
      showToast('Copied link text to share.');
    } catch {
      showToast('Could not share on this device.');
    }
  };

  const handleReport = () => {
    setMenuOpen(false);
    showToast(`Thanks, we received your report for this ${activeIsVideo ? 'video' : 'photo'}.`);
  };

  const handleSendComment = () => {
    const t = commentText.trim();
    if (!t) return;
    const nextComments = [...comments, { n: userName, t, at: Date.now() }];
    onUpdatePost({ ...post, comments: nextComments });
    setCommentText('');
  };

  const caption = post.t || '';
  const hasMultipleLines = /\r?\n/.test(caption);
  const isLongCaption = hasMultipleLines || caption.length > 60;
  const firstLine = caption.split(/\r?\n/).find((l) => l.trim().length > 0) || caption;

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col text-white">
      {/* Top bar: X on left, 3 dots on right */}
      <div className="shrink-0 flex items-center justify-between px-2 py-2 bg-gradient-to-b from-black/80 to-transparent z-10">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
        >
          <X className="w-6 h-6" />
        </button>

        {totalCount > 1 && (
          <span className="text-xs font-medium text-white/80 tabular-nums">
            {index + 1} / {totalCount}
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

      {/* Media viewport */}
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
      >
        {files.length > 0 ? (
          files.map((file, i) => {
            const url = getBlobUrl(file);
            const isVideo = isVideoBlob(file);
            return (
              <div
                key={i}
                className="flex-none w-full h-full flex items-center justify-center snap-start"
              >
                {isVideo ? (
                  <video
                    src={`${url}#t=0.1`}
                    controls
                    playsInline
                    preload="metadata"
                    className="w-full max-h-full object-contain bg-black"
                  />
                ) : (
                  <img
                    src={url}
                    alt={post.t || 'Shared photo'}
                    className="w-full max-h-full object-contain"
                  />
                )}
              </div>
            );
          })
        ) : post.pic ? (
          <div className="flex-none w-full h-full flex items-center justify-center snap-start">
            <img
              src={post.pic}
              alt={post.t || 'Shared photo'}
              referrerPolicy="no-referrer"
              className="w-full max-h-full object-contain"
            />
          </div>
        ) : null}
      </div>

      {/* Toast confirmation */}
      {toast && (
        <div className="pointer-events-none fixed left-1/2 -translate-x-1/2 top-16 z-[70] bg-[#202124] border border-[#3d4147] text-[#e8e9eb] text-xs font-medium px-4 py-2 rounded-full shadow-lg whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* Bottom author, caption & action bar overlay */}
      <div className="shrink-0 bg-gradient-to-t from-black via-black/90 to-black/40 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenProfile();
            }}
            className="shrink-0 rounded-full cursor-pointer"
          >
            <Avatar name={authorName} src={avatarSrc} size="sm" />
          </button>
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProfile();
              }}
              className="block text-sm font-bold text-white hover:underline truncate cursor-pointer"
            >
              {authorName}
            </button>
            <p className="text-[11px] text-white/70">{formatShortDate(post.at)}</p>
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
                className="mt-0.5 text-xs font-semibold text-[#9fe08f] hover:underline cursor-pointer"
              >
                {captionExpanded ? 'Show less' : 'Show more'}
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-white/15 pt-1.5">
          <button
            type="button"
            onClick={() => onUpdatePost({ ...post, liked: !post.liked })}
            aria-label="Like"
            className={`flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-lg text-sm font-medium cursor-pointer ${
              post.liked ? 'text-[#6cc85a]' : 'text-white/90 hover:bg-white/10'
            }`}
          >
            <ThumbsUp className={`w-5 h-5 ${post.liked ? 'fill-[#6cc85a]/25' : ''}`} />
            <span className="tabular-nums">{post.liked ? 1 : 0}</span>
          </button>

          <button
            type="button"
            onClick={() => setCommentsOpen((o) => !o)}
            aria-label="Comment"
            className="flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-lg text-sm font-medium text-white/90 hover:bg-white/10 cursor-pointer"
          >
            <MessageCircle className="w-5 h-5" />
            <span className="tabular-nums">{comments.length}</span>
          </button>

          <button
            type="button"
            onClick={handleShareExternal}
            aria-label="Share"
            className="flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-lg text-sm font-medium text-white/90 hover:bg-white/10 cursor-pointer"
          >
            <Share2 className="w-5 h-5" />
            <span className="tabular-nums">{post.shares || 0}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const nextFav = !post.fav;
              onUpdatePost({ ...post, fav: nextFav });
              showToast(nextFav ? 'Added to favorites.' : 'Removed from favorites.');
            }}
            aria-label="Add to favorites"
            className={`flex items-center justify-center min-h-[40px] min-w-[40px] px-2 rounded-lg cursor-pointer ${
              post.fav ? 'text-[#6cc85a]' : 'text-white/90 hover:bg-white/10'
            }`}
          >
            <Bookmark className={`w-5 h-5 ${post.fav ? 'fill-[#6cc85a]/25' : ''}`} />
          </button>
        </div>
      </div>

      {/* Comments drawer */}
      {commentsOpen && (
        <div className="fixed inset-x-0 bottom-0 z-[55] max-h-[60%] bg-[#202124] border-t border-[#34373c] rounded-t-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white">Comments ({comments.length})</span>
            <button
              type="button"
              onClick={() => setCommentsOpen(false)}
              className="text-xs text-[#9aa0a6] hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-2">
            {comments.length === 0 ? (
              <p className="text-xs text-[#9aa0a6]">No comments yet.</p>
            ) : (
              comments.map((m, i) => (
                <p key={i} className="bg-[#2a2c30] rounded-xl px-3 py-2 text-sm text-[#e8e9eb]">
                  <strong className="mr-1.5">{m.n || userName}</strong>
                  {m.t}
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
                if (e.key === 'Enter') handleSendComment();
              }}
              placeholder="Write a comment"
              className="flex-1 min-w-0 h-10 px-3.5 rounded-lg bg-[#2a2c30] border border-[#3d4147] text-sm text-white placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
            />
            <button
              type="button"
              onClick={handleSendComment}
              className="h-10 px-4 rounded-lg bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
            >
              Send
            </button>
          </div>
        </div>
      )}

      {/* 3-dot Options bottom sheet */}
      {menuOpen && (
        <MediaMenuSheet
          isVideo={activeIsVideo}
          onSaveToPhone={handleSaveToPhone}
          onShareExternal={handleShareExternal}
          onReport={handleReport}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </div>
  );
}
