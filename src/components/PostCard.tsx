import { useEffect, useRef, useState } from 'react';
import { Bookmark, MessageCircle, Play, Share2, ThumbsUp, Trash2 } from 'lucide-react';
import type { CloudComment, CloudPost, MediaEntry, MediaRect, PublicProfile } from '../types';
import {
  addPostComment,
  deleteCloudPost,
  incrementPostShare,
  isPostLikedByUser,
  subscribePostComments,
  toggleBookmark,
  togglePostLike,
} from '../services/firestore';
import { formatShortDate } from '../utils/storage';
import { Avatar } from './Avatar';
import { MediaViewer } from './MediaViewer';

interface PostCardProps {
  post: CloudPost;
  me: PublicProfile;
  authorProfile?: PublicProfile;
  isSaved: boolean;
  onOpenUser: (uid: string) => void;
  onOpenMedia?: (post: CloudPost, mediaIndex: number, originRect?: MediaRect) => void;
}

function MediaElement({ item, onOpen }: { item: MediaEntry; onOpen: (rect?: MediaRect) => void }) {
  const sendRect = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    onOpen({ top: r.top, left: r.left, width: r.width, height: r.height });
  };
  if (item.type === 'video') {
    return (
      <button
        type="button"
        onClick={(e) => sendRect(e.currentTarget)}
        aria-label="Play video full screen"
        className="relative w-full block p-0 border-0 bg-black cursor-pointer overflow-hidden"
      >
        <video
          src={`${item.url}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          className="w-full max-h-[600px] object-cover bg-black block pointer-events-none"
        />
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/15">
          <span className="w-14 h-14 rounded-full bg-black/60 backdrop-blur-sm border border-white/25 flex items-center justify-center text-white shadow-lg">
            <Play className="w-7 h-7 fill-white ml-0.5" />
          </span>
        </span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={(e) => sendRect(e.currentTarget)}
      aria-label="View photo"
      className="w-full block p-0 border-0 bg-black cursor-pointer"
    >
      <img
        src={item.url}
        alt="Shared photo"
        referrerPolicy="no-referrer"
        className="w-full max-h-[600px] object-cover bg-black block"
      />
    </button>
  );
}

export function PostCard({
  post,
  me,
  authorProfile,
  isSaved,
  onOpenUser,
  onOpenMedia,
}: PostCardProps) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<CloudComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [feedback, setFeedback] = useState('');
  const [slideIdx, setSlideIdx] = useState(0);
  const [viewerState, setViewerState] = useState<{ index: number; rect?: MediaRect } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const galleryRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);

  const authorName = authorProfile?.displayName || post.authorName;
  const authorAvatar = authorProfile?.avatarUrl || post.authorAvatar;
  const rawText = post.text || '';
  const hasMultipleLines = /\r?\n/.test(rawText);
  const isMine = post.authorId === me.uid;

  useEffect(() => {
    let active = true;
    void isPostLikedByUser(post.id, me.uid).then((yes) => {
      if (active) setLiked(yes);
    });
    return () => {
      active = false;
    };
  }, [post.id, me.uid]);

  useEffect(() => {
    if (!commentsOpen) return;
    return subscribePostComments(post.id, setComments);
  }, [commentsOpen, post.id]);

  useEffect(() => {
    if (expanded) return;
    const el = textRef.current;
    if (!el) {
      setCanExpand(false);
      return;
    }
    const measure = () => {
      setCanExpand(
        hasMultipleLines || el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
      );
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [rawText, hasMultipleLines, expanded]);

  const handleGalleryScroll = () => {
    const el = galleryRef.current;
    if (!el || !el.clientWidth) return;
    setSlideIdx(Math.round(el.scrollLeft / el.clientWidth));
  };

  const handleLike = async () => {
    if (likeBusy) return;
    setLikeBusy(true);
    const prev = liked;
    setLiked(!prev);
    try {
      await togglePostLike(post.id, me.uid, prev);
    } catch {
      setLiked(prev);
      setFeedback('Could not update like.');
    } finally {
      setLikeBusy(false);
    }
  };

  const handleFav = async () => {
    try {
      await toggleBookmark(me.uid, 'post', post.id, isSaved);
      setFeedback(isSaved ? 'Removed from saved.' : 'Saved.');
    } catch {
      setFeedback('Could not save.');
    }
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(`${authorName} on Conect: ${rawText || 'shared a post'}`);
      void incrementPostShare(post.id);
      setFeedback('Text copied. Paste it to share.');
    } catch {
      setFeedback('Could not copy on this device.');
    }
  };

  const handleSendComment = async () => {
    const t = commentText.trim();
    if (!t) return;
    setCommentText('');
    try {
      await addPostComment(post.id, me, t);
    } catch {
      setFeedback('Could not send comment.');
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      setFeedback('Tap delete again to remove this post.');
      return;
    }
    try {
      await deleteCloudPost(post.id);
    } catch {
      setFeedback('Could not delete post.');
    }
  };

  return (
    <article className="bg-[var(--c-surface)] rounded-none sm:rounded-2xl py-3.5 sm:py-4 border-y border-x-0 sm:border-x border-[var(--c-line)]/80">
      <div className="flex items-center justify-between gap-2 mb-2.5 px-3.5 sm:px-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onOpenUser(post.authorId)}
            aria-label={`Open ${authorName}'s profile`}
            className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--c-accent-bright)] cursor-pointer"
          >
            <Avatar name={authorName} src={authorAvatar} size="sm" />
          </button>
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpenUser(post.authorId)}
              className="block text-sm font-semibold text-[var(--c-text)] hover:underline truncate cursor-pointer"
            >
              {authorName}
            </button>
            <p className="text-xs text-[var(--c-text-dim)]">{formatShortDate(post.createdAtMs)}</p>
          </div>
        </div>

        {isMine && (
          <button
            type="button"
            onClick={() => void handleDelete()}
            aria-label="Delete post"
            title={confirmDelete ? 'Confirm delete' : 'Delete post'}
            className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              confirmDelete
                ? 'bg-[#c62828] text-white'
                : 'text-[var(--c-text-dim)] hover:bg-[var(--c-raised)] hover:text-[var(--c-text-strong)]'
            }`}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {rawText && (
        <div className="px-3.5 sm:px-4">
          <p
            ref={textRef}
            className={`text-[15px] leading-relaxed text-[var(--c-text)] break-words ${
              expanded ? 'whitespace-pre-wrap' : 'truncate'
            }`}
          >
            {expanded ? rawText : rawText.split(/\r?\n/).find((l) => l.trim().length > 0) || rawText}
          </p>
          {canExpand && (
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="mt-0.5 text-sm font-semibold text-[var(--c-accent-text)] hover:underline cursor-pointer"
            >
              {expanded ? 'Show less' : 'Show more'}
            </button>
          )}
        </div>
      )}

      {post.media.length > 1 ? (
        <div className="mt-3">
          <div
            ref={galleryRef}
            onScroll={handleGalleryScroll}
            className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar bg-black"
          >
            {post.media.map((item, i) => (
              <div key={`${item.url.slice(0, 24)}-${i}`} className="flex-none w-full snap-start">
                <MediaElement
                  item={item}
                  onOpen={(rect) => {
                    if (onOpenMedia) onOpenMedia(post, i, rect);
                    else setViewerState({ index: i, rect });
                  }}
                />
              </div>
            ))}
          </div>
          <p className="mt-1.5 px-3.5 sm:px-4 text-xs text-[var(--c-text-dim)] tabular-nums">
            {slideIdx + 1} / {post.media.length} · swipe for more
          </p>
        </div>
      ) : post.media.length === 1 ? (
        <div className="mt-3">
          <MediaElement
            item={post.media[0]}
            onOpen={(rect) => {
              if (onOpenMedia) onOpenMedia(post, 0, rect);
              else setViewerState({ index: 0, rect });
            }}
          />
        </div>
      ) : null}

      <div className="flex items-center justify-between border-t border-[var(--c-line)] mt-3 pt-1.5 px-2 sm:px-3">
        <button
          type="button"
          onClick={() => void handleLike()}
          aria-label="Like"
          title="Like"
          className={`flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
            liked ? 'text-[var(--c-accent-bright)]' : 'text-[var(--c-text-muted)] hover:bg-[var(--c-raised)]'
          }`}
        >
          <ThumbsUp className={`w-5 h-5 ${liked ? 'fill-[var(--c-accent-bright)]/25' : ''}`} />
          <span className="tabular-nums">{post.likesCount}</span>
        </button>

        <button
          type="button"
          onClick={() => setCommentsOpen((o) => !o)}
          aria-label="Comment"
          title="Comment"
          className="flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-sm font-medium text-[var(--c-text-muted)] hover:bg-[var(--c-raised)] transition-colors cursor-pointer"
        >
          <MessageCircle className="w-5 h-5" />
          <span className="tabular-nums">{post.commentsCount}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleShare()}
          aria-label="Share"
          title="Share"
          className="flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-sm font-medium text-[var(--c-text-muted)] hover:bg-[var(--c-raised)] transition-colors cursor-pointer"
        >
          <Share2 className="w-5 h-5" />
          <span className="tabular-nums">{post.sharesCount}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleFav()}
          aria-label="Save post"
          title="Save post"
          className={`flex items-center justify-center min-h-[40px] min-w-[40px] px-2.5 rounded-lg transition-colors cursor-pointer ${
            isSaved ? 'text-[var(--c-accent-bright)]' : 'text-[var(--c-text-muted)] hover:bg-[var(--c-raised)]'
          }`}
        >
          <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-[var(--c-accent-bright)]/25' : ''}`} />
        </button>
      </div>

      {feedback && <p className="mt-1.5 px-3.5 sm:px-4 text-xs text-[var(--c-accent-text)]">{feedback}</p>}

      {commentsOpen && (
        <div className="mt-3 pt-2.5 px-3.5 sm:px-4 border-t border-[var(--c-line)]/60 space-y-2">
          {comments.length === 0 ? (
            <p className="text-xs text-[var(--c-text-dim)]">No comments yet.</p>
          ) : (
            comments.map((m) => (
              <div key={m.id} className="bg-[var(--c-raised)] rounded-xl px-3 py-2 text-sm text-[var(--c-text)]">
                <button
                  type="button"
                  onClick={() => onOpenUser(m.authorId)}
                  className="font-semibold hover:underline cursor-pointer mr-1"
                >
                  {m.authorName}
                </button>
                <span className="text-[var(--c-text-soft)]">{m.text}</span>
              </div>
            ))
          )}
          <div className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSendComment();
              }}
              placeholder="Write a comment"
              aria-label="Write a comment"
              className="flex-1 min-w-0 h-10 px-3.5 rounded-lg bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />
            <button
              type="button"
              onClick={() => void handleSendComment()}
              className="h-10 px-4 rounded-lg bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Send
            </button>
          </div>
        </div>
      )}

      {viewerState !== null && (
        <MediaViewer
          posts={[post]}
          initialPostIndex={0}
          initialIndex={viewerState.index}
          originRect={viewerState.rect}
          me={me}
          profilesMap={authorProfile ? { [post.authorId]: authorProfile } : {}}
          savedPostIds={isSaved ? new Set([post.id]) : new Set()}
          onClose={() => setViewerState(null)}
          onOpenUser={onOpenUser}
        />
      )}
    </article>
  );
}
