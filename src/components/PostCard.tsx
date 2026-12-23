import { useEffect, useRef, useState } from 'react';
import { Bookmark, MessageCircle, Share2, ThumbsUp, Trash2 } from 'lucide-react';
import type { CloudComment, CloudPost, MediaEntry, PublicProfile } from '../types';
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
}

function MediaElement({ item, onOpen }: { item: MediaEntry; onOpen: () => void }) {
  if (item.type === 'video') {
    return (
      <div
        onClick={onOpen}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onOpen();
        }}
        aria-label="View video"
        className="w-full block bg-black cursor-pointer"
      >
        <video
          src={`${item.url}#t=0.1`}
          controls
          playsInline
          preload="metadata"
          className="w-full max-h-[600px] object-cover bg-black block"
        />
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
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

export function PostCard({ post, me, authorProfile, isSaved, onOpenUser }: PostCardProps) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<CloudComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [feedback, setFeedback] = useState('');
  const [slideIdx, setSlideIdx] = useState(0);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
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
    <article className="bg-[#202124] rounded-none sm:rounded-2xl py-3.5 sm:py-4 border-y border-x-0 sm:border-x border-[#34373c]/80">
      <div className="flex items-center justify-between gap-2 mb-2.5 px-3.5 sm:px-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onOpenUser(post.authorId)}
            aria-label={`Open ${authorName}'s profile`}
            className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6cc85a] cursor-pointer"
          >
            <Avatar name={authorName} src={authorAvatar} size="sm" />
          </button>
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpenUser(post.authorId)}
              className="block text-sm font-semibold text-[#e8e9eb] hover:underline truncate cursor-pointer"
            >
              {authorName}
            </button>
            <p className="text-xs text-[#9aa0a6]">{formatShortDate(post.createdAtMs)}</p>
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
                : 'text-[#9aa0a6] hover:bg-[#2a2c30] hover:text-white'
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
            className={`text-[15px] leading-relaxed text-[#e8e9eb] break-words ${
              expanded ? 'whitespace-pre-wrap' : 'truncate'
            }`}
          >
            {expanded ? rawText : rawText.split(/\r?\n/).find((l) => l.trim().length > 0) || rawText}
          </p>
          {canExpand && (
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="mt-0.5 text-sm font-semibold text-[#9fe08f] hover:underline cursor-pointer"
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
                <MediaElement item={item} onOpen={() => setViewerIndex(i)} />
              </div>
            ))}
          </div>
          <p className="mt-1.5 px-3.5 sm:px-4 text-xs text-[#9aa0a6] tabular-nums">
            {slideIdx + 1} / {post.media.length} · swipe for more
          </p>
        </div>
      ) : post.media.length === 1 ? (
        <div className="mt-3">
          <MediaElement item={post.media[0]} onOpen={() => setViewerIndex(0)} />
        </div>
      ) : null}

      <div className="flex items-center justify-between border-t border-[#34373c] mt-3 pt-1.5 px-2 sm:px-3">
        <button
          type="button"
          onClick={() => void handleLike()}
          aria-label="Like"
          title="Like"
          className={`flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
            liked ? 'text-[#6cc85a]' : 'text-[#b0b3b8] hover:bg-[#2a2c30]'
          }`}
        >
          <ThumbsUp className={`w-5 h-5 ${liked ? 'fill-[#6cc85a]/25' : ''}`} />
          <span className="tabular-nums">{post.likesCount}</span>
        </button>

        <button
          type="button"
          onClick={() => setCommentsOpen((o) => !o)}
          aria-label="Comment"
          title="Comment"
          className="flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-sm font-medium text-[#b0b3b8] hover:bg-[#2a2c30] transition-colors cursor-pointer"
        >
          <MessageCircle className="w-5 h-5" />
          <span className="tabular-nums">{post.commentsCount}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleShare()}
          aria-label="Share"
          title="Share"
          className="flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-sm font-medium text-[#b0b3b8] hover:bg-[#2a2c30] transition-colors cursor-pointer"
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
            isSaved ? 'text-[#6cc85a]' : 'text-[#b0b3b8] hover:bg-[#2a2c30]'
          }`}
        >
          <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-[#6cc85a]/25' : ''}`} />
        </button>
      </div>

      {feedback && <p className="mt-1.5 px-3.5 sm:px-4 text-xs text-[#9fe08f]">{feedback}</p>}

      {commentsOpen && (
        <div className="mt-3 pt-2.5 px-3.5 sm:px-4 border-t border-[#34373c]/60 space-y-2">
          {comments.length === 0 ? (
            <p className="text-xs text-[#9aa0a6]">No comments yet.</p>
          ) : (
            comments.map((m) => (
              <div key={m.id} className="bg-[#2a2c30] rounded-xl px-3 py-2 text-sm text-[#e8e9eb]">
                <button
                  type="button"
                  onClick={() => onOpenUser(m.authorId)}
                  className="font-semibold hover:underline cursor-pointer mr-1"
                >
                  {m.authorName}
                </button>
                <span className="text-[#d0d3d8]">{m.text}</span>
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
              className="flex-1 min-w-0 h-10 px-3.5 rounded-lg bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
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

      {viewerIndex !== null && (
        <MediaViewer
          post={post}
          initialIndex={viewerIndex}
          me={me}
          authorProfile={authorProfile}
          isLiked={liked}
          isSaved={isSaved}
          onToggleLike={() => void handleLike()}
          onToggleSave={() => void handleFav()}
          onClose={() => setViewerIndex(null)}
          onOpenUser={onOpenUser}
        />
      )}
    </article>
  );
}
