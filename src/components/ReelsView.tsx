import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  MessageCircle,
  MoreVertical,
  Share2,
  ThumbsUp,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PostItem } from '../types';
import { downloadMediaFile, getBlobUrl, isVideoBlob } from '../utils/storage';
import { Avatar } from './Avatar';
import { MediaMenuSheet } from './MediaViewer';

interface ReelsViewProps {
  posts: PostItem[];
  userName: string;
  avatarSrc?: string;
  likedReels: string[];
  favReels: string[];
  onToggleReelFlag: (list: 'likedReels' | 'favReels', key: string) => void;
  onAddPost: (post: PostItem) => Promise<boolean>;
  onUpdatePost: (post: PostItem) => Promise<boolean>;
  onDeletePost: (at: number) => Promise<boolean>;
  onOpenProfile: () => void;
}

interface ReelEntry {
  key: string;
  post: PostItem;
  file: File | Blob;
}

export function ReelsView({
  posts,
  userName,
  avatarSrc,
  likedReels,
  favReels,
  onToggleReelFlag,
  onAddPost,
  onUpdatePost,
  onDeletePost,
  onOpenProfile,
}: ReelsViewProps) {
  const [muted, setMuted] = useState(true);
  const [openCommentsKey, setOpenCommentsKey] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [menuEntry, setMenuEntry] = useState<ReelEntry | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const reels: ReelEntry[] = [];
  for (const post of posts) {
    if (post.listing) continue;
    const files = post.files && post.files.length > 0 ? post.files : post.file ? [post.file] : [];
    files.forEach((f, idx) => {
      if (isVideoBlob(f)) {
        reels.push({
          key: `reel-${post.at}-${idx}`,
          post,
          file: f,
        });
      }
    });
  }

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
    if (!file) return;
    if (file.size > 32 * 1024 * 1024) {
      setNotice('Choose a video under 32 MB.');
      e.target.value = '';
      return;
    }
    const ok = await onAddPost({
      n: userName,
      t: '',
      file,
      files: [file],
      at: Date.now(),
    });
    e.target.value = '';
    setNotice(ok ? '' : 'Could not save video on this device.');
  };

  const handleCommentSend = async (post: PostItem) => {
    const t = commentText.trim();
    if (!t) return;
    const comments = [...(post.comments || []), { n: userName, t, at: Date.now() }];
    await onUpdatePost({ ...post, comments });
    setCommentText('');
  };

  const handleShare = async (post: PostItem) => {
    try {
      await navigator.clipboard.writeText(
        `Watch ${post.n || userName}'s reel on Pamwe. ${post.t || ''}`
      );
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
    await onDeletePost(entry.post.at);
    setConfirmDeleteKey(null);
    setNotice('');
  };

  if (!reels.length) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center bg-black text-[#e8e9eb]">
        <div className="max-w-xs space-y-4">
          <p className="text-base font-semibold">No reels yet</p>
          <p className="text-sm text-[#9aa0a6]">
            Upload a video from Home, Profile, or right here to watch it in vertical full-screen reels.
          </p>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Upload video reel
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
      <div
        ref={containerRef}
        className="h-full overflow-y-auto snap-y snap-mandatory no-scrollbar"
      >
        {reels.map((entry) => {
          const url = getBlobUrl(entry.file);
          const isLiked = likedReels.includes(entry.key);
          const isFav = favReels.includes(entry.key);
          const comments = entry.post.comments || [];
          const commentsOpen = openCommentsKey === entry.key;

          return (
            <div
              key={entry.key}
              className="relative h-full w-full snap-start snap-always flex items-center justify-center bg-black"
            >
              <video
                src={`${url}#t=0.1`}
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
                  onClick={() => onToggleReelFlag('likedReels', entry.key)}
                  aria-label="Like"
                  className={`w-11 h-11 rounded-full bg-black/55 flex items-center justify-center cursor-pointer transition-colors ${
                    isLiked ? 'text-[#6cc85a]' : 'text-white hover:bg-black/75'
                  }`}
                >
                  <ThumbsUp className={`w-5 h-5 ${isLiked ? 'fill-[#6cc85a]/25' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setOpenCommentsKey(commentsOpen ? null : entry.key)}
                  aria-label="Comment"
                  className="w-11 h-11 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 cursor-pointer"
                >
                  <MessageCircle className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => handleShare(entry.post)}
                  aria-label="Share"
                  className="w-11 h-11 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 cursor-pointer"
                >
                  <Share2 className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => onToggleReelFlag('favReels', entry.key)}
                  aria-label="Add to favorites"
                  className={`w-11 h-11 rounded-full bg-black/55 flex items-center justify-center cursor-pointer transition-colors ${
                    isFav ? 'text-[#6cc85a]' : 'text-white hover:bg-black/75'
                  }`}
                >
                  <Bookmark className={`w-5 h-5 ${isFav ? 'fill-[#6cc85a]/25' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(entry)}
                  aria-label="Delete reel"
                  className="w-11 h-11 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-[#c62828] cursor-pointer"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>

              <div className="absolute left-3 right-16 bottom-5 text-white space-y-1.5 drop-shadow">
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="flex items-center gap-2.5 cursor-pointer"
                >
                  <Avatar name={entry.post.n || userName} src={avatarSrc} size="sm" />
                  <span className="font-semibold text-sm">{entry.post.n || userName}</span>
                </button>
                {entry.post.t && <p className="text-sm leading-snug">{entry.post.t}</p>}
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
                      onClick={() => setOpenCommentsKey(null)}
                      className="text-xs text-[#9aa0a6] hover:text-white cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto space-y-2">
                    {comments.length === 0 ? (
                      <p className="text-xs text-[#9aa0a6]">No comments yet.</p>
                    ) : (
                      comments.map((m, idx) => (
                        <p
                          key={idx}
                          className="bg-[#2a2c30] rounded-xl px-3 py-2 text-sm text-[#e8e9eb]"
                        >
                          <strong className="mr-1.5">{m.n}</strong>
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
                        if (e.key === 'Enter') handleCommentSend(entry.post);
                      }}
                      placeholder="Write a comment"
                      className="flex-1 min-w-0 h-10 px-3.5 rounded-lg bg-[#2a2c30] border border-[#3d4147] text-sm text-white placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
                    />
                    <button
                      type="button"
                      onClick={() => handleCommentSend(entry.post)}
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

      {menuEntry && (
        <MediaMenuSheet
          isVideo
          onSaveToPhone={() => {
            const target = menuEntry;
            setMenuEntry(null);
            const ok = downloadMediaFile(target.file, undefined, `conect-reel-${target.post.at}`);
            setNotice(ok ? 'Saved to your device storage.' : 'Could not save file on this device.');
          }}
          onShareExternal={async () => {
            const target = menuEntry;
            setMenuEntry(null);
            await handleShare(target.post);
          }}
          onReport={() => {
            setMenuEntry(null);
            setNotice('Thanks, we received your report for this video.');
          }}
          onClose={() => setMenuEntry(null)}
        />
      )}
    </div>
  );
}
