import React, { useRef, useState } from 'react';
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

  const now = Date.now();
  const stories = posts.filter(
    (p) => p.kind === 'story' && p.media.length > 0 && now - p.createdAtMs < 864e5
  );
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
    setNotice('Uploading story...');
    try {
      for (const file of files) {
        const uploaded = await uploadMediaFile(me.uid, 'posts', file);
        await createCloudPost({
          author: me,
          kind: 'story',
          text: '',
          media: [uploaded],
        });
      }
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

        {stories.map((story, idx) => {
          const media = story.media[0];
          const author = profilesMap[story.authorId];
          const authorName = author?.displayName || story.authorName;
          const authorAvatar = author?.avatarUrl || story.authorAvatar;
          return (
            <button
              key={story.id}
              type="button"
              onClick={() => onViewStories(stories, idx)}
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
