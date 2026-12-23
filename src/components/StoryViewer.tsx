import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, MoreVertical, X } from 'lucide-react';
import type { PostItem } from '../types';
import { downloadMediaFile, getBlobUrl, isVideoBlob } from '../utils/storage';
import { Avatar } from './Avatar';
import { MediaMenuSheet } from './MediaViewer';

interface StoryViewerProps {
  items: PostItem[];
  initialIndex: number;
  userName: string;
  avatarSrc?: string;
  onClose: () => void;
  onOpenProfile: () => void;
}

export function StoryViewer({
  items,
  initialIndex,
  userName,
  avatarSrc,
  onClose,
  onOpenProfile,
}: StoryViewerProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(initialIndex);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState('');

  const activeItem = items[index];
  const activeIsVideo = isVideoBlob(activeItem?.file);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 2600);
  };

  const go = (next: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(items.length - 1, next));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
  };

  useEffect(() => {
    const el = scrollerRef.current;
    if (el) {
      el.scrollLeft = initialIndex * el.clientWidth;
    }
  }, [initialIndex]);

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
    if (nextIdx !== index) {
      setIndex(nextIdx);
      el.querySelectorAll('video').forEach((v, i) => {
        if (i !== nextIdx) v.pause();
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-white">
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenProfile();
          }}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer"
        >
          <Avatar name={userName} src={avatarSrc} size="xs" />
          <span className="font-semibold text-sm truncate">{userName}</span>
        </button>

        <span className="text-xs text-white/75 tabular-nums">
          {index + 1} / {items.length}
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
        {items.map((item) => {
          const url = item.file ? getBlobUrl(item.file) : item.pic || '';
          const isVideo = isVideoBlob(item.file);
          return (
            <div
              key={item.at}
              className="flex-none w-full h-full flex items-center justify-center snap-start"
            >
              {isVideo ? (
                <video
                  src={`${url}#t=0.1`}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={url}
                  alt="Story"
                  className="w-full h-full object-cover"
                />
              )}
            </div>
          );
        })}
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
        <span className="text-xs text-white/75">Swipe for more</span>
        <button
          type="button"
          onClick={() => go(index + 1)}
          disabled={index >= items.length - 1}
          aria-label="Next story"
          className="w-11 h-11 rounded-full bg-[#2a2c30] flex items-center justify-center hover:bg-[#3a3d42] disabled:opacity-40 cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {menuOpen && activeItem && (
        <MediaMenuSheet
          isVideo={activeIsVideo}
          onSaveToPhone={() => {
            setMenuOpen(false);
            const ok = downloadMediaFile(
              activeItem.file,
              activeItem.pic,
              `conect-story-${activeItem.at}`
            );
            showToast(ok ? 'Saved to your device storage.' : 'Could not save file on this device.');
          }}
          onShareExternal={async () => {
            setMenuOpen(false);
            try {
              if (navigator.share) {
                await navigator.share({ text: `${userName} on Conect` });
                return;
              }
            } catch {
              // ignore
            }
            try {
              await navigator.clipboard.writeText(`${userName} on Conect`);
              showToast('Copied text to share.');
            } catch {
              showToast('Could not share on this device.');
            }
          }}
          onReport={() => {
            setMenuOpen(false);
            showToast(`Thanks, we received your report for this ${activeIsVideo ? 'video' : 'photo'}.`);
          }}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </div>
  );
}
