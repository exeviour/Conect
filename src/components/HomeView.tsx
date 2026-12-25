import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import type { CloudPost, MediaRect, PublicProfile } from '../types';
import { createCloudPost } from '../services/firestore';
import { uploadMediaFile } from '../services/media';
import { getFriendlyError } from '../lib/firebase';
import { getPersonInitial } from '../utils/storage';
import { Avatar } from './Avatar';
import { Composer } from './Composer';
import { PostCard } from './PostCard';

interface HomeViewProps {
  me: PublicProfile;
  profilesMap: Record<string, PublicProfile>;
  posts: CloudPost[];
  savedPostIds: Set<string>;
  onOpenUser: (uid: string) => void;
  onViewStories: (items: CloudPost[], index: number) => void;
  onOpenMedia: (
    posts: CloudPost[],
    postIndex: number,
    mediaIndex: number,
    originRect?: MediaRect
  ) => void;
}

export function HomeView({
  me,
  profilesMap,
  posts,
  savedPostIds,
  onOpenUser,
  onViewStories,
  onOpenMedia,
}: HomeViewProps) {
  const storyInputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  const [uploadingStory, setUploadingStory] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const STORY_TTL_MS = 86_400_000;
  const activeStories = posts.filter(
    (p) => p.kind === 'story' && p.media.length > 0 && now - p.createdAtMs < STORY_TTL_MS
  );

  // Compile all active (<24h) stories from the same person into one card (oldest -> newest inside the card)
  const storyGroupsMap = new Map<
    string,
    { authorId: string; posts: CloudPost[]; latestPost: CloudPost; totalSlides: number }
  >();
  activeStories.forEach((p) => {
    const existing = storyGroupsMap.get(p.authorId);
    if (existing) {
      existing.posts.push(p);
      existing.totalSlides += p.media.length;
    } else {
      storyGroupsMap.set(p.authorId, {
        authorId: p.authorId,
        posts: [p],
        latestPost: p,
        totalSlides: p.media.length,
      });
    }
  });
  const storyGroups = Array.from(storyGroupsMap.values()).map((g) => ({
    ...g,
    posts: [...g.posts].sort((a, b) => a.createdAtMs - b.createdAtMs),
  }));
  const orderedStoryPosts = storyGroups.flatMap((g) => g.posts);

  const feed = posts.filter((p) => p.kind === 'post' || p.kind === 'reel');
  const mediaFeed = feed.filter((p) => p.media.length > 0);

  const handleStoryPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    if (files.length > 10) {
      setNotice('Choose up to 10 files.');
      return;
    }
    const total = files.reduce((n, f) => n + f.size, 0);
    if (total > 50e6) {
      setNotice('Choose files under 50 MB in total.');
      return;
    }
    setUploadingStory(true);
    setNotice(files.length > 1 ? `Uploading ${files.length} stories...` : 'Uploading story...');
    try {
      const uploadedMedia = [];
      for (const file of files) {
        uploadedMedia.push(await uploadMediaFile(me.uid, 'posts', file));
      }
      await createCloudPost({
        author: me,
        kind: 'story',
        text: '',
        media: uploadedMedia,
      });
      setNotice('');
    } catch (err) {
      setNotice(
        err instanceof Error &&
        (err.message.includes('Vercel Blob') || err.message.includes('Video'))
          ? err.message
          : getFriendlyError(err, 'Could not upload story.')
      );
    } finally {
      setUploadingStory(false);
    }
  };

  return (
    <div className="space-y-2.5 sm:space-y-4">
      <Composer me={me} onOpenProfile={() => onOpenUser(me.uid)} />

      {notice && (
        <p className="mx-3 sm:mx-0 text-xs text-[var(--c-warn-text)] bg-[var(--c-warn-bg)] rounded-lg px-3 py-2">
          {notice}
        </p>
      )}

      <div className="flex gap-2.5 overflow-x-auto no-scrollbar px-3 sm:px-0 py-1">
        <button
          type="button"
          disabled={uploadingStory}
          onClick={() => storyInputRef.current?.click()}
          className="relative flex-none w-[108px] h-[172px] rounded-2xl overflow-hidden bg-[var(--c-surface)] border border-[var(--c-line)] text-[var(--c-text)] cursor-pointer disabled:opacity-60"
        >
          <span
            className="absolute inset-x-0 top-0 bottom-12 bg-[#1c7c0f] text-white bg-cover bg-center flex items-center justify-center text-3xl font-bold"
            style={me.avatarUrl ? { backgroundImage: `url(${me.avatarUrl})` } : undefined}
          >
            {!me.avatarUrl && getPersonInitial(me.displayName)}
          </span>
          <span className="absolute left-1/2 -translate-x-1/2 bottom-8 w-8 h-8 rounded-full bg-[#1c7c0f] border-2 border-[var(--c-surface)] flex items-center justify-center">
            {uploadingStory ? (
              <Loader2 className="w-4 h-4 text-white animate-spin" />
            ) : (
              <Plus className="w-4 h-4 text-white" />
            )}
          </span>
          <span className="absolute inset-x-1 bottom-2 text-xs font-semibold text-center leading-tight">
            Create story
          </span>
        </button>
        <input
          ref={storyInputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={handleStoryPick}
        />

        {storyGroups.map((group, groupIdx) => {
          const media =
            group.latestPost.media[group.latestPost.media.length - 1] || group.latestPost.media[0];
          const author = profilesMap[group.authorId];
          const authorName = author?.displayName || group.latestPost.authorName;
          const authorAvatar = author?.avatarUrl || group.latestPost.authorAvatar;
          const startSlideIndex = storyGroups
            .slice(0, groupIdx)
            .reduce((n, g) => n + g.totalSlides, 0);

          return (
            <button
              key={group.authorId}
              type="button"
              onClick={() => onViewStories(orderedStoryPosts, startSlideIndex)}
              className="relative flex-none w-[108px] h-[172px] rounded-2xl overflow-hidden bg-[var(--c-raised)] cursor-pointer"
            >
              {media.type === 'video' ? (
                <video
                  src={`${media.url}#t=0.1`}
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={media.url}
                  alt={authorName}
                  className="w-full h-full object-cover"
                />
              )}
              <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
              <Avatar
                name={authorName}
                src={authorAvatar}
                size="xs"
                className="absolute top-2 left-2 ring-2 ring-[#1c7c0f]"
              />
              {group.totalSlides > 1 && (
                <span className="absolute top-2 right-2 min-w-[20px] h-5 px-1.5 rounded-full bg-black/70 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {group.totalSlides}
                </span>
              )}
              <span className="absolute inset-x-2 bottom-2 text-left text-xs font-semibold text-white truncate">
                {authorName}
              </span>
            </button>
          );
        })}
      </div>

      {!feed.length ? (
        <div className="bg-[var(--c-surface)] rounded-none sm:rounded-2xl p-6 text-center border-y border-x-0 sm:border-x border-[var(--c-line)]/80">
          <p className="text-sm text-[var(--c-text-muted)]">No posts yet. Be the first to share something!</p>
        </div>
      ) : (
        <div className="space-y-2.5 sm:space-y-3.5">
          {feed.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              me={me}
              authorProfile={profilesMap[post.authorId]}
              profilesMap={profilesMap}
              isSaved={savedPostIds.has(post.id)}
              onOpenUser={onOpenUser}
              onOpenMedia={(clickedPost, mediaIdx, originRect) => {
                const idx = mediaFeed.findIndex((x) => x.id === clickedPost.id);
                if (idx >= 0) onOpenMedia(mediaFeed, idx, mediaIdx, originRect);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
