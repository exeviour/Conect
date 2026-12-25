import React, { useEffect, useRef, useState } from 'react';
import { signOut } from 'firebase/auth';
import {
  ArrowLeft,
  Briefcase,
  Cake,
  Camera,
  GraduationCap,
  Home,
  LogOut,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  UserPlus,
  Video,
} from 'lucide-react';
import type {
  CloudPost,
  Friendship,
  MediaRect,
  PrivateUserInfo,
  ProfileTab,
  PublicProfile,
} from '../types';
import { auth, getFriendlyError } from '../lib/firebase';
import {
  acceptFriendRequest,
  createCloudPost,
  getPrivateUserInfo,
  removeFriendship,
  sendFriendRequest,
  updatePrivateUserInfo,
  updatePublicProfile,
  updateUserPresence,
} from '../services/firestore';
import { uploadMediaFile } from '../services/media';
import { getPersonInitial } from '../utils/storage';
import { Avatar } from './Avatar';
import { Composer } from './Composer';
import { PostCard } from './PostCard';

interface ProfileViewProps {
  mode: 'profile' | 'edit';
  me: PublicProfile;
  targetProfile: PublicProfile;
  profilesMap: Record<string, PublicProfile>;
  posts: CloudPost[];
  friendships: Friendship[];
  savedPostIds: Set<string>;
  onSwitchMode: (mode: 'profile' | 'edit') => void;
  onBack?: () => void;
  onOpenUser: (uid: string) => void;
  onMessageUser: (uid: string) => void;
  onStartCall: (peer: PublicProfile, video: boolean) => void;
  onFindFriends: () => void;
  onViewStories: (items: CloudPost[], index: number) => void;
  onOpenMedia: (
    posts: CloudPost[],
    postIndex: number,
    mediaIndex: number,
    originRect?: MediaRect
  ) => void;
}

interface EditFieldDef {
  key: string;
  label: string;
  scope: 'public' | 'private';
  type?: 'area' | 'date' | 'tel' | 'email' | 'url' | string[];
}

const EDIT_SECTIONS: { title: string; fields: EditFieldDef[] }[] = [
  {
    title: 'Intro',
    fields: [
      { key: 'displayName', label: 'Display name', scope: 'public' },
      { key: 'bio', label: 'Bio', scope: 'public', type: 'area' },
      { key: 'pinned', label: 'Pinned details', scope: 'public', type: 'area' },
    ],
  },
  {
    title: 'Category',
    fields: [
      { key: 'category', label: 'Category', scope: 'public' },
      {
        key: 'pageType',
        label: 'Page type',
        scope: 'public',
        type: ['Personal', 'Business', 'Creator'],
      },
    ],
  },
  {
    title: 'Location & work',
    fields: [
      { key: 'city', label: 'Current city', scope: 'public' },
      { key: 'hometown', label: 'Hometown', scope: 'public' },
      {
        key: 'work',
        label: 'Work experience (one per line)',
        scope: 'public',
        type: 'area',
      },
      { key: 'school', label: 'Secondary school', scope: 'public', type: 'area' },
      { key: 'university', label: 'College or university', scope: 'public', type: 'area' },
    ],
  },
  {
    title: 'Interests & links',
    fields: [
      { key: 'hobbies', label: 'Hobbies', scope: 'public' },
      { key: 'music', label: 'Music', scope: 'public' },
      { key: 'films', label: 'Films', scope: 'public' },
      { key: 'sports', label: 'Sports', scope: 'public' },
      { key: 'links', label: 'Websites or links', scope: 'public', type: 'area' },
      { key: 'socialLinks', label: 'Social links', scope: 'public' },
    ],
  },
  {
    title: 'Private details (only you can see these)',
    fields: [
      { key: 'birthday', label: 'Birthday', scope: 'private', type: 'date' },
      {
        key: 'relationship',
        label: 'Relationship status',
        scope: 'private',
        type: ['Single', 'In a relationship', 'Engaged', 'Married', 'Prefer not to say'],
      },
      { key: 'gender', label: 'Gender', scope: 'private', type: ['Female', 'Male', 'Other', 'Prefer not to say'] },
      { key: 'languages', label: 'Languages', scope: 'private' },
      { key: 'family', label: 'Family', scope: 'private', type: 'area' },
      { key: 'phone', label: 'Phone number', scope: 'private', type: 'tel' },
      { key: 'email', label: 'Email address', scope: 'private', type: 'email' },
      { key: 'mediaKit', label: 'Media kit link', scope: 'private', type: 'url' },
    ],
  },
];

export function ProfileView({
  mode,
  me,
  targetProfile,
  profilesMap,
  posts,
  friendships,
  savedPostIds,
  onSwitchMode,
  onBack,
  onOpenUser,
  onMessageUser,
  onStartCall,
  onFindFriends,
  onViewStories,
  onOpenMedia,
}: ProfileViewProps) {
  const isMe = targetProfile.uid === me.uid;
  const [tab, setTab] = useState<ProfileTab>('All');
  const [saveNotice, setSaveNotice] = useState('');
  const [showAllFriends, setShowAllFriends] = useState(false);
  const [privateInfo, setPrivateInfo] = useState<PrivateUserInfo | null>(null);
  const [publicDraft, setPublicDraft] = useState<Record<string, string>>({});
  const [privateDraft, setPrivateDraft] = useState<Record<string, string>>({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<'cover' | 'avatar' | null>(null);
  const storyInputRef = useRef<HTMLInputElement>(null);
  const highlightInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isMe) return;
    void getPrivateUserInfo(me.uid)
      .then((info) => {
        setPrivateInfo(info);
        setPrivateDraft({
          birthday: info?.birthday || '',
          relationship: info?.relationship || '',
          gender: info?.gender || '',
          languages: info?.languages || '',
          family: info?.family || '',
          phone: info?.phone || '',
          email: info?.email || '',
          mediaKit: info?.mediaKit || '',
        });
      })
      .catch(() => {
        // Ignore private info fetch errors on initial load
      });
    setPublicDraft({
      displayName: me.displayName || '',
      bio: me.bio || '',
      pinned: me.pinned || '',
      category: me.category || '',
      pageType: me.pageType || '',
      city: me.city || '',
      hometown: me.hometown || '',
      work: me.work || '',
      school: me.school || '',
      university: me.university || '',
      hobbies: me.hobbies || '',
      music: me.music || '',
      films: me.films || '',
      sports: me.sports || '',
      links: me.links || '',
      socialLinks: me.socialLinks || '',
    });
  }, [isMe, me.uid, mode]);

  if (mode === 'edit' && isMe) {
    const handlePhotoUpload = async (
      e: React.ChangeEvent<HTMLInputElement>,
      kind: 'cover' | 'avatar'
    ) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || uploadingKind) return;
      setUploadingKind(kind);
      setSaveNotice(`Uploading ${kind === 'avatar' ? 'profile' : 'cover'} photo...`);
      try {
        const uploaded = await uploadMediaFile(
          me.uid,
          kind === 'avatar' ? 'avatars' : 'covers',
          file
        );
        await updatePublicProfile(me.uid, {
          [kind === 'avatar' ? 'avatarUrl' : 'coverUrl']: uploaded.url,
        });
        setSaveNotice('Photo saved.');
      } catch (err) {
        setSaveNotice(getFriendlyError(err, 'Could not upload photo.'));
      } finally {
        setUploadingKind(null);
      }
    };

    const handleSaveAll = async () => {
      setSavingEdit(true);
      setSaveNotice('');
      try {
        await updatePublicProfile(me.uid, {
          displayName: publicDraft.displayName,
          bio: publicDraft.bio,
          pinned: publicDraft.pinned,
          category: publicDraft.category,
          pageType: publicDraft.pageType as PublicProfile['pageType'],
          city: publicDraft.city,
          hometown: publicDraft.hometown,
          work: publicDraft.work,
          school: publicDraft.school,
          university: publicDraft.university,
          hobbies: publicDraft.hobbies,
          music: publicDraft.music,
          films: publicDraft.films,
          sports: publicDraft.sports,
          links: publicDraft.links,
          socialLinks: publicDraft.socialLinks,
        });
        await updatePrivateUserInfo(me.uid, privateDraft);
        onSwitchMode('profile');
      } catch (err) {
        setSaveNotice(getFriendlyError(err, 'Could not save profile changes.'));
      } finally {
        setSavingEdit(false);
      }
    };

    return (
      <div className="space-y-4 px-3 py-4 sm:p-0">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onSwitchMode('profile')}
            className="h-11 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Cancel
          </button>
          <button
            type="button"
            disabled={savingEdit}
            onClick={() => void handleSaveAll()}
            className="h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
          >
            {savingEdit ? 'Saving...' : 'Save changes'}
          </button>
        </div>

        {saveNotice && (
          <p className="text-xs text-[var(--c-warn-text)] bg-[var(--c-warn-bg)] rounded-lg px-3 py-2">{saveNotice}</p>
        )}

        <div className="bg-[var(--c-surface)] rounded-2xl overflow-hidden pb-4 border border-[var(--c-line)]/80">
          <label className="relative h-36 bg-[var(--c-raised)] flex items-center justify-center cursor-pointer overflow-hidden">
            {me.coverUrl && (
              <img
                src={me.coverUrl}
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
              disabled={uploadingKind !== null}
              onChange={(e) => void handlePhotoUpload(e, 'cover')}
            />
          </label>

          <label className="relative -mt-12 mx-auto w-28 h-28 rounded-full bg-[var(--c-raised)] border-4 border-[var(--c-surface)] flex items-center justify-center cursor-pointer overflow-hidden">
            {me.avatarUrl && (
              <img
                src={me.avatarUrl}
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
              disabled={uploadingKind !== null}
              onChange={(e) => void handlePhotoUpload(e, 'avatar')}
            />
          </label>
        </div>

        <div className="space-y-3">
          {EDIT_SECTIONS.map((section) => (
            <details
              key={section.title}
              open={section.title === 'Intro'}
              className="bg-[var(--c-surface)] rounded-2xl p-4 border border-[var(--c-line)]/80"
            >
              <summary className="font-bold text-base text-[var(--c-text)] cursor-pointer">
                {section.title}
              </summary>
              <div className="mt-3 space-y-3">
                {section.fields.map((field) => {
                  const val =
                    field.scope === 'public'
                      ? publicDraft[field.key] || ''
                      : privateDraft[field.key] || '';

                  const handleChange = (v: string) => {
                    if (field.scope === 'public') {
                      setPublicDraft((prev) => ({ ...prev, [field.key]: v }));
                    } else {
                      setPrivateDraft((prev) => ({ ...prev, [field.key]: v }));
                    }
                  };

                  return (
                    <label key={field.key} className="block space-y-1.5">
                      <span className="text-xs font-medium text-[var(--c-text-muted)]">{field.label}</span>
                      {Array.isArray(field.type) ? (
                        <select
                          value={val}
                          onChange={(e) => handleChange(e.target.value)}
                          className="w-full h-11 px-3 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] focus:outline-none focus:border-[var(--c-accent-bright)]"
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
                          className="w-full p-3 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] focus:outline-none focus:border-[var(--c-accent-bright)]"
                        />
                      ) : (
                        <input
                          type={field.type || 'text'}
                          value={val}
                          onChange={(e) => handleChange(e.target.value)}
                          className="w-full h-11 px-3.5 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] focus:outline-none focus:border-[var(--c-accent-bright)]"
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

  const acceptedFriends = friendships
    .filter((f) => f.status === 'accepted')
    .map((f) => {
      const otherUid = f.participants[0] === me.uid ? f.participants[1] : f.participants[0];
      return profilesMap[otherUid];
    })
    .filter((p): p is PublicProfile => Boolean(p));

  const relationWithTarget = !isMe
    ? friendships.find((f) => f.participants.includes(targetProfile.uid))
    : undefined;

  if (showAllFriends && isMe) {
    return (
      <div className="space-y-4 px-3 py-4 sm:p-0">
        <button
          type="button"
          onClick={() => setShowAllFriends(false)}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-sm font-medium text-[var(--c-text)] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="bg-[var(--c-surface)] rounded-2xl p-4 border border-[var(--c-line)]/80">
          <h3 className="text-base font-bold text-[var(--c-text)] mb-4">
            Friends ({acceptedFriends.length})
          </h3>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 text-center">
            {acceptedFriends.map((p) => (
              <button
                key={p.uid}
                type="button"
                onClick={() => {
                  setShowAllFriends(false);
                  onOpenUser(p.uid);
                }}
                className="flex flex-col items-center gap-1.5 cursor-pointer"
              >
                <Avatar name={p.displayName} src={p.avatarUrl} size="lg" />
                <span className="text-xs font-semibold text-[var(--c-text)] truncate max-w-full">
                  {p.displayName}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const userPosts = posts.filter(
    (p) => p.authorId === targetProfile.uid && (p.kind === 'post' || p.kind === 'reel')
  );
  const highlights = posts.filter(
    (p) => p.authorId === targetProfile.uid && p.kind === 'highlight' && p.media.length > 0
  );

  const filteredPosts =
    tab === 'All'
      ? userPosts
      : tab === 'Memories'
        ? userPosts.filter((p) => {
            const d = new Date(p.createdAtMs);
            const now = new Date();
            return (
              d.getDate() === now.getDate() &&
              d.getMonth() === now.getMonth() &&
              d.getFullYear() < now.getFullYear()
            );
          })
        : tab === 'Reels'
          ? userPosts.filter((p) => p.media.some((m) => m.type === 'video'))
          : userPosts.filter((p) => p.media.some((m) => m.type === 'image'));

  const handleUploadMedia = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'story' | 'highlight'
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    if (files.length > 10) {
      setSaveNotice('Choose up to 10 files.');
      return;
    }
    setSaveNotice(`Uploading ${kind}...`);
    try {
      const uploadedMedia = [];
      for (const file of files) {
        uploadedMedia.push(await uploadMediaFile(me.uid, 'posts', file));
      }
      await createCloudPost({
        author: me,
        kind,
        text: '',
        media: uploadedMedia,
      });
      setSaveNotice('');
    } catch (err) {
      setSaveNotice(
        err instanceof Error &&
        (err.message.includes('Vercel Blob') || err.message.includes('Video'))
          ? err.message
          : getFriendlyError(err, `Could not upload ${kind}.`)
      );
    }
  };

  const glanceRows = [
    { icon: MapPin, label: 'Lives in ', value: targetProfile.city },
    { icon: Home, label: 'From ', value: targetProfile.hometown },
    ...(isMe && privateInfo?.birthday
      ? [
          {
            icon: Cake,
            label: 'Born ',
            value: new Date(`${privateInfo.birthday}T00:00`).toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            }),
          },
        ]
      : []),
    { icon: Briefcase, label: 'Works at ', value: (targetProfile.work || '').split('\n')[0] },
    {
      icon: GraduationCap,
      label: 'Studied at ',
      value: (targetProfile.university || targetProfile.school || '').split('\n')[0],
    },
  ].filter((r) => Boolean(r.value));

  return (
    <div className="space-y-3 sm:space-y-4">
      {!isMe && onBack && (
        <div className="px-3 pt-3 sm:px-0 sm:pt-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-sm font-medium text-[var(--c-text)] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
        </div>
      )}

      <div className="bg-[var(--c-surface)] rounded-none sm:rounded-2xl overflow-hidden pb-5 text-center border-b border-x-0 sm:border border-[var(--c-line)]/80">
        <div
          className="h-36 bg-[#2f3237] bg-cover bg-center"
          style={
            targetProfile.coverUrl
              ? { backgroundImage: `url(${targetProfile.coverUrl})` }
              : undefined
          }
        />
        <div className="flex justify-center -mt-12">
          <Avatar
            name={targetProfile.displayName}
            src={targetProfile.avatarUrl}
            size="xl"
            className="border-4 border-[var(--c-surface)]"
          />
        </div>
        <h2 className="text-xl font-bold text-[var(--c-text)] mt-2.5">{targetProfile.displayName}</h2>
        {targetProfile.category && (
          <p className="text-xs text-[var(--c-text-dim)] mt-0.5">{targetProfile.category}</p>
        )}
        <p className="text-xs font-semibold text-[var(--c-text-muted)] mt-1.5 tabular-nums">
          {isMe ? `${acceptedFriends.length} friends · ` : ''}
          {userPosts.length} posts
        </p>
        {targetProfile.bio && (
          <p className="text-sm text-[var(--c-text-soft)] max-w-sm mx-auto mt-2 px-4 whitespace-pre-wrap">
            {targetProfile.bio}
          </p>
        )}
      </div>

      {saveNotice && (
        <p className="mx-3 sm:mx-0 text-xs text-[var(--c-warn-text)] bg-[var(--c-warn-bg)] rounded-lg px-3 py-2">
          {saveNotice}
        </p>
      )}

      <div className="px-3 sm:px-0 space-y-2.5">
        {isMe ? (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onSwitchMode('edit')}
                className="h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
                Edit profile
              </button>

              <button
                type="button"
                onClick={() => storyInputRef.current?.click()}
                className="h-11 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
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
                onChange={(e) => void handleUploadMedia(e, 'story')}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                void (async () => {
                  try {
                    sessionStorage.removeItem('conect_nav_v1');
                  } catch {
                    // Ignore storage errors
                  }
                  await updateUserPresence(me.uid, false);
                  await signOut(auth);
                })();
              }}
              className="w-full h-11 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onMessageUser(targetProfile.uid)}
                className="h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                Message
              </button>

              {relationWithTarget?.status === 'accepted' ? (
                <button
                  type="button"
                  onClick={() => void removeFriendship(relationWithTarget.id)}
                  className="h-11 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] text-sm font-semibold cursor-pointer"
                >
                  Unfriend
                </button>
              ) : relationWithTarget?.status === 'pending' &&
                relationWithTarget.recipientId === me.uid ? (
                <button
                  type="button"
                  onClick={() => void acceptFriendRequest(relationWithTarget.id)}
                  className="h-11 rounded-xl bg-[var(--c-accent-soft2)] hover:bg-[#1c7c0f] text-[var(--c-accent-text)] hover:text-[var(--c-text-strong)] text-sm font-semibold cursor-pointer"
                >
                  Accept request
                </button>
              ) : relationWithTarget?.status === 'pending' ? (
                <button
                  type="button"
                  onClick={() => void removeFriendship(relationWithTarget.id)}
                  className="h-11 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] text-sm font-semibold cursor-pointer"
                >
                  Cancel request
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void sendFriendRequest(me.uid, targetProfile.uid)}
                  className="h-11 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  Add friend
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onStartCall(targetProfile, false)}
                className="h-10 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                Audio call
              </button>
              <button
                type="button"
                onClick={() => onStartCall(targetProfile, true)}
                className="h-10 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Video className="w-4 h-4" />
                Video call
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {(['All', 'Reels', 'Photos', 'Memories', 'Events'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`h-10 px-4 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === t ? 'bg-[var(--c-accent-soft2)] text-[var(--c-accent-text)]' : 'text-[var(--c-text-muted)] hover:bg-[var(--c-raised)]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {tab === 'Events' ? (
        <div className="bg-[var(--c-surface)] rounded-none sm:rounded-2xl p-6 text-center text-sm text-[var(--c-text-dim)] border-y border-x-0 sm:border-x border-[var(--c-line)]/80">
          No events yet.
        </div>
      ) : tab !== 'All' ? (
        filteredPosts.length ? (
          <div className="space-y-2.5 sm:space-y-3.5">
            {filteredPosts.map((p) => {
              const mediaList = filteredPosts.filter((x) => x.media.length > 0);
              return (
                <PostCard
                  key={p.id}
                  post={p}
                  me={me}
                  authorProfile={profilesMap[p.authorId]}
                  profilesMap={profilesMap}
                  isSaved={savedPostIds.has(p.id)}
                  onOpenUser={onOpenUser}
                  onOpenMedia={(clickedPost, mediaIdx, originRect) => {
                    const idx = mediaList.findIndex((x) => x.id === clickedPost.id);
                    if (idx >= 0) onOpenMedia(mediaList, idx, mediaIdx, originRect);
                  }}
                />
              );
            })}
          </div>
        ) : (
          <div className="bg-[var(--c-surface)] rounded-none sm:rounded-2xl p-6 text-center text-sm text-[var(--c-text-dim)] border-y border-x-0 sm:border-x border-[var(--c-line)]/80">
            Nothing here yet.
          </div>
        )
      ) : (
        <div className="space-y-3 sm:space-y-4">
          <div className="bg-[var(--c-surface)] rounded-none sm:rounded-2xl p-4 border-y border-x-0 sm:border-x border-[var(--c-line)]/80 space-y-2">
            <h3 className="text-sm font-bold text-[var(--c-text)]">At a glance</h3>
            {glanceRows.length === 0 ? (
              <p className="text-sm text-[var(--c-text-dim)]">
                {isMe ? 'Tap Edit profile to add your details.' : 'No details shared yet.'}
              </p>
            ) : (
              glanceRows.map((row) => (
                <p key={row.label} className="text-sm text-[var(--c-text-soft)] flex items-center gap-2.5">
                  <row.icon className="w-4 h-4 text-[var(--c-accent-text)] shrink-0" />
                  <span>
                    {row.label}
                    {row.value}
                  </span>
                </p>
              ))
            )}
          </div>

          {isMe && (
            <div className="bg-[var(--c-surface)] rounded-none sm:rounded-2xl p-4 border-y border-x-0 sm:border-x border-[var(--c-line)]/80">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-[var(--c-text)] tabular-nums">
                  Friends ({acceptedFriends.length})
                </h3>
                {acceptedFriends.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllFriends(true)}
                    className="text-sm font-semibold text-[var(--c-accent-bright)] hover:underline cursor-pointer"
                  >
                    See all
                  </button>
                )}
              </div>
              {acceptedFriends.length ? (
                <div className="grid grid-cols-4 gap-2.5 text-center">
                  {acceptedFriends.slice(0, 4).map((p) => (
                    <button
                      key={p.uid}
                      type="button"
                      onClick={() => onOpenUser(p.uid)}
                      className="flex flex-col items-center gap-1.5 cursor-pointer"
                    >
                      <Avatar name={p.displayName} src={p.avatarUrl} size="lg" />
                      <span className="text-xs font-semibold text-[var(--c-text)] truncate max-w-full">
                        {p.displayName}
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
          )}

          {(isMe || highlights.length > 0) && (
            <div className="flex gap-2.5 overflow-x-auto no-scrollbar px-3 sm:px-0 pb-1">
              {isMe && (
                <>
                  <button
                    type="button"
                    onClick={() => highlightInputRef.current?.click()}
                    className="relative flex-none w-[108px] h-[168px] rounded-2xl overflow-hidden bg-[var(--c-surface)] border border-[var(--c-line)] text-[var(--c-text)] cursor-pointer"
                  >
                    <span
                      className="absolute inset-x-0 top-0 bottom-12 bg-[#1c7c0f] text-white bg-cover bg-center flex items-center justify-center text-3xl font-bold"
                      style={
                        me.avatarUrl ? { backgroundImage: `url(${me.avatarUrl})` } : undefined
                      }
                    >
                      {!me.avatarUrl && getPersonInitial(me.displayName)}
                    </span>
                    <span className="absolute left-1/2 -translate-x-1/2 bottom-8 w-8 h-8 rounded-full bg-[#1c7c0f] border-2 border-[var(--c-surface)] flex items-center justify-center">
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
                    onChange={(e) => void handleUploadMedia(e, 'highlight')}
                  />
                </>
              )}

              {highlights.map((h, idx) => {
                const media = h.media[0];
                const startSlide = highlights
                  .slice(0, idx)
                  .reduce((n, item) => n + item.media.length, 0);
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => onViewStories(highlights, startSlide)}
                    className="relative flex-none w-[108px] h-[168px] rounded-2xl overflow-hidden bg-[var(--c-raised)] cursor-pointer"
                  >
                    {media.type === 'video' ? (
                      <video
                        src={`${media.url}#t=0.1`}
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img src={media.url} alt="Highlight" className="w-full h-full object-cover" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <h3 className="text-base font-bold text-[var(--c-text)] px-3 sm:px-0">Posts</h3>

          {isMe && <Composer me={me} onOpenProfile={() => onSwitchMode('profile')} />}

          <div className="space-y-2.5 sm:space-y-3.5">
            {userPosts.length === 0 ? (
              <div className="bg-[var(--c-surface)] rounded-none sm:rounded-2xl p-6 text-center text-sm text-[var(--c-text-dim)] border-y border-x-0 sm:border-x border-[var(--c-line)]/80">
                No posts yet.
              </div>
            ) : (
              userPosts.map((p) => {
                const mediaList = userPosts.filter((x) => x.media.length > 0);
                return (
                  <PostCard
                    key={p.id}
                    post={p}
                    me={me}
                    authorProfile={profilesMap[p.authorId]}
                    profilesMap={profilesMap}
                    isSaved={savedPostIds.has(p.id)}
                    onOpenUser={onOpenUser}
                    onOpenMedia={(clickedPost, mediaIdx, originRect) => {
                      const idx = mediaList.findIndex((x) => x.id === clickedPost.id);
                      if (idx >= 0) onOpenMedia(mediaList, idx, mediaIdx, originRect);
                    }}
                  />
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
