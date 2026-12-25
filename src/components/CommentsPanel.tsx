import { useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, SendHorizontal, ThumbsUp, X } from 'lucide-react';
import type { CloudComment, CloudPost, CommentReplyTarget, PublicProfile } from '../types';
import {
  addPostComment,
  isCommentLikedByUser,
  subscribePostComments,
  toggleCommentLike,
} from '../services/firestore';
import { registerOverlayBack } from '../utils/overlayBack';
import { formatCompactRelativeTime } from '../utils/storage';
import { Avatar } from './Avatar';

const QUICK_EMOJIS = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'];

interface CommentsPanelProps {
  postId: string;
  post?: Pick<CloudPost, 'likesCount' | 'sharesCount' | 'commentsCount'>;
  me: PublicProfile;
  profilesMap?: Record<string, PublicProfile>;
  onOpenUser: (uid: string) => void;
  onClose: () => void;
  title?: string;
}

interface CommentThread {
  root: CloudComment;
  replies: CloudComment[];
}

export function CommentsPanel({
  postId,
  post,
  me,
  profilesMap,
  onOpenUser,
  onClose,
  title,
}: CommentsPanelProps) {
  const [comments, setComments] = useState<CloudComment[]>([]);
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [likeBusyId, setLikeBusyId] = useState('');
  const [expandedParents, setExpandedParents] = useState<Set<string>>(() => new Set());
  const [replyTarget, setReplyTarget] = useState<CommentReplyTarget | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const checkedLikeIdsRef = useRef<Set<string>>(new Set());
  const onCloseRef = useRef(onClose);
  const overlayRef = useRef<ReturnType<typeof registerOverlayBack> | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const dragCurrentYRef = useRef(0);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const controller = registerOverlayBack(() => {
      inputRef.current?.blur();
      onCloseRef.current();
    }, 'comments');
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
    inputRef.current?.blur();
    if (overlayRef.current) overlayRef.current.closeWithBack();
    else onCloseRef.current();
  };

  const handleOpenProfile = (uid: string) => {
    inputRef.current?.blur();
    overlayRef.current?.dismissWithoutBack();
    onCloseRef.current();
    onOpenUser(uid);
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

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    checkedLikeIdsRef.current = new Set();
    setLikedMap({});
    setReplyTarget(null);
    setError('');
    return subscribePostComments(postId, setComments);
  }, [postId]);

  useEffect(() => {
    const candidates = comments.filter(
      (c) => (c.likesCount || 0) > 0 && !checkedLikeIdsRef.current.has(c.id)
    );
    if (!candidates.length) return;
    candidates.forEach((c) => checkedLikeIdsRef.current.add(c.id));

    let active = true;
    void Promise.all(
      candidates.map(async (c) => [c.id, await isCommentLikedByUser(postId, c.id, me.uid)] as const)
    ).then((pairs) => {
      if (!active) return;
      setLikedMap((prev) => {
        const next = { ...prev };
        for (const [id, liked] of pairs) next[id] = liked;
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, [comments, postId, me.uid]);

  const threads = useMemo<CommentThread[]>(() => {
    const rootIds = new Set(comments.filter((c) => !c.parentId).map((c) => c.id));
    const replyBuckets = new Map<string, CloudComment[]>();
    const roots: CloudComment[] = [];

    for (const c of comments) {
      if (c.parentId && rootIds.has(c.parentId)) {
        const bucket = replyBuckets.get(c.parentId);
        if (bucket) bucket.push(c);
        else replyBuckets.set(c.parentId, [c]);
      } else {
        roots.push(c);
      }
    }

    return roots.map((root) => ({
      root,
      replies: replyBuckets.get(root.id) || [],
    }));
  }, [comments]);

  const toggleExpandThread = (parentId: string) => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      return next;
    });
  };

  const handleStartReply = (rootId: string, targetComment: CloudComment) => {
    const targetName = profilesMap?.[targetComment.authorId]?.displayName || targetComment.authorName;
    setReplyTarget({
      parentId: rootId,
      replyToAuthorId: targetComment.authorId,
      replyToAuthorName: targetName,
    });
    setExpandedParents((prev) => {
      if (prev.has(rootId)) return prev;
      const next = new Set(prev);
      next.add(rootId);
      return next;
    });
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const handleToggleLike = async (comment: CloudComment) => {
    if (likeBusyId === comment.id) return;
    setLikeBusyId(comment.id);
    const prev = Boolean(likedMap[comment.id]);
    setLikedMap((m) => ({ ...m, [comment.id]: !prev }));
    try {
      await toggleCommentLike(postId, comment.id, me.uid, prev);
    } catch {
      setLikedMap((m) => ({ ...m, [comment.id]: prev }));
      setError('Could not update like.');
    } finally {
      setLikeBusyId('');
    }
  };

  const handleSend = async (rawValue?: string) => {
    const value = (rawValue ?? text).trim();
    if (!value || sending) return;
    const currentReply = replyTarget;
    if (rawValue === undefined) setText('');
    setReplyTarget(null);
    setError('');
    setSending(true);
    try {
      await addPostComment(postId, me, value, currentReply);
      if (currentReply) {
        setExpandedParents((prev) => {
          const next = new Set(prev);
          next.add(currentReply.parentId);
          return next;
        });
      }
    } catch {
      if (rawValue === undefined) setText(value);
      setReplyTarget(currentReply);
      setError('Could not send comment.');
    } finally {
      setSending(false);
    }
  };

  const handleEmojiTap = (emoji: string) => {
    setText((prev) => `${prev}${emoji}`);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const renderCommentRow = (comment: CloudComment, rootId: string, isReply: boolean) => {
    const authorProfile = profilesMap?.[comment.authorId];
    const authorName = authorProfile?.displayName || comment.authorName;
    const authorAvatar = authorProfile?.avatarUrl || comment.authorAvatar;
    const isLiked = Boolean(likedMap[comment.id]);
    const likesCount = comment.likesCount || 0;
    const timeLabel = formatCompactRelativeTime(comment.createdAtMs, nowMs);

    return (
      <div key={comment.id} className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={() => handleOpenProfile(comment.authorId)}
          aria-label={`View ${authorName}'s profile`}
          className="shrink-0 rounded-full cursor-pointer mt-0.5"
        >
          <Avatar name={authorName} src={authorAvatar} size={isReply ? 'xs' : 'sm'} />
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => handleOpenProfile(comment.authorId)}
              className="text-[13px] font-semibold text-[var(--c-text-strong)] hover:underline truncate cursor-pointer"
            >
              {authorName}
            </button>
            {timeLabel && (
              <span className="text-[12px] text-[var(--c-text-dim)] shrink-0 tabular-nums">
                {timeLabel}
              </span>
            )}
          </div>

          <p className="text-[14px] leading-snug text-[var(--c-text)] whitespace-pre-wrap break-words mt-0.5">
            {isReply && comment.replyToAuthorName && (
              <button
                type="button"
                onClick={() => {
                  if (comment.replyToAuthorId) {
                    handleOpenProfile(comment.replyToAuthorId);
                  }
                }}
                className="font-semibold text-[#2d88ff] dark:text-[#4ea1ff] hover:underline mr-1.5 cursor-pointer"
              >
                {comment.replyToAuthorName}
              </button>
            )}
            <span>{comment.text}</span>
          </p>

          <div className="flex items-center justify-between gap-2 mt-1">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => handleStartReply(rootId, comment)}
                className="min-h-[32px] text-[12px] font-semibold text-[var(--c-text-muted)] hover:text-[var(--c-text-strong)] cursor-pointer transition-colors"
              >
                Reply
              </button>

              {likesCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleToggleLike(comment)}
                  aria-label={`${likesCount} like${likesCount === 1 ? '' : 's'}`}
                  className="inline-flex items-center gap-1.5 min-h-[32px] text-[12px] text-[var(--c-text-muted)] cursor-pointer tabular-nums"
                >
                  <span className="w-[18px] h-[18px] rounded-full bg-[#1877f2] text-white inline-flex items-center justify-center">
                    <ThumbsUp className="w-2.5 h-2.5 fill-white" />
                  </span>
                  <span>{likesCount}</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleToggleLike(comment)}
              aria-label={isLiked ? 'Unlike comment' : 'Like comment'}
              className={`min-w-[36px] min-h-[32px] rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                isLiked
                  ? 'text-[#1877f2] dark:text-[#4ea1ff]'
                  : 'text-[var(--c-text-dim)] hover:text-[var(--c-text-strong)] hover:bg-[var(--c-raised)]'
              }`}
            >
              <ThumbsUp className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
            </button>
          </div>
        </div>
      </div>
    );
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
        aria-label={title || 'Comments'}
        onClick={(e) => e.stopPropagation()}
        style={
          dragOffsetY > 0
            ? { transform: `translate3d(0, ${dragOffsetY}px, 0)`, transition: 'none' }
            : undefined
        }
        className="w-full max-w-xl h-[82vh] sm:h-[78vh] max-h-[720px] bg-[var(--c-surface)] text-[var(--c-text)] border-t sm:border border-[var(--c-line)] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl transition-transform duration-150"
      >
        <div
          onTouchStart={handleHeaderTouchStart}
          onTouchMove={handleHeaderTouchMove}
          onTouchEnd={handleHeaderTouchEnd}
          onTouchCancel={handleHeaderTouchEnd}
          className="shrink-0 pt-2.5 pb-2 px-4 border-b border-[var(--c-line-subtle)] touch-none"
        >
          <div className="w-10 h-1 rounded-full bg-[var(--c-text-dim)]/50 mx-auto mb-2.5 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {post ? (
                <>
                  <span className="w-5 h-5 rounded-full bg-[#1877f2] text-white inline-flex items-center justify-center shrink-0">
                    <ThumbsUp className="w-3 h-3 fill-white" />
                  </span>
                  <span className="text-sm font-semibold text-[var(--c-text-strong)] tabular-nums truncate">
                    {post.likesCount}
                  </span>
                  <span className="text-xs text-[var(--c-text-dim)]">·</span>
                  <span className="text-xs text-[var(--c-text-muted)] tabular-nums whitespace-nowrap">
                    {comments.length} comment{comments.length === 1 ? '' : 's'}
                  </span>
                </>
              ) : (
                <span className="text-sm font-semibold text-[var(--c-text-strong)] tabular-nums">
                  {title || `Comments (${comments.length})`}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {post && (
                <span className="text-xs font-medium text-[var(--c-text-muted)] tabular-nums whitespace-nowrap">
                  {post.sharesCount} share{post.sharesCount === 1 ? '' : 's'}
                </span>
              )}
              <button
                type="button"
                onClick={handleRequestClose}
                aria-label="Close comments"
                className="w-9 h-9 rounded-full bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text-muted)] hover:text-[var(--c-text-strong)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-4 py-3.5 space-y-4">
          {threads.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-10">
              <p className="text-sm font-medium text-[var(--c-text-muted)]">No comments yet</p>
              <p className="text-xs text-[var(--c-text-dim)] mt-1">
                Start the conversation with a comment below.
              </p>
            </div>
          ) : (
            threads.map(({ root, replies }) => {
              const isExpanded = expandedParents.has(root.id);
              const replyCount = replies.length;

              return (
                <div key={root.id} className="space-y-2.5">
                  {renderCommentRow(root, root.id, false)}

                  {replyCount > 0 && (
                    <div className="pl-11 space-y-2.5">
                      {!isExpanded ? (
                        <button
                          type="button"
                          onClick={() => toggleExpandThread(root.id)}
                          className="inline-flex items-center gap-1.5 min-h-[32px] text-[13px] font-semibold text-[var(--c-text-muted)] hover:text-[var(--c-text-strong)] cursor-pointer"
                        >
                          <ChevronDown className="w-4 h-4" />
                          <span className="tabular-nums">
                            View {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                          </span>
                        </button>
                      ) : (
                        <>
                          <div className="space-y-3">
                            {replies.map((reply) => renderCommentRow(reply, root.id, true))}
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleExpandThread(root.id)}
                            className="inline-flex items-center gap-1.5 min-h-[30px] text-[12px] font-semibold text-[var(--c-text-muted)] hover:text-[var(--c-text-strong)] cursor-pointer"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                            <span>Hide replies</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="shrink-0 bg-[var(--c-surface)] border-t border-[var(--c-line-subtle)] px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2">
          {replyTarget && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--c-raised)] text-xs">
              <p className="text-[var(--c-text-muted)] truncate">
                Replying to{' '}
                <span className="font-semibold text-[#2d88ff] dark:text-[#4ea1ff]">
                  {replyTarget.replyToAuthorName}
                </span>
              </p>
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                aria-label="Cancel reply"
                className="w-7 h-7 rounded-full hover:bg-[var(--c-line)] text-[var(--c-text-dim)] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {error && <p className="text-xs text-[var(--c-warn-text)] px-1">{error}</p>}

          <div className="flex items-center justify-between gap-1 px-1 overflow-x-auto no-scrollbar">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleEmojiTap(emoji)}
                aria-label={`Insert ${emoji}`}
                className="min-w-[38px] min-h-[38px] rounded-full hover:bg-[var(--c-raised)] flex items-center justify-center text-2xl leading-none cursor-pointer active:scale-90 transition-transform"
              >
                {emoji}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              enterKeyHint="send"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSend();
              }}
              placeholder={
                replyTarget
                  ? `Reply to ${replyTarget.replyToAuthorName}...`
                  : `Comment as ${me.displayName}`
              }
              aria-label={
                replyTarget
                  ? `Reply to ${replyTarget.replyToAuthorName}`
                  : `Comment as ${me.displayName}`
              }
              className="flex-1 min-w-0 h-11 px-4 rounded-full bg-[var(--c-raised)] border border-[var(--c-line-subtle)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />
            {text.trim() && (
              <button
                type="button"
                disabled={sending}
                onClick={() => void handleSend()}
                aria-label="Send comment"
                className="w-11 h-11 rounded-full bg-[#1c7c0f] hover:bg-[#229613] text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-60 transition-colors"
              >
                <SendHorizontal className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
