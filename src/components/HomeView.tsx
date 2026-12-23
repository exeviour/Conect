import React, { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import type { PostItem } from '../types';
import { getBlobUrl, getPersonInitial, isVideoBlob } from '../utils/storage';
import { Avatar } from './Avatar';
import { Composer } from './Composer';
import { PostCard } from './PostCard';

interface HomeViewProps {
  userName: string;
  avatarSrc?: string;
  posts: PostItem[];
  onAddPost: (post: PostItem) => Promise<boolean>;
  onUpdatePost: (post: PostItem) => Promise<boolean>;
  onOpenProfile: () => void;
  onViewStories: (items: PostItem[], index: number) => void;
}

export function HomeView({
  userName,
  avatarSrc,
  posts,
  onAddPost,
  onUpdatePost,
  onOpenProfile,
  onViewStories,
}: HomeViewProps) {
  const storyInputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');

  const stories = posts.filter((p) => p.story && Date.now() - p.at < 864e5);
  const feed = posts.filter((p) => !p.story && !p.highlight && !p.listing);

  const handleStoryPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const total = files.reduce((n, f) => n + f.size, 0);
    if (files.length > 10) {
      setNotice('Choose up to 10 files.');
      e.target.value = '';
      return;
    }
    if (total > 50e6) {
      setNotice('Choose files under 50 MB in total.');
      e.target.value = '';
      return;
    }
    const now = Date.now();
    let ok = true;
    for (let k = files.length - 1; k >= 0; k--) {
      const saved = await onAddPost({
        story: true,
        n: userName,
        t: '',
        file: files[k],
        at: now + k,
      });
      ok = saved && ok;
    }
    e.target.value = '';
    setNotice(ok ? '' : 'Could not save story on this device.');
  };

  return (
    <div className="space-y-2.5 sm:space-y-4">
      <Composer
        userName={userName}
        avatarSrc={avatarSrc}
        onOpenProfile={onOpenProfile}
        onAddPost={onAddPost}
      />

      {notice && (
        <p className="mx-3 sm:mx-0 text-xs text-[#ffe9a0] bg-[#4a3f10] rounded-lg px-3 py-2">
          {notice}
        </p>
      )}

      <div className="flex gap-2.5 overflow-x-auto no-scrollbar px-3 sm:px-0 py-1">
        <button
          type="button"
          onClick={() => storyInputRef.current?.click()}
          className="relative flex-none w-[108px] h-[172px] rounded-2xl overflow-hidden bg-[#202124] border border-[#34373c] text-white cursor-pointer group"
        >
          <span
            className="absolute inset-x-0 top-0 bottom-12 bg-[#1c7c0f] bg-cover bg-center flex items-center justify-center text-3xl font-bold"
            style={avatarSrc ? { backgroundImage: `url(${avatarSrc})` } : undefined}
          >
            {!avatarSrc && getPersonInitial(userName)}
          </span>
          <span className="absolute left-1/2 -translate-x-1/2 bottom-8 w-8 h-8 rounded-full bg-[#1c7c0f] border-2 border-[#202124] flex items-center justify-center">
            <Plus className="w-4 h-4 text-white" />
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
          const url = story.file ? getBlobUrl(story.file) : story.pic || '';
          const isVideo = isVideoBlob(story.file);
          return (
            <button
              key={story.at}
              type="button"
              onClick={() => onViewStories(stories, idx)}
              className="relative flex-none w-[108px] h-[172px] rounded-2xl overflow-hidden bg-[#2a2c30] cursor-pointer"
            >
              {isVideo ? (
                <video
                  src={`${url}#t=0.1`}
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={url}
                  alt={userName}
                  className="w-full h-full object-cover"
                />
              )}
              <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
              <Avatar
                name={userName}
                src={avatarSrc}
                size="xs"
                className="absolute top-2 left-2 ring-2 ring-[#1c7c0f]"
              />
              <span className="absolute inset-x-2 bottom-2 text-left text-xs font-semibold text-white truncate">
                {userName}
              </span>
            </button>
          );
        })}
      </div>

      {!feed.length ? (
        <div className="bg-[#202124] rounded-none sm:rounded-2xl p-6 text-center border-y border-x-0 sm:border-x border-[#34373c]/80">
          <p className="text-sm text-[#b0b3b8]">No posts yet. Share your first photo or video.</p>
        </div>
      ) : (
        <div className="space-y-2.5 sm:space-y-3.5">
          {feed.map((post) => (
            <PostCard
              key={post.at}
              post={post}
              userName={userName}
              avatarSrc={avatarSrc}
              onOpenProfile={onOpenProfile}
              onUpdatePost={onUpdatePost}
            />
          ))}
        </div>
      )}
    </div>
  );
}
