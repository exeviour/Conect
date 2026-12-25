import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Loader2,
  MessageCircle,
  MoreVertical,
  RefreshCw,
  Share2,
  ThumbsUp,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CloudComment, CloudPost, MediaEntry, PublicProfile } from '../types';
import {
  addPostComment,
  createCloudPost,
  deleteCloudPost,
  incrementPostShare,
  isPostLikedByUser,
  submitContentReport,
  subscribePostComments,
  toggleBookmark,
  togglePostLike,
} from '../services/firestore';
import { downloadRemoteMedia, uploadMediaFile } from '../services/media';
import { getFriendlyError } from '../lib/firebase';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import { Avatar } from './Avatar';
import { MediaMenuSheet } from './MediaViewer';

interface ReelsViewProps {
  me: PublicProfile;
  profilesMap: Record<string, PublicProfile>;
  posts: CloudPost[];
  savedReelIds: Set<string>;
  onOpenUser: (uid: string) => void;
  onRefresh?: () => void | Promise<void>;
  refreshing?: boolean;
  scrollTopTick?: number;
}

interface ReelEntry {
  key: string;
  post: CloudPost;
  media: MediaEntry;
}

export function ReelsView({
  me,
  profilesMap,
  posts,
  savedReelIds,
  onOpenUser,
  onRefresh,
  refreshing = false,
  scrollTopTick = 0,
}: ReelsViewProps) {
  const [muted, setMuted] = useState(true);
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [comments, setComments] = useState<CloudComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [notice, setNotice] = useState('');
  const [uploading, setUploading] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [menuEntry, setMenuEntry] = useState<ReelEntry | null>(null);
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { pullDistance, readyToRefresh, handlers: pullHandlers } = usePullToRefresh({
    scrollRef: containerRef,
    enabled: Boolean(onRefresh),
    refreshing,
    onRefresh: onRefresh || (() => {}),
  });

  useEffect(() => {
    if (!scrollTopTick) return;
    containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [scrollTopTick]);

  const reels: ReelEntry[] = [];
  for (const post of posts) {
    if (post.kind === 'story' || post.kind === 'highlight') continue;
    post.media.forEach((m, idx) => {
      if (m.type === 'video') {
        reels.push({
          key: `reel-${post.id}-${idx}`,
          post,
          media: m,
        });
      }
    });
  }

  useEffect(() => {
    let active = true;
    const uniqueIds = Array.from(new Set(reels.map((r) => r.post.id)));
    Promise.all(
      uniqueIds.map(async (id) => [id, await isPostLikedByUser(id, me.uid)] as const)
    ).then((pairs) => {
      if (!active) return;
      const next: Record<string, boolean> = {};
      pairs.forEach(([id, yes]) => {
        next[id] = yes;
      });
      setLikedMap(next);
    });
    return () => {
      active = false;
    };
  }, [reels.length, me.uid]);

  useEffect(() => {
    if (!openCommentsPostId) return;
    return subscribePostComments(openCommentsPostId, setComments);
  }, [openCommentsPostId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !reels.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const video = entry.target.querySelector('video');
          if (!video) return;
          if (entry.intersectionRatio > 0.6) {
            video.play().catch(() => {});
          } else {
            video.pause();
          }
        });
      },
      { root: container, threshold: [0, 0.6, 1] }
    );

    Array.from(container.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [reels.length]);

  const handleUploadVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 40 * 1024 * 1024) {
      setNotice('Choose a video under 40 MB.');
      return;
    }
    setUploading(true);
    setNotice('Uploading reel...');
    try {
      const uploaded = await uploadMediaFile(me.uid, 'posts', file);
      await createCloudPost({
        author: me,
        kind: 'reel',
        text: '',
        media: [uploaded],
      });
      setNotice('');
    } catch (err) {
      setNotice(
        err instanceof Error &&
        (err.message.includes('Vercel Blob') || err.message.includes('Video'))
          ? err.message
          : getFriendlyError(err, 'Could not upload video.')
      );
    } finally {
      setUploading(false);
    }
  };

  const handleToggleLike = async (postId: string) => {
    const prev = Boolean(likedMap[postId]);
    setLikedMap((m) => ({ ...m, [postId]: !prev }));
    try {
      await togglePostLike(postId, me.uid, prev);
    } catch {
      setLikedMap((m) => ({ ...m, [postId]: prev }));
    }
  };

  const handleCommentSend = async (postId: string) => {
    const t = commentText.trim();
    if (!t) return;
    setCommentText('');
    try {
      await addPostComment(postId, me, t);
    } catch {
      setNotice('Could not send comment.');
    }
  };

  const handleShare = async (post: CloudPost, authorName: string) => {
    try {
      await navigator.clipboard.writeText(
        `Watch ${authorName}'s reel on Conect. ${post.text || ''}`
      );
      void incrementPostShare(post.id);
      setNotice('Text copied.');
    } catch {
      setNotice('Could not copy.');
    }
  };

  const handleDelete = async (entry: ReelEntry) => {
    if (confirmDeleteKey !== entry.key) {
      setConfirmDeleteKey(entry.key);
      setNotice('Tap delete again to remove this reel.');
      return;
    }
    try {
      await deleteCloudPost(entry.post.id);
      setConfirmDeleteKey(null);
      setNotice('');
    } catch {
      setNotice('Could not delete reel.');
    }
  };

  if (!reels.length) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center bg-black text-[#e8e9eb]">
        <div className="max-w-xs space-y-4">
          <p className="text-base font-semibold">No reels yet</p>
          <p className="text-sm text-[#9aa0a6]">
            Upload a video from Home, Profile, or right here so everyone on Conect can watch it in Reels.
          </p>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            {uploading ? 'Uploading...' : 'Upload video reel'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="video/*"
            hidden
            onChange={handleUploadVideo}
          />
          {notice && <p className="text-xs text-[#ffe9a0]">{notice}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full bg-black">
      {(pullDistance > 0 || refreshing) && (
        <div
          style={
            pullDistance > 0 ? { transform: `translate(-50%, ${Math.min(48, pullDistance)}px)` } : undefined
          }
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/75 text-white text-xs font-medium backdrop-blur-sm shadow-lg"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${refreshing || readyToRefresh ? 'animate-spin' : ''}`}
          />
          <span>
            {refreshing ? 'Refreshing reels...' : readyToRefresh ? 'Release to refresh' : 'Pull to refresh'}
          </span>
        </div>
      )}
      <div
        ref={containerRef}
        {...pullHandlers}
        className="h-full overflow-y-auto overscroll-y-contain snap-y snap-mandatory no-scrollbar"
      >
        {reels.map((entry) => {
          const author = profilesMap[entry.post.authorId];
          const authorName = author?.displayName || entry.post.authorName;
          const authorAvatar = author?.avatarUrl || entry.post.authorAvatar;
          const isLiked = Boolean(likedMap[entry.post.id]);
          const isSaved = savedReelIds.has(entry.post.id);
          const isMine = entry.post.authorId === me.uid;
          const commentsOpen = openCommentsPostId === entry.post.id;

          return (
            <div
              key={entry.key}
              className="relative h-full w-full snap-start snap-always flex items-center justify-center bg-black"
            >
              <video
                src={`${entry.media.url}#t=0.1`}
                loop
                muted={muted}
                playsInline
                preload="metadata"
                onClick={(e) => {
                  const v = e.currentTarget;
                  if (muted) {
                    setMuted(false);
                    v.muted = false;
                    v.play().catch(() => {});
                  } else if (v.paused) {
                    v.play().catch(() => {});
                  } else {
                    v.pause();
                  }
                }}
                className="w-full h-full object-cover cursor-pointer"
              />

              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

              <div className="absolute top-3 right-3 flex items-center gap-2">
                {onRefresh && (
                  <button
                    type="button"
                    onClick={() => void onRefresh()}
                    disabled={refreshing}
                    aria-label="Refresh reels"
                    title="Refresh reels"
                    className="w-10 h-10 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  aria-label="Upload reel"
                  title="Upload reel"
                  className="w-10 h-10 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 cursor-pointer disabled:opacity-50"
                >
                  {uploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute video' : 'Mute video'}
                  className="w-10 h-10 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 cursor-pointer"
                >
                  {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setMenuEntry(entry)}
                  aria-label="More options"
                  title="More options"
                  className="w-10 h-10 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 cursor-pointer"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>
              </div>

              <div className="absolute right-3 bottom-24 flex flex-col gap-3">
                <button
                  type="button"
                  onClick={() => void handleToggleLike(entry.post.id)}
                  aria-label="Like"
                  className={`w-11 h-11 rounded-full bg-black/55 flex flex-col items-center justify-center cursor-pointer transition-colors ${
                    isLiked ? 'text-[#6cc85a]' : 'text-white hover:bg-black/75'
                  }`}
                >
                  <ThumbsUp className={`w-5 h-5 ${isLiked ? 'fill-[#6cc85a]/25' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setOpenCommentsPostId(commentsOpen ? null : entry.post.id)
                  }
                  aria-label="Comment"
                  className="w-11 h-11 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 cursor-pointer"
                >
                  <MessageCircle className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => void handleShare(entry.post, authorName)}
                  aria-label="Share"
                  className="w-11 h-11 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 cursor-pointer"
                >
                  <Share2 className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => void toggleBookmark(me.uid, 'reel', entry.post.id, isSaved)}
                  aria-label="Save reel"
                  className={`w-11 h-11 rounded-full bg-black/55 flex items-center justify-center cursor-pointer transition-colors ${
                    isSaved ? 'text-[#6cc85a]' : 'text-white hover:bg-black/75'
                  }`}
                >
                  <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-[#6cc85a]/25' : ''}`} />
                </button>

                {isMine && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(entry)}
                    aria-label="Delete reel"
                    className="w-11 h-11 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-[#c62828] cursor-pointer"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                )}
              </div>

              <div className="absolute left-3 right-16 bottom-5 text-white space-y-1.5 drop-shadow">
                <button
                  type="button"
                  onClick={() => onOpenUser(entry.post.authorId)}
                  className="flex items-center gap-2.5 cursor-pointer"
                >
                  <Avatar name={authorName} src={authorAvatar} size="sm" />
                  <span className="font-semibold text-sm">{authorName}</span>
                </button>
                {entry.post.text && (
                  <p className="text-sm leading-snug line-clamp-2">{entry.post.text}</p>
                )}
                {notice && <p className="text-xs text-[#ffe9a0]">{notice}</p>}
              </div>

              {commentsOpen && (
                <div className="absolute inset-x-0 bottom-0 max-h-[60%] bg-[#202124] rounded-t-2xl p-4 flex flex-col gap-3 border-t border-[#34373c]">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">
                      Comments ({comments.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenCommentsPostId(null)}
                      className="text-xs text-[#9aa0a6] hover:text-white cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto space-y-2">
                    {comments.length === 0 ? (
                      <p className="text-xs text-[#9aa0a6]">No comments yet.</p>
                    ) : (
                      comments.map((m) => (
                        <p
                          key={m.id}
                          className="bg-[#2a2c30] rounded-xl px-3 py-2 text-sm text-[#e8e9eb]"
                        >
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
                        if (e.key === 'Enter') void handleCommentSend(entry.post.id);
                      }}
                      placeholder="Write a comment"
                      className="flex-1 min-w-0 h-10 px-3.5 rounded-lg bg-[#2a2c30] border border-[#3d4147] text-sm text-white placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCommentSend(entry.post.id)}
                      className="h-10 px-4 rounded-lg bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
                    >
                      Send
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="video/*"
        hidden
        onChange={handleUploadVideo}
      />

      {menuEntry && (
        <MediaMenuSheet
          isVideo
          onSaveToPhone={async () => {
            const target = menuEntry;
            setMenuEntry(null);
            const ok = await downloadRemoteMedia(target.media.url, `conect-reel-${target.post.id}`);
            setNotice(ok ? 'Saved to your device storage.' : 'Could not save file on this device.');
          }}
          onShareExternal={async () => {
            const target = menuEntry;
            const author = profilesMap[target.post.authorId];
            setMenuEntry(null);
            await handleShare(target.post, author?.displayName || target.post.authorName);
          }}
          onReport={async () => {
            const target = menuEntry;
            setMenuEntry(null);
            try {
              await submitContentReport(me.uid, 'reel', target.post.id, 'User reported reel');
              setNotice('Thanks, we received your report for this video.');
            } catch {
              setNotice('Could not submit report.');
            }
          }}
          onClose={() => setMenuEntry(null)}
        />
      )}
    </div>
  );
}
