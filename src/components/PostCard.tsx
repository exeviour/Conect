import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, MessageCircle, Share2, ThumbsUp } from 'lucide-react';
import type { PostItem } from '../types';
import { formatShortDate, getBlobUrl, isVideoBlob } from '../utils/storage';
import { Avatar } from './Avatar';
import { MediaViewer } from './MediaViewer';

interface PostCardProps {
  post: PostItem;
  userName: string;
  avatarSrc?: string;
  onOpenProfile: () => void;
  onUpdatePost: (post: PostItem) => Promise<boolean>;
}

function MediaElement({
  file,
  pic,
  controls = true,
  onOpen,
}: {
  file?: File | Blob;
  pic?: string;
  controls?: boolean;
  onOpen?: () => void;
}) {
  if (!file) {
    if (!pic) return null;
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label="View photo"
        className="w-full block p-0 border-0 bg-black cursor-pointer"
      >
        <img
          src={pic}
          alt="Shared photo"
          referrerPolicy="no-referrer"
          className="w-full max-h-[600px] object-cover bg-black block"
        />
      </button>
    );
  }
  const url = getBlobUrl(file);
  if (isVideoBlob(file)) {
    return (
      <div
        onClick={onOpen}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onOpen?.();
        }}
        aria-label="View video"
        className="w-full block bg-black cursor-pointer"
      >
        <video
          src={`${url}#t=0.1`}
          controls={controls}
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
        src={url}
        alt="Shared photo"
        className="w-full max-h-[600px] object-cover bg-black block"
      />
    </button>
  );
}

export function PostCard({ post, userName, avatarSrc, onOpenProfile, onUpdatePost }: PostCardProps) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [feedback, setFeedback] = useState('');
  const [slideIdx, setSlideIdx] = useState(0);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const galleryRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);

  const authorName = post.n || userName;
  const rawText = post.t || '';
  const hasMultipleLines = /\r?\n/.test(rawText);

  useEffect(() => {
    if (expanded) return;
    const el = textRef.current;
    if (!el) {
      setCanExpand(false);
      return;
    }
    const measure = () => {
      setCanExpand(hasMultipleLines || el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [rawText, hasMultipleLines, expanded]);

  const files = post.files && post.files.length > 0 ? post.files : post.file ? [post.file] : [];
  const comments = post.comments || [];

  const handleGalleryScroll = () => {
    const el = galleryRef.current;
    if (!el || !el.clientWidth) return;
    setSlideIdx(Math.round(el.scrollLeft / el.clientWidth));
  };

  const handleLike = () => {
    onUpdatePost({ ...post, liked: !post.liked });
  };

  const handleFav = () => {
    const nextFav = !post.fav;
    onUpdatePost({ ...post, fav: nextFav });
    setFeedback(nextFav ? 'Added to favorites.' : 'Removed from favorites.');
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(
        `${post.n || userName} on Conect: ${post.t || 'shared a post'}`
      );
      onUpdatePost({ ...post, shares: (post.shares || 0) + 1 });
      setFeedback('Text copied. Paste it to share.');
    } catch {
      setFeedback('Could not copy on this device.');
    }
  };

  const handleSendComment = () => {
    const t = commentText.trim();
    if (!t) return;
    const nextComments = [...comments, { n: userName, t, at: Date.now() }];
    onUpdatePost({ ...post, comments: nextComments });
    setCommentText('');
  };

  return (
    <article className="bg-[#202124] rounded-none sm:rounded-2xl py-3.5 sm:py-4 border-y border-x-0 sm:border-x border-[#34373c]/80">
      <div className="flex items-center gap-3 mb-2.5 px-3.5 sm:px-4">
        <button
          type="button"
          onClick={onOpenProfile}
          aria-label="Open your profile"
          className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6cc85a]"
        >
          <Avatar name={authorName} src={avatarSrc} size="sm" />
        </button>
        <div className="min-w-0">
          <button
            type="button"
            onClick={onOpenProfile}
            className="block text-sm font-semibold text-[#e8e9eb] hover:underline truncate cursor-pointer"
          >
            {authorName}
          </button>
          <p className="text-xs text-[#9aa0a6]">{formatShortDate(post.at)}</p>
        </div>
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

      {files.length > 1 ? (
        <div className="mt-3">
          <div
            ref={galleryRef}
            onScroll={handleGalleryScroll}
            className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar bg-black"
          >
            {files.map((file, i) => (
              <div key={i} className="flex-none w-full snap-start">
                <MediaElement file={file} onOpen={() => setViewerIndex(i)} />
              </div>
            ))}
          </div>
          <p className="mt-1.5 px-3.5 sm:px-4 text-xs text-[#9aa0a6] tabular-nums">
            {slideIdx + 1} / {files.length} · swipe for more
          </p>
        </div>
      ) : files.length === 1 || post.pic ? (
        <div className="mt-3">
          <MediaElement file={files[0]} pic={post.pic} onOpen={() => setViewerIndex(0)} />
        </div>
      ) : null}

      <div className="flex items-center justify-between border-t border-[#34373c] mt-3 pt-1.5 px-2 sm:px-3">
        <button
          type="button"
          onClick={handleLike}
          aria-label="Like"
          title="Like"
          className={`flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
            post.liked ? 'text-[#6cc85a]' : 'text-[#b0b3b8] hover:bg-[#2a2c30]'
          }`}
        >
          <ThumbsUp className={`w-5 h-5 ${post.liked ? 'fill-[#6cc85a]/25' : ''}`} />
          <span className="tabular-nums">{post.liked ? 1 : 0}</span>
        </button>

        <button
          type="button"
          onClick={() => setCommentsOpen((o) => !o)}
          aria-label="Comment"
          title="Comment"
          className="flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-sm font-medium text-[#b0b3b8] hover:bg-[#2a2c30] transition-colors cursor-pointer"
        >
          <MessageCircle className="w-5 h-5" />
          <span className="tabular-nums">{comments.length}</span>
        </button>

        <button
          type="button"
          onClick={handleShare}
          aria-label="Share"
          title="Share"
          className="flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-sm font-medium text-[#b0b3b8] hover:bg-[#2a2c30] transition-colors cursor-pointer"
        >
          <Share2 className="w-5 h-5" />
          <span className="tabular-nums">{post.shares || 0}</span>
        </button>

        <button
          type="button"
          onClick={handleFav}
          aria-label="Add to favorites"
          title="Add to favorites"
          className={`flex items-center justify-center min-h-[40px] min-w-[40px] px-2.5 rounded-lg transition-colors cursor-pointer ${
            post.fav ? 'text-[#6cc85a]' : 'text-[#b0b3b8] hover:bg-[#2a2c30]'
          }`}
        >
          <Bookmark className={`w-5 h-5 ${post.fav ? 'fill-[#6cc85a]/25' : ''}`} />
        </button>
      </div>

      {feedback && <p className="mt-1.5 px-3.5 sm:px-4 text-xs text-[#9fe08f]">{feedback}</p>}

      {commentsOpen && (
        <div className="mt-3 pt-2.5 px-3.5 sm:px-4 border-t border-[#34373c]/60 space-y-2">
          {comments.map((m, idx) => (
            <div key={idx} className="bg-[#2a2c30] rounded-xl px-3 py-2 text-sm text-[#e8e9eb]">
              <button
                type="button"
                onClick={onOpenProfile}
                className="font-semibold hover:underline cursor-pointer mr-1"
              >
                {m.n || userName}
              </button>
              <span className="text-[#d0d3d8]">{m.t}</span>
            </div>
          ))}
          <div className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSendComment();
              }}
              placeholder="Write a comment"
              aria-label="Write a comment"
              className="flex-1 min-w-0 h-10 px-3.5 rounded-lg bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
            />
            <button
              type="button"
              onClick={handleSendComment}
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
          userName={userName}
          avatarSrc={avatarSrc}
          onClose={() => setViewerIndex(null)}
          onOpenProfile={onOpenProfile}
          onUpdatePost={onUpdatePost}
        />
      )}
    </article>
  );
}
