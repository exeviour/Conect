import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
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
import type { CloudComment, CloudPost, MediaRect, PublicProfile } from '../types';
import {
  addPostComment,
  incrementPostShare,
  isPostLikedByUser,
  submitContentReport,
  subscribePostComments,
  toggleBookmark,
  togglePostLike,
} from '../services/firestore';
import { downloadRemoteMedia } from '../services/media';
import { getPublicAppOrigin } from '../utils/storage';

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

interface MediaPostSlideProps {
  post: CloudPost;
  isActive: boolean;
  initialMediaIndex: number;
  authorProfile?: PublicProfile;
  isLiked: boolean;
  isSaved: boolean;
  onToggleLike: () => void;
  onToggleSave: () => void;
  onOpenComments: () => void;
  onShare: (mediaIndex: number) => void;
  onOpenMenu: (mediaIndex: number) => void;
  onOpenUser: () => void;
  onClose: () => void;
}

function MediaPostSlide({
  post,
  isActive,
  initialMediaIndex,
  authorProfile,
  isLiked,
  isSaved,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onShare,
  onOpenMenu,
  onOpenUser,
  onClose,
}: MediaPostSlideProps) {
  const media = post.media || [];
  const scrollerRef = useRef<HTMLDivElement>(null);
  const slideRef = useRef<HTMLDivElement>(null);
  const lastPlayEventRef = useRef(0);
  const [mediaIdx, setMediaIdx] = useState(
    Math.min(Math.max(0, initialMediaIndex), Math.max(0, media.length - 1))
  );
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [portraitVideos, setPortraitVideos] = useState<Record<number, boolean>>({});
  const [photoChromeVisible, setPhotoChromeVisible] = useState(true);
  const [videoBarVisible, setVideoBarVisible] = useState(false);

  const authorName = authorProfile?.displayName || post.authorName;
  const caption = post.text || '';
  const hasMultipleLines = /\r?\n/.test(caption);
  const isLongCaption = hasMultipleLines || caption.length > 85;
  const activeIsVideo = media[mediaIdx]?.type === 'video';

  useEffect(() => {
    const el = scrollerRef.current;
    if (el && initialMediaIndex > 0 && media.length > 1) {
      el.style.scrollSnapType = 'none';
      el.scrollLeft = initialMediaIndex * el.clientWidth;
      requestAnimationFrame(() => {
        el.style.scrollSnapType = '';
      });
    }
  }, [initialMediaIndex, media.length]);

  const handleVideoTap = () => {
    if (Date.now() - lastPlayEventRef.current < 250) return;
    setVideoBarVisible((v) => !v);
  };

  const handleVideoPlay = () => {
    lastPlayEventRef.current = Date.now();
    setVideoBarVisible(false);
  };

  const handleVideoPause = () => {
    lastPlayEventRef.current = Date.now();
    setVideoBarVisible(true);
  };

  useEffect(() => {
    const root = slideRef.current;
    if (!root) return;
    root.querySelectorAll('video').forEach((v, i) => {
      const shouldPlay = isActive && (media.length <= 1 || i === mediaIdx);
      if (shouldPlay) {
        v.play().catch(() => {});
      } else {
        v.pause();
      }
    });
    if (!isActive) {
      setVideoBarVisible(false);
    }
  }, [isActive, mediaIdx, media.length]);

  const topChromeVisible = activeIsVideo ? true : photoChromeVisible;
  const bottomBarVisible = activeIsVideo ? videoBarVisible : photoChromeVisible;

  const handleHorizontalScroll = () => {
    const el = scrollerRef.current;
    if (!el || !el.clientWidth) return;
    const nextIdx = Math.round(el.scrollLeft / el.clientWidth);
    if (nextIdx !== mediaIdx) {
      setMediaIdx(nextIdx);
    }
  };

  return (
    <div
      ref={slideRef}
      className="relative flex-none w-full h-full snap-start snap-always bg-black text-white overflow-hidden"
    >
      {/* Full-screen media canvas */}
      {media.length > 1 ? (
        <div
          ref={scrollerRef}
          onScroll={handleHorizontalScroll}
          className="w-full h-full flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
        >
          {media.map((item, i) => (
            <div
              key={`${item.url.slice(0, 32)}-${i}`}
              className="flex-none w-full h-full flex items-center justify-center snap-start snap-always"
            >
              {item.type === 'video' ? (
                <video
                  src={`${item.url}#t=0.1`}
                  controls
                  loop
                  playsInline
                  preload={isActive ? 'auto' : 'metadata'}
                  onClick={handleVideoTap}
                  onPlay={handleVideoPlay}
                  onPause={handleVideoPause}
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    if (v.videoHeight > v.videoWidth) {
                      setPortraitVideos((p) => ({ ...p, [i]: true }));
                    }
                  }}
                  className={`w-full h-full bg-black ${
                    portraitVideos[i] ? 'object-cover' : 'object-contain'
                  }`}
                />
              ) : (
                <img
                  src={item.url}
                  alt={post.text || 'Shared photo'}
                  referrerPolicy="no-referrer"
                  onClick={() => setPhotoChromeVisible((v) => !v)}
                  className="w-full h-full object-contain select-none cursor-pointer"
                />
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          {media[0]?.type === 'video' ? (
            <video
              src={`${media[0].url}#t=0.1`}
              controls
              loop
              playsInline
              preload={isActive ? 'auto' : 'metadata'}
              onClick={handleVideoTap}
              onPlay={handleVideoPlay}
              onPause={handleVideoPause}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoHeight > v.videoWidth) {
                  setPortraitVideos((p) => ({ ...p, 0: true }));
                }
              }}
              className={`w-full h-full bg-black ${
                portraitVideos[0] ? 'object-cover' : 'object-contain'
              }`}
            />
          ) : media[0] ? (
            <img
              src={media[0].url}
              alt={post.text || 'Shared photo'}
              referrerPolicy="no-referrer"
              onClick={() => setPhotoChromeVisible((v) => !v)}
              className="w-full h-full object-contain select-none cursor-pointer"
            />
          ) : null}
        </div>
      )}

      {/* Floating top controls */}
      <div
        className={`pointer-events-none absolute top-0 inset-x-0 z-10 flex items-center justify-between px-2.5 pt-[max(0.65rem,env(safe-area-inset-top))] pb-4 bg-gradient-to-b from-black/60 to-transparent transition-opacity duration-200 ${
          topChromeVisible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Back to feed"
          className={`${
            topChromeVisible ? 'pointer-events-auto' : 'pointer-events-none'
          } w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer`}
        >
          <ArrowLeft className="w-6 h-6 drop-shadow" />
        </button>

        {media.length > 1 && (
          <span className="px-2.5 py-0.5 rounded-full bg-black/50 text-xs font-medium text-white/90 tabular-nums">
            {mediaIdx + 1} / {media.length}
          </span>
        )}

        <button
          type="button"
          onClick={() => onOpenMenu(mediaIdx)}
          aria-label="More options"
          title="More options"
          className={`${
            topChromeVisible ? 'pointer-events-auto' : 'pointer-events-none'
          } w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer`}
        >
          <MoreVertical className="w-6 h-6 drop-shadow" />
        </button>
      </div>

      {/* Floating Facebook-style translucent bottom overlay (hidden while video plays; shown on tap/pause) */}
      <div
        className={`pointer-events-none absolute bottom-0 inset-x-0 z-10 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-10 transition-opacity duration-200 ${
          activeIsVideo
            ? 'pb-[max(3.75rem,calc(env(safe-area-inset-bottom)+3rem))]'
            : 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'
        } ${bottomBarVisible ? 'opacity-100' : 'opacity-0'}`}
      >
        <div
          className={`${
            bottomBarVisible ? 'pointer-events-auto' : 'pointer-events-none'
          } space-y-2`}
        >
          <button
            type="button"
            onClick={onOpenUser}
            className="block text-[15px] font-bold text-white hover:underline truncate drop-shadow cursor-pointer"
          >
            {authorName}
          </button>

          {caption && (
            <div className="max-h-36 overflow-y-auto">
              <p
                onClick={() => {
                  if (isLongCaption) setCaptionExpanded((e) => !e);
                }}
                className={`text-[14px] text-white/95 leading-snug break-words drop-shadow ${
                  captionExpanded ? 'whitespace-pre-wrap' : 'line-clamp-2'
                } ${isLongCaption ? 'cursor-pointer' : ''}`}
              >
                {caption}
              </p>
              {isLongCaption && (
                <button
                  type="button"
                  onClick={() => setCaptionExpanded((e) => !e)}
                  className="text-xs font-semibold text-white/80 hover:text-white mt-0.5 cursor-pointer"
                >
                  {captionExpanded ? 'See less' : '... See more'}
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={onToggleLike}
              aria-label="Like"
              className={`flex items-center gap-1.5 min-h-[38px] px-2 rounded-lg text-[13px] font-medium cursor-pointer ${
                isLiked ? 'text-[var(--c-accent-bright)]' : 'text-white/95 hover:bg-white/10'
              }`}
            >
              <ThumbsUp className={`w-5 h-5 ${isLiked ? 'fill-[var(--c-accent-bright)]/25' : ''}`} />
              <span className="tabular-nums">{post.likesCount}</span>
            </button>

            <button
              type="button"
              onClick={onOpenComments}
              aria-label="Comment"
              className="flex items-center gap-1.5 min-h-[38px] px-2 rounded-lg text-[13px] font-medium text-white/95 hover:bg-white/10 cursor-pointer"
            >
              <MessageCircle className="w-5 h-5" />
              <span className="tabular-nums">{post.commentsCount}</span>
            </button>

            <button
              type="button"
              onClick={() => onShare(mediaIdx)}
              aria-label="Share"
              className="flex items-center gap-1.5 min-h-[38px] px-2 rounded-lg text-[13px] font-medium text-white/95 hover:bg-white/10 cursor-pointer"
            >
              <Share2 className="w-5 h-5" />
              <span className="tabular-nums">{post.sharesCount}</span>
            </button>

            <button
              type="button"
              onClick={onToggleSave}
              aria-label="Save post"
              className={`flex items-center justify-center min-h-[38px] min-w-[38px] px-2 rounded-lg cursor-pointer ${
                isSaved ? 'text-[var(--c-accent-bright)]' : 'text-white/95 hover:bg-white/10'
              }`}
            >
              <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-[var(--c-accent-bright)]/25' : ''}`} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface MediaViewerProps {
  posts: CloudPost[];
  initialPostIndex?: number;
  initialIndex?: number;
  originRect?: MediaRect;
  me: PublicProfile;
  profilesMap: Record<string, PublicProfile>;
  savedPostIds: Set<string>;
  onClose: () => void;
  onOpenUser: (uid: string) => void;
}

export function MediaViewer({
  posts,
  initialPostIndex = 0,
  initialIndex = 0,
  originRect,
  me,
  profilesMap,
  savedPostIds,
  onClose,
  onOpenUser,
}: MediaViewerProps) {
  const verticalRef = useRef<HTMLDivElement>(null);
  const safeInitialPostIdx = Math.min(
    Math.max(0, initialPostIndex),
    Math.max(0, posts.length - 1)
  );
  const [postIndex, setPostIndex] = useState(safeInitialPostIdx);
  const [stageEntered, setStageEntered] = useState(!originRect);
  const [closing, setClosing] = useState(false);
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [likeBusyId, setLikeBusyId] = useState('');
  const [menuTarget, setMenuTarget] = useState<{ post: CloudPost; mediaIndex: number } | null>(
    null
  );
  const [commentsPostId, setCommentsPostId] = useState<string | null>(null);
  const [comments, setComments] = useState<CloudComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [toast, setToast] = useState('');

  const initialTransform = useMemo(() => {
    if (!originRect || typeof window === 'undefined') return 'translate3d(0,0,0) scale(1)';
    const vw = window.innerWidth || 390;
    const vh = window.innerHeight || 844;
    const cx = originRect.left + originRect.width / 2;
    const cy = originRect.top + originRect.height / 2;
    const dx = cx - vw / 2;
    const dy = cy - vh / 2;
    const scale = Math.min(
      0.95,
      Math.max(0.4, Math.min(originRect.width / vw, originRect.height / vh))
    );
    return `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
  }, [originRect]);

  useEffect(() => {
    if (!originRect) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setStageEntered(true);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [originRect]);

  const handleRequestClose = () => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(() => {
      onClose();
    }, 180);
  };

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 2600);
  };

  useEffect(() => {
    const el = verticalRef.current;
    if (el && safeInitialPostIdx > 0) {
      el.style.scrollSnapType = 'none';
      el.scrollTop = safeInitialPostIdx * el.clientHeight;
      requestAnimationFrame(() => {
        el.style.scrollSnapType = '';
      });
    }
  }, [safeInitialPostIdx]);

  const activePost = posts[postIndex] || posts[0];

  useEffect(() => {
    if (!activePost) return;
    let active = true;
    void isPostLikedByUser(activePost.id, me.uid).then((yes) => {
      if (active) setLikedMap((m) => ({ ...m, [activePost.id]: yes }));
    });
    return () => {
      active = false;
    };
  }, [activePost?.id, me.uid]);

  useEffect(() => {
    if (!commentsPostId) return;
    return subscribePostComments(commentsPostId, setComments);
  }, [commentsPostId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (menuTarget) setMenuTarget(null);
        else if (commentsPostId) setCommentsPostId(null);
        else handleRequestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleVerticalScroll = () => {
    const el = verticalRef.current;
    if (!el || !el.clientHeight) return;
    const nextIdx = Math.round(el.scrollTop / el.clientHeight);
    if (nextIdx !== postIndex && nextIdx >= 0 && nextIdx < posts.length) {
      setPostIndex(nextIdx);
    }
  };

  const handleToggleLike = async (post: CloudPost) => {
    if (likeBusyId === post.id) return;
    setLikeBusyId(post.id);
    const prev = Boolean(likedMap[post.id]);
    setLikedMap((m) => ({ ...m, [post.id]: !prev }));
    try {
      await togglePostLike(post.id, me.uid, prev);
    } catch {
      setLikedMap((m) => ({ ...m, [post.id]: prev }));
      showToast('Could not update like.');
    } finally {
      setLikeBusyId('');
    }
  };

  const handleToggleSave = async (post: CloudPost) => {
    const isSaved = savedPostIds.has(post.id);
    try {
      await toggleBookmark(me.uid, 'post', post.id, isSaved);
      showToast(isSaved ? 'Removed from saved.' : 'Saved.');
    } catch {
      showToast('Could not save.');
    }
  };

  const handleShareExternal = async (post: CloudPost, mediaIdx: number) => {
    const authorName = profilesMap[post.authorId]?.displayName || post.authorName;
    const activeMedia = post.media?.[mediaIdx];
    const shareText = `${authorName} on Conect${post.text ? `: ${post.text}` : ''}`;
    try {
      if (navigator.share) {
        await navigator.share({
          text: shareText,
          url: activeMedia?.url?.startsWith('http') ? activeMedia.url : getPublicAppOrigin(),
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

  const handleSaveToPhone = async (post: CloudPost, mediaIdx: number) => {
    const activeMedia = post.media?.[mediaIdx];
    if (!activeMedia) return;
    const ok = await downloadRemoteMedia(activeMedia.url, `conect-${post.id}-${mediaIdx + 1}`);
    showToast(ok ? 'Saved to your device storage.' : 'Could not save file on this device.');
  };

  const handleReport = async (post: CloudPost, mediaIdx: number) => {
    const isVideo = post.media?.[mediaIdx]?.type === 'video';
    try {
      await submitContentReport(
        me.uid,
        isVideo ? 'reel' : 'post',
        post.id,
        `User reported ${isVideo ? 'video' : 'photo'}`
      );
      showToast(`Thanks, we received your report for this ${isVideo ? 'video' : 'photo'}.`);
    } catch {
      showToast('Could not submit report right now.');
    }
  };

  const handleSendComment = async () => {
    if (!commentsPostId) return;
    const t = commentText.trim();
    if (!t) return;
    setCommentText('');
    try {
      await addPostComment(commentsPostId, me, t);
    } catch {
      showToast('Could not send comment.');
    }
  };

  const visible = stageEntered && !closing;

  return (
    <div className="fixed inset-0 z-50 text-white">
      <div
        className={`fixed inset-0 bg-black transition-opacity duration-200 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <div
        style={{
          transform: visible ? 'translate3d(0,0,0) scale(1)' : initialTransform,
          opacity: visible ? 1 : 0.2,
          transition:
            'transform 230ms cubic-bezier(0.22, 1, 0.36, 1), opacity 190ms ease-out',
        }}
        className="relative w-full h-full"
      >
        <div
          ref={verticalRef}
          onScroll={handleVerticalScroll}
          className="w-full h-full overflow-y-auto snap-y snap-mandatory no-scrollbar"
        >
          {posts.map((post, idx) => (
            <MediaPostSlide
              key={post.id}
              post={post}
              isActive={idx === postIndex}
              initialMediaIndex={idx === safeInitialPostIdx ? initialIndex : 0}
              authorProfile={profilesMap[post.authorId]}
              isLiked={Boolean(likedMap[post.id])}
              isSaved={savedPostIds.has(post.id)}
              onToggleLike={() => void handleToggleLike(post)}
              onToggleSave={() => void handleToggleSave(post)}
              onOpenComments={() => setCommentsPostId(post.id)}
              onShare={(mIdx) => void handleShareExternal(post, mIdx)}
              onOpenMenu={(mIdx) => setMenuTarget({ post, mediaIndex: mIdx })}
              onOpenUser={() => onOpenUser(post.authorId)}
              onClose={handleRequestClose}
            />
          ))}
        </div>
      </div>

      {toast && (
        <div className="pointer-events-none fixed left-1/2 -translate-x-1/2 top-16 z-[70] bg-[var(--c-surface)] border border-[var(--c-line-input)] text-[var(--c-text)] text-xs font-medium px-4 py-2 rounded-full shadow-lg whitespace-nowrap">
          {toast}
        </div>
      )}

      {commentsPostId && (
        <div
          className="fixed inset-0 z-[55] bg-black/50 flex flex-col justify-end"
          onClick={() => setCommentsPostId(null)}
        >
          <div
            className="max-h-[60%] bg-[var(--c-surface)] border-t border-[var(--c-line)] rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-white">Comments ({comments.length})</span>
              <button
                type="button"
                onClick={() => setCommentsPostId(null)}
                aria-label="Close comments"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--c-text-dim)] hover:text-[var(--c-text-strong)] cursor-pointer"
              >
                <X className="w-4 h-4" />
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
        </div>
      )}

      {menuTarget && (
        <MediaMenuSheet
          isVideo={menuTarget.post.media?.[menuTarget.mediaIndex]?.type === 'video'}
          onSaveToPhone={() => {
            const t = menuTarget;
            setMenuTarget(null);
            void handleSaveToPhone(t.post, t.mediaIndex);
          }}
          onShareExternal={() => {
            const t = menuTarget;
            setMenuTarget(null);
            void handleShareExternal(t.post, t.mediaIndex);
          }}
          onReport={() => {
            const t = menuTarget;
            setMenuTarget(null);
            void handleReport(t.post, t.mediaIndex);
          }}
          onClose={() => setMenuTarget(null)}
        />
      )}
    </div>
  );
}
