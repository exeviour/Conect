import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Briefcase,
  Cake,
  Camera,
  GraduationCap,
  Home,
  MapPin,
  Megaphone,
  Pencil,
  Plus,
  Star,
  UserPlus,
} from 'lucide-react';
import type { PostItem, ProfileInfo, ProfileTab, SocialState } from '../types';
import { PEOPLE } from '../data/constants';
import { getBlobUrl, getPersonInitial, isImageBlob, isVideoBlob, resizeImageToDataUrl } from '../utils/storage';
import { Avatar } from './Avatar';
import { Composer } from './Composer';
import { PostCard } from './PostCard';

interface ProfileViewProps {
  mode: 'profile' | 'edit';
  userName: string;
  info: ProfileInfo;
  posts: PostItem[];
  social: SocialState;
  onUpdateName: (name: string) => void;
  onUpdateInfo: (patch: Partial<ProfileInfo>) => boolean;
  onAddPost: (post: PostItem) => Promise<boolean>;
  onUpdatePost: (post: PostItem) => Promise<boolean>;
  onSwitchMode: (mode: 'profile' | 'edit') => void;
  onComingSoon: (name: string) => void;
  onOpenSampleProfile: (id: string) => void;
  onFindFriends: () => void;
  onViewStories: (items: PostItem[], index: number) => void;
}

interface EditFieldDef {
  key: string;
  label: string;
  type?: 'area' | 'date' | 'tel' | 'email' | 'url' | string[];
}

const EDIT_SECTIONS: { title: string; fields: EditFieldDef[] }[] = [
  {
    title: 'Intro',
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'bio', label: 'Bio', type: 'area' },
      { key: 'pinned', label: 'Pinned details', type: 'area' },
    ],
  },
  {
    title: 'Category',
    fields: [
      { key: 'category', label: 'Category' },
      { key: 'pageType', label: 'Page type', type: ['Personal', 'Business', 'Creator'] },
    ],
  },
  {
    title: 'Personal details',
    fields: [
      { key: 'city', label: 'Current city' },
      { key: 'hometown', label: 'Hometown' },
      { key: 'birthday', label: 'Birthday', type: 'date' },
      {
        key: 'relationship',
        label: 'Relationship status',
        type: ['Single', 'In a relationship', 'Engaged', 'Married', 'Prefer not to say'],
      },
      { key: 'family', label: 'Family', type: 'area' },
      { key: 'gender', label: 'Gender', type: ['Female', 'Male', 'Other', 'Prefer not to say'] },
      { key: 'languages', label: 'Languages' },
    ],
  },
  {
    title: 'Work',
    fields: [{ key: 'work', label: 'Work experience (company, job, dates; one per line)', type: 'area' }],
  },
  {
    title: 'Education',
    fields: [
      { key: 'school', label: 'Secondary school', type: 'area' },
      { key: 'university', label: 'College or university', type: 'area' },
    ],
  },
  {
    title: 'Hobbies and interests',
    fields: [
      { key: 'hobbies', label: 'Hobbies' },
      { key: 'music', label: 'Music' },
      { key: 'tv', label: 'TV programmes' },
      { key: 'films', label: 'Films' },
      { key: 'games', label: 'Games' },
      { key: 'sports', label: 'Sports teams and athletes' },
    ],
  },
  {
    title: 'Travel',
    fields: [{ key: 'places', label: 'Places' }],
  },
  {
    title: 'Links and offers',
    fields: [
      { key: 'links', label: 'Websites, blogs, portfolios', type: 'area' },
      { key: 'groups', label: 'Groups', type: 'area' },
      { key: 'offers', label: 'Promotions or affiliate links', type: 'area' },
    ],
  },
  {
    title: 'Contact info',
    fields: [
      { key: 'social', label: 'Social media' },
      { key: 'phone', label: 'Phone number', type: 'tel' },
      { key: 'email', label: 'Email address', type: 'email' },
      { key: 'media', label: 'Media kit link', type: 'url' },
    ],
  },
];

export function ProfileView({
  mode,
  userName,
  info,
  posts,
  social,
  onUpdateName,
  onUpdateInfo,
  onAddPost,
  onUpdatePost,
  onSwitchMode,
  onComingSoon,
  onOpenSampleProfile,
  onFindFriends,
  onViewStories,
}: ProfileViewProps) {
  const [tab, setTab] = useState<ProfileTab>('All');
  const [saveNotice, setSaveNotice] = useState('');
  const [showAllFriends, setShowAllFriends] = useState(false);
  const storyInputRef = useRef<HTMLInputElement>(null);
  const highlightInputRef = useRef<HTMLInputElement>(null);

  if (mode === 'edit') {
    const handlePhotoUpload = async (
      e: React.ChangeEvent<HTMLInputElement>,
      key: 'cover' | 'avatar',
      maxWidth: number
    ) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await resizeImageToDataUrl(file, maxWidth, 0.72);
        const ok = onUpdateInfo({ [key]: dataUrl });
        setSaveNotice(ok ? 'Saved.' : 'Storage is full. This photo was not saved.');
      } catch {
        setSaveNotice('Could not load photo.');
      }
    };

    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => onSwitchMode('profile')}
          className="w-full h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Done
        </button>

        {saveNotice && (
          <p className="text-xs text-[#ffe9a0] bg-[#4a3f10] rounded-lg px-3 py-2">{saveNotice}</p>
        )}

        <div className="bg-[#202124] rounded-2xl overflow-hidden pb-4 border border-[#34373c]/80">
          <label className="relative h-36 bg-[#2a2c30] flex items-center justify-center cursor-pointer overflow-hidden">
            {info.cover && (
              <img
                src={info.cover}
                alt="Cover photo"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            <span className="relative inline-flex items-center gap-1.5 bg-black/70 text-white text-xs font-medium px-3 py-1.5 rounded-lg">
              <Camera className="w-3.5 h-3.5" />
              Cover photo
            </span>
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => handlePhotoUpload(e, 'cover', 800)}
            />
          </label>

          <label className="relative -mt-12 mx-auto w-28 h-28 rounded-full bg-[#2a2c30] border-4 border-[#202124] flex items-center justify-center cursor-pointer overflow-hidden">
            {info.avatar && (
              <img
                src={info.avatar}
                alt="Profile photo"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            <span className="relative inline-flex items-center gap-1 bg-black/70 text-white text-[11px] font-medium px-2.5 py-1 rounded-lg">
              <Camera className="w-3 h-3" />
              Photo
            </span>
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => handlePhotoUpload(e, 'avatar', 300)}
            />
          </label>
        </div>

        <div className="space-y-3">
          {EDIT_SECTIONS.map((section) => (
            <details
              key={section.title}
              open={section.title === 'Intro'}
              className="bg-[#202124] rounded-2xl p-4 border border-[#34373c]/80"
            >
              <summary className="font-bold text-base text-[#e8e9eb] cursor-pointer">
                {section.title}
              </summary>
              <div className="mt-3 space-y-3">
                {section.fields.map((field) => {
                  const val =
                    field.key === 'name'
                      ? userName === 'Guest'
                        ? ''
                        : userName
                      : info[field.key] || '';

                  const handleChange = (v: string) => {
                    if (field.key === 'name') {
                      onUpdateName(v.trim() || 'Guest');
                      setSaveNotice('Saved.');
                    } else {
                      const ok = onUpdateInfo({ [field.key]: v });
                      setSaveNotice(ok ? 'Saved.' : 'Could not save on this device.');
                    }
                  };

                  return (
                    <label key={field.key} className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#b0b3b8]">{field.label}</span>
                      {Array.isArray(field.type) ? (
                        <select
                          value={val}
                          onChange={(e) => handleChange(e.target.value)}
                          className="w-full h-11 px-3 rounded-xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] focus:outline-none focus:border-[#6cc85a]"
                        >
                          <option value="">Choose</option>
                          {field.type.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : field.type === 'area' ? (
                        <textarea
                          value={val}
                          onChange={(e) => handleChange(e.target.value)}
                          rows={2}
                          className="w-full p-3 rounded-xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] focus:outline-none focus:border-[#6cc85a]"
                        />
                      ) : (
                        <input
                          type={field.type || 'text'}
                          value={val}
                          onChange={(e) => handleChange(e.target.value)}
                          className="w-full h-11 px-3.5 rounded-xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] focus:outline-none focus:border-[#6cc85a]"
                        />
                      )}
                    </label>
                  );
                })}
              </div>
            </details>
          ))}
        </div>
      </div>
    );
  }

  if (showAllFriends) {
    return (
      <div className="space-y-4 px-3 py-4 sm:p-0">
        <button
          type="button"
          onClick={() => setShowAllFriends(false)}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#2a2c30] hover:bg-[#34373c] text-sm font-medium text-[#e8e9eb] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="bg-[#202124] rounded-2xl p-4 border border-[#34373c]/80">
          <h3 className="text-base font-bold text-[#e8e9eb] mb-4">
            Friends ({social.friends.length})
          </h3>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 text-center">
            {social.friends.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => onOpenSampleProfile(id)}
                className="flex flex-col items-center gap-1.5 cursor-pointer"
              >
                <Avatar name={PEOPLE[id]} size="lg" />
                <span className="text-xs font-semibold text-[#e8e9eb] truncate max-w-full">
                  {PEOPLE[id]}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const mine = posts.filter((p) => !p.story && !p.highlight && !p.listing);
  const highlights = posts.filter((p) => p.highlight);
  const favsCount = mine.filter((p) => p.fav).length;

  const filteredPosts =
    tab === 'All'
      ? mine
      : tab === 'Memories'
        ? mine.filter((p) => {
            const d = new Date(p.at);
            const now = new Date();
            return (
              d.getDate() === now.getDate() &&
              d.getMonth() === now.getMonth() &&
              d.getFullYear() < now.getFullYear()
            );
          })
        : tab === 'Reels'
          ? mine.filter((p) => (p.files || [p.file]).some((f) => isVideoBlob(f)))
          : mine.filter(
              (p) => p.pic || (p.files || [p.file]).some((f) => isImageBlob(f))
            );

  const handleUploadMedia = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'story' | 'highlight'
  ) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const now = Date.now();
    for (let k = files.length - 1; k >= 0; k--) {
      await onAddPost({
        [kind]: true,
        n: userName,
        t: '',
        file: files[k],
        at: now + k,
      });
    }
    e.target.value = '';
  };

  const glanceRows = [
    { icon: MapPin, label: 'Lives in ', value: info.city },
    { icon: Home, label: 'From ', value: info.hometown },
    {
      icon: Cake,
      label: 'Born ',
      value: info.birthday
        ? new Date(`${info.birthday}T00:00`).toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })
        : '',
    },
    { icon: Briefcase, label: 'Works at ', value: (info.work || '').split('\n')[0] },
    {
      icon: GraduationCap,
      label: 'Studied at ',
      value: (info.university || info.school || '').split('\n')[0],
    },
  ].filter((r) => Boolean(r.value));

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="bg-[#202124] rounded-none sm:rounded-2xl overflow-hidden pb-5 text-center border-b border-x-0 sm:border border-[#34373c]/80">
        <div
          className="h-36 bg-[#2f3237] bg-cover bg-center"
          style={info.cover ? { backgroundImage: `url(${info.cover})` } : undefined}
        />
        <div className="flex justify-center -mt-12">
          <Avatar
            name={userName}
            src={info.avatar}
            size="xl"
            className="border-4 border-[#202124]"
          />
        </div>
        <h2 className="text-xl font-bold text-[#e8e9eb] mt-2.5">{userName}</h2>
        {info.category && <p className="text-xs text-[#9aa0a6] mt-0.5">{info.category}</p>}
        <p className="text-xs font-semibold text-[#b0b3b8] mt-1.5 tabular-nums">
          0 followers · 0 following · {mine.length} posts
        </p>
        {info.bio && (
          <p className="text-sm text-[#d0d3d8] max-w-sm mx-auto mt-2 px-4">{info.bio}</p>
        )}
      </div>

      <div className="px-3 sm:px-0 space-y-2.5">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onComingSoon('Business Dashboard')}
            className="h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <BarChart3 className="w-4 h-4" />
            Business Dashboard
          </button>

          <button
            type="button"
            onClick={() => storyInputRef.current?.click()}
            className="h-11 rounded-xl bg-[#2a2c30] hover:bg-[#34373c] text-[#e8e9eb] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add to story
          </button>
          <input
            ref={storyInputRef}
            type="file"
            accept="image/*,video/*"
            multiple
            hidden
            onChange={(e) => handleUploadMedia(e, 'story')}
          />
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => onSwitchMode('edit')}
            className="w-full h-11 rounded-xl bg-[#2a2c30] hover:bg-[#34373c] text-[#e8e9eb] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
            Edit profile
          </button>

          <button
            type="button"
            onClick={() => onComingSoon('Advertise')}
            className="w-full h-11 rounded-xl bg-[#2a2c30] hover:bg-[#34373c] text-[#e8e9eb] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Megaphone className="w-4 h-4" />
            Advertise
          </button>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {(['All', 'Reels', 'Photos', 'Memories', 'Events'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`h-10 px-4 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === t ? 'bg-[#1f4a1a] text-[#9fe08f]' : 'text-[#b0b3b8] hover:bg-[#2a2c30]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {tab === 'Events' ? (
        <div className="bg-[#202124] rounded-none sm:rounded-2xl p-6 text-center text-sm text-[#9aa0a6] border-y border-x-0 sm:border-x border-[#34373c]/80">
          No events yet.
        </div>
      ) : tab !== 'All' ? (
        filteredPosts.length ? (
          <div className="space-y-2.5 sm:space-y-3.5">
            {filteredPosts.map((p) => (
              <PostCard
                key={p.at}
                post={p}
                userName={userName}
                avatarSrc={info.avatar}
                onOpenProfile={() => onSwitchMode('profile')}
                onUpdatePost={onUpdatePost}
              />
            ))}
          </div>
        ) : (
          <div className="bg-[#202124] rounded-none sm:rounded-2xl p-6 text-center text-sm text-[#9aa0a6] border-y border-x-0 sm:border-x border-[#34373c]/80">
            Nothing here yet.
          </div>
        )
      ) : (
        <div className="space-y-3 sm:space-y-4">
          <div className="bg-[#202124] rounded-none sm:rounded-2xl p-4 border-y border-x-0 sm:border-x border-[#34373c]/80 space-y-2">
            <h3 className="text-sm font-bold text-[#e8e9eb]">At a glance</h3>
            {glanceRows.length === 0 ? (
              <p className="text-sm text-[#9aa0a6]">Tap Edit profile to add your details.</p>
            ) : (
              glanceRows.map((row) => (
                <p key={row.label} className="text-sm text-[#d0d3d8] flex items-center gap-2.5">
                  <row.icon className="w-4 h-4 text-[#9fe08f] shrink-0" />
                  <span>
                    {row.label}
                    {row.value}
                  </span>
                </p>
              ))
            )}
          </div>

          <div className="bg-[#202124] rounded-none sm:rounded-2xl p-4 border-y border-x-0 sm:border-x border-[#34373c]/80">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#e8e9eb] tabular-nums">
                Friends ({social.friends.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowAllFriends(true)}
                className="text-sm font-semibold text-[#6cc85a] hover:underline cursor-pointer"
              >
                See all
              </button>
            </div>
            {social.friends.length ? (
              <div className="grid grid-cols-4 gap-2.5 text-center">
                {social.friends.slice(0, 4).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onOpenSampleProfile(id)}
                    className="flex flex-col items-center gap-1.5 cursor-pointer"
                  >
                    <Avatar name={PEOPLE[id]} size="lg" />
                    <span className="text-xs font-semibold text-[#e8e9eb] truncate max-w-full">
                      {PEOPLE[id]}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <button
                type="button"
                onClick={onFindFriends}
                className="w-full h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                Find friends
              </button>
            )}
          </div>

          <div className="flex gap-2.5 overflow-x-auto no-scrollbar px-3 sm:px-0 pb-1">
            <button
              type="button"
              onClick={() => highlightInputRef.current?.click()}
              className="relative flex-none w-[108px] h-[168px] rounded-2xl overflow-hidden bg-[#202124] border border-[#34373c] text-white cursor-pointer"
            >
              <span
                className="absolute inset-x-0 top-0 bottom-12 bg-[#1c7c0f] bg-cover bg-center flex items-center justify-center text-3xl font-bold"
                style={info.avatar ? { backgroundImage: `url(${info.avatar})` } : undefined}
              >
                {!info.avatar && getPersonInitial(userName)}
              </span>
              <span className="absolute left-1/2 -translate-x-1/2 bottom-8 w-8 h-8 rounded-full bg-[#1c7c0f] border-2 border-[#202124] flex items-center justify-center">
                <Plus className="w-4 h-4 text-white" />
              </span>
              <span className="absolute inset-x-1 bottom-2 text-xs font-semibold text-center leading-tight">
                Create highlight
              </span>
            </button>
            <input
              ref={highlightInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              hidden
              onChange={(e) => handleUploadMedia(e, 'highlight')}
            />

            {highlights.map((h, idx) => {
              const url = h.file ? getBlobUrl(h.file) : h.pic || '';
              const isVideo = isVideoBlob(h.file);
              return (
                <button
                  key={h.at}
                  type="button"
                  onClick={() => onViewStories(highlights, idx)}
                  className="relative flex-none w-[108px] h-[168px] rounded-2xl overflow-hidden bg-[#2a2c30] cursor-pointer"
                >
                  {isVideo ? (
                    <video
                      src={`${url}#t=0.1`}
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img src={url} alt="Highlight" className="w-full h-full object-cover" />
                  )}
                </button>
              );
            })}
          </div>

          <h3 className="text-base font-bold text-[#e8e9eb] px-3 sm:px-0">All posts</h3>

          <Composer
            userName={userName}
            avatarSrc={info.avatar}
            onOpenProfile={() => onSwitchMode('profile')}
            onAddPost={onAddPost}
          />

          <div className="space-y-2.5 sm:space-y-3.5">
            {mine.map((p) => (
              <PostCard
                key={p.at}
                post={p}
                userName={userName}
                avatarSrc={info.avatar}
                onOpenProfile={() => onSwitchMode('profile')}
                onUpdatePost={onUpdatePost}
              />
            ))}
          </div>

          {favsCount > 0 && (
            <div className="bg-[#202124] rounded-none sm:rounded-2xl p-4 text-sm text-[#e8e9eb] flex items-center gap-2 border-y border-x-0 sm:border-x border-[#34373c]/80">
              <Star className="w-4 h-4 text-[#f5c542] fill-[#f5c542]" />
              <span className="tabular-nums">
                {favsCount} in favorites (marked with a filled bookmark)
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
