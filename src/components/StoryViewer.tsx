import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, MoreVertical, X } from 'lucide-react';
import type { CloudPost, MediaEntry, PublicProfile } from '../types';
import { submitContentReport } from '../services/firestore';
import { downloadRemoteMedia } from '../services/media';
import { Avatar } from './Avatar';
import { MediaMenuSheet } from './MediaViewer';

interface StoryViewerProps {
  items: CloudPost[];
  initialIndex: number;
  meUid: string;
  profilesMap: Record<string, PublicProfile>;
  onClose: () => void;
  onOpenUser: (uid: string) => void;
}

interface StorySlide {
  key: string;
  post: CloudPost;
  media: MediaEntry;
}

const STORY_TTL_MS = 86_400_000;

function formatStoryAge(createdAtMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - createdAtMs) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h`;
}

export function StoryViewer({
  items,
  initialIndex,
  meUid,
  profilesMap,
  onClose,
  onOpenUser,
}: StoryViewerProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const slides: StorySlide[] = useMemo(() => {
    const list: StorySlide[] = [];
    for (const post of items) {
      if (post.kind === 'story' && nowMs - post.createdAtMs >= STORY_TTL_MS) {
        continue;
      }
      post.media.forEach((media, idx) => {
        list.push({
          key: `${post.id}-${idx}`,
          post,
          media,
        });
      });
    }
    return list;
  }, [items, nowMs]);

  const safeInitialIndex = Math.min(Math.max(0, initialIndex), Math.max(0, slides.length - 1));
  const [index, setIndex] = useState(safeInitialIndex);

  useEffect(() => {
    if (slides.length > 0 && index >= slides.length) {
      setIndex(slides.length - 1);
    }
  }, [slides.length, index]);

  const activeSlide = slides[index];
  const activePost = activeSlide?.post;
  const activeMedia = activeSlide?.media;
  const activeIsVideo = activeMedia?.type === 'video';
  const activeAuthor = activePost ? profilesMap[activePost.authorId] : undefined;
  const activeName = activeAuthor?.displayName || activePost?.authorName || 'User';
  const activeAvatar = activeAuthor?.avatarUrl || activePost?.authorAvatar;

  // Segmented story bars for the active author's compiled slides
  const { authorSlideCount, authorSlidePos } = useMemo(() => {
    if (!activePost) return { authorSlideCount: 0, authorSlidePos: 0 };
    const indices: number[] = [];
    slides.forEach((s, i) => {
      if (s.post.authorId === activePost.authorId) indices.push(i);
    });
    return {
      authorSlideCount: indices.length,
      authorSlidePos: Math.max(0, indices.indexOf(index)),
    };
  }, [slides, activePost, index]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 2600);
  };

  const go = (next: number) => {
    const el = scrollerRef.current;
    if (!el || !slides.length) return;
    const clamped = Math.max(0, Math.min(slides.length - 1, next));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
  };

  useEffect(() => {
    const el = scrollerRef.current;
    if (el && safeInitialIndex > 0) {
      el.style.scrollSnapType = 'none';
      el.scrollLeft = safeInitialIndex * el.clientWidth;
      requestAnimationFrame(() => {
        el.style.scrollSnapType = '';
      });
    }
  }, [safeInitialIndex]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.querySelectorAll('video').forEach((v, i) => {
      if (i === index) {
        v.play().catch(() => {});
      } else {
        v.pause();
      }
    });
  }, [index, slides.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(index + 1);
      if (e.key === 'ArrowLeft') go(index - 1);
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el || !el.clientWidth) return;
    const nextIdx = Math.round(el.scrollLeft / el.clientWidth);
    if (nextIdx !== index && nextIdx >= 0 && nextIdx < slides.length) {
      setIndex(nextIdx);
    }
  };

  if (!slides.length) {
    return (
      <div className="fixed inset-0 z-50 bg-black text-white flex flex-col items-center justify-center gap-4 p-6">
        <p className="text-sm text-white/75">This story has expired after 24 hours.</p>
        <button
          type="button"
          onClick={onClose}
          className="h-10 px-5 rounded-full bg-[#2a2c30] hover:bg-[#3a3d42] text-sm font-medium cursor-pointer"
        >
          Close
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      {authorSlideCount > 1 && (
        <div className="flex items-center gap-1 px-3 pt-2.5">
          {Array.from({ length: authorSlideCount }).map((_, i) => (
            <span
              key={i}
              className={`h-1 flex-1 rounded-full transition-colors ${
                i <= authorSlidePos ? 'bg-white' : 'bg-white/30'
              }`}
            />
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-white">
        <button
          type="button"
          onClick={() => {
            if (activePost) {
              onClose();
              onOpenUser(activePost.authorId);
            }
          }}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer"
        >
          <Avatar name={activeName} src={activeAvatar} size="xs" />
          <div className="min-w-0 text-left">
            <span className="block font-semibold text-sm truncate">{activeName}</span>
            {activePost && (
              <span className="block text-[11px] text-white/65 leading-none">
                {formatStoryAge(activePost.createdAtMs, nowMs)}
              </span>
            )}
          </div>
        </button>

        <span className="text-xs text-white/75 tabular-nums">
          {authorSlidePos + 1} / {authorSlideCount}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="More options"
            title="More options"
            className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
          >
            <MoreVertical className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-[#2a2c30] hover:bg-[#3a3d42] text-sm font-medium text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
            Close
          </button>
        </div>
      </div>

      {toast && (
        <div className="pointer-events-none fixed left-1/2 -translate-x-1/2 top-16 z-[70] bg-[#202124] border border-[#3d4147] text-[#e8e9eb] text-xs font-medium px-4 py-2 rounded-full shadow-lg whitespace-nowrap">
          {toast}
        </div>
      )}

      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
      >
        {slides.map((slide) => (
          <div
            key={slide.key}
            className="relative flex-none w-full h-full flex items-center justify-center snap-start snap-always"
          >
            {slide.media.type === 'video' ? (
              <video
                src={`${slide.media.url}#t=0.1`}
                controls
                playsInline
                preload="metadata"
                className="w-full h-full object-contain bg-black"
              />
            ) : (
              <>
                <img
                  src={slide.media.url}
                  alt="Story"
                  className="w-full h-full object-contain bg-black select-none"
                />
                {slides.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => go(index - 1)}
                      aria-label="Previous slide"
                      className="absolute inset-y-0 left-0 w-1/4 bg-transparent cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => go(index + 1)}
                      aria-label="Next slide"
                      className="absolute inset-y-0 right-0 w-1/4 bg-transparent cursor-pointer"
                    />
                  </>
                )}
              </>
            )}

            {(slide.post.text || slide.post.sharedFromAuthorName) && (
              <div
                className={`pointer-events-none absolute inset-x-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-10 pb-3 ${
                  slide.media.type === 'video' ? 'bottom-12' : 'bottom-0'
                }`}
              >
                {slide.post.sharedFromAuthorName && (
                  <p className="text-[11px] text-white/80 mb-1">
                    Shared from{' '}
                    <button
                      type="button"
                      onClick={() => {
                        if (slide.post.sharedFromAuthorId) {
                          onClose();
                          onOpenUser(slide.post.sharedFromAuthorId);
                        }
                      }}
                      className="pointer-events-auto font-semibold text-white hover:underline cursor-pointer"
                    >
                      {(slide.post.sharedFromAuthorId &&
                        profilesMap[slide.post.sharedFromAuthorId]?.displayName) ||
                        slide.post.sharedFromAuthorName}
                    </button>
                  </p>
                )}
                {slide.post.text && (
                  <p className="text-sm leading-snug text-white whitespace-pre-wrap break-words line-clamp-6 drop-shadow">
                    {slide.post.text}
                  </p>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between px-4 py-3 text-white">
        <button
          type="button"
          onClick={() => go(index - 1)}
          disabled={index === 0}
          aria-label="Previous story"
          className="w-11 h-11 rounded-full bg-[#2a2c30] flex items-center justify-center hover:bg-[#3a3d42] disabled:opacity-40 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <span className="text-xs text-white/75">Swipe or tap sides for more</span>
        <button
          type="button"
          onClick={() => go(index + 1)}
          disabled={index >= slides.length - 1}
          aria-label="Next story"
          className="w-11 h-11 rounded-full bg-[#2a2c30] flex items-center justify-center hover:bg-[#3a3d42] disabled:opacity-40 cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {menuOpen && activePost && (
        <MediaMenuSheet
          isVideo={activeIsVideo}
          onSaveToPhone={async () => {
            setMenuOpen(false);
            if (!activeMedia) return;
            const ok = await downloadRemoteMedia(activeMedia.url, `conect-story-${activeSlide.key}`);
            showToast(ok ? 'Saved to your device storage.' : 'Could not save file on this device.');
          }}
          onShareExternal={async () => {
            setMenuOpen(false);
            try {
              if (navigator.share) {
                await navigator.share({ text: `${activeName} on Conect` });
                return;
              }
            } catch {
              // ignore
            }
            try {
              await navigator.clipboard.writeText(`${activeName} on Conect`);
              showToast('Copied text to share.');
            } catch {
              showToast('Could not share on this device.');
            }
          }}
          onReport={async () => {
            setMenuOpen(false);
            try {
              await submitContentReport(
                meUid,
                'story',
                activePost.id,
                `User reported story ${activeIsVideo ? 'video' : 'photo'}`
              );
              showToast(
                `Thanks, we received your report for this ${activeIsVideo ? 'video' : 'photo'}.`
              );
            } catch {
              showToast('Could not submit report.');
            }
          }}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </div>
  );
}
