import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Film,
  Home,
  MessageCircle,
  ShoppingBag,
  User,
  UserPlus,
} from 'lucide-react';
import type {
  AppState,
  ChatViewMode,
  PostItem,
  ProfileInfo,
  SocialState,
  TabId,
} from './types';
import { PEOPLE } from './data/constants';
import {
  deletePost as deletePostFromDb,
  getAllPosts,
  loadState,
  putPost,
  saveState,
} from './utils/storage';
import { Avatar } from './components/Avatar';
import { HomeView } from './components/HomeView';
import { ChatView } from './components/ChatView';
import { ReelsView } from './components/ReelsView';
import { MarketView } from './components/MarketView';
import { ProfileView } from './components/ProfileView';
import { StoryViewer } from './components/StoryViewer';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const NAV_TABS: { id: TabId; label: string; title: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', title: 'Conect', icon: Home },
  { id: 'chat', label: 'Chat', title: 'Chat', icon: MessageCircle },
  { id: 'explore', label: 'Explore', title: 'Reels', icon: Film },
  { id: 'pay', label: 'Market', title: 'Market', icon: ShoppingBag },
  { id: 'profile', label: 'Profile', title: 'Profile', icon: User },
];

export default function App() {
  const [state, setState] = useState<AppState>(() => loadState());
  const [posts, setPosts] = useState<PostItem[]>(() =>
    (loadState().posts || []).map((p, i) => ({ ...p, at: p.at || i }))
  );
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [chatViewMode, setChatViewMode] = useState<ChatViewMode>('Messages');
  const [openThreadId, setOpenThreadId] = useState('');
  const [sampleProfileId, setSampleProfileId] = useState<string | null>(null);
  const [comingSoon, setComingSoon] = useState<{ name: string; backTab: TabId } | null>(null);
  const [storyViewer, setStoryViewer] = useState<{ items: PostItem[]; index: number } | null>(
    null
  );
  const [activeCall, setActiveCall] = useState<{ id: string; video: boolean } | null>(null);

  useEffect(() => {
    getAllPosts().then((stored) => {
      if (!stored.length) return;
      setPosts((prev) => {
        const have = new Set(prev.map((p) => p.at));
        return [...prev, ...stored.filter((p) => !have.has(p.at))].sort(
          (a, b) => b.at - a.at
        );
      });
    });
  }, []);

  const persistState = (next: AppState): boolean => {
    setState(next);
    return saveState(next);
  };

  const handleAddPost = async (post: PostItem): Promise<boolean> => {
    setPosts((prev) => [post, ...prev].sort((a, b) => b.at - a.at));
    return putPost(post);
  };

  const handleUpdatePost = async (post: PostItem): Promise<boolean> => {
    setPosts((prev) => prev.map((p) => (p.at === post.at ? post : p)));
    return putPost(post);
  };

  const handleDeletePost = async (at: number): Promise<boolean> => {
    setPosts((prev) => prev.filter((p) => p.at !== at));
    return deletePostFromDb(at);
  };

  const handleUpdateSocial = (nextSocial: SocialState) => {
    persistState({ ...state, social: nextSocial });
  };

  const handleSendMessage = (threadId: string, text: string) => {
    const incoming = [
      { t: text, me: true, at: Date.now() },
      { t: 'Got your message (automatic demo reply)', me: false, at: Date.now() + 1 },
    ];
    if (threadId === 'team') {
      persistState({ ...state, chat: [...state.chat, ...incoming] });
    } else {
      const threads = { ...(state.threads || {}) };
      threads[threadId] = [...(threads[threadId] || []), ...incoming];
      persistState({ ...state, threads });
    }
  };

  const handleToggleSaveItem = (key: string) => {
    const saved = state.saved || [];
    const next = saved.includes(key) ? saved.filter((k) => k !== key) : [...saved, key];
    persistState({ ...state, saved: next });
  };

  const handleToggleReelFlag = (list: 'likedReels' | 'favReels', key: string) => {
    const current = state[list] || [];
    const next = current.includes(key) ? current.filter((x) => x !== key) : [...current, key];
    persistState({ ...state, [list]: next });
  };

  const handleUpdateName = (name: string) => {
    persistState({ ...state, name });
  };

  const handleUpdateInfo = (patch: Partial<ProfileInfo>): boolean => {
    const nextInfo = { ...(state.info || {}), ...patch };
    return persistState({ ...state, info: nextInfo });
  };

  const handleMessageSeller = (productTitle: string) => {
    const threads = { ...(state.threads || {}) };
    threads.seller = [
      ...(threads.seller || []),
      { t: `Is the ${productTitle} still available?`, me: true, at: Date.now() },
      {
        t: 'Yes, it is available. (automatic demo reply)',
        me: false,
        at: Date.now() + 1,
      },
    ];
    persistState({ ...state, threads });
    setSampleProfileId(null);
    setComingSoon(null);
    setChatViewMode('Messages');
    setOpenThreadId('seller');
    setActiveTab('chat');
  };

  const handleEndCall = () => {
    if (!activeCall) return;
    const calls = [
      { id: activeCall.id, video: activeCall.video, at: Date.now() },
      ...(state.calls || []),
    ];
    persistState({ ...state, calls });
    setActiveCall(null);
  };

  const navigate = (tab: TabId) => {
    setSampleProfileId(null);
    setComingSoon(null);
    if (tab !== 'chat') setOpenThreadId('');
    setActiveTab(tab);
  };

  const social: SocialState = state.social || {
    friends: ['s2', 's3', 's4', 's5', 's6', 's7'],
    requests: ['s1'],
    hidden: [],
    fav: [],
  };

  const currentTitle = comingSoon
    ? comingSoon.name
    : sampleProfileId
      ? PEOPLE[sampleProfileId] || 'Profile'
      : activeTab === 'edit'
        ? 'Edit profile'
        : NAV_TABS.find((t) => t.id === activeTab)?.title || 'Conect';

  const isHomeHeader = activeTab === 'home' && !comingSoon && !sampleProfileId;

  const isNavActive = (id: TabId) =>
    activeTab === id || (id === 'profile' && activeTab === 'edit');

  return (
    <div className="min-h-dvh h-dvh flex bg-[#141516] text-[#e8e9eb]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-[#2b2e33] bg-[#1a1b1d] p-4">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="text-left px-3 py-2 mb-6 text-2xl font-extrabold tracking-tight text-white cursor-pointer"
        >
          Conect
        </button>

        <nav className="flex-1 space-y-1">
          {NAV_TABS.map(({ id, label, icon: Icon }) => {
            const on = isNavActive(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`w-full h-12 px-3.5 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer ${
                  on
                    ? 'bg-[#1c7c0f] text-white'
                    : 'text-[#b0b3b8] hover:bg-[#2a2c30] hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <PWAInstallButton variant="sidebar" />

        <button
          type="button"
          onClick={() => navigate('profile')}
          className="mt-4 flex items-center gap-3 p-2.5 rounded-xl hover:bg-[#2a2c30] transition-colors text-left cursor-pointer"
        >
          <Avatar name={state.name} src={state.info?.avatar} size="sm" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{state.name}</p>
            <p className="text-xs text-[#9aa0a6]">View profile</p>
          </div>
        </button>
      </aside>

      {/* Main content shell */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        <header
          className={`shrink-0 h-14 flex items-center border-b border-[#2b2e33] bg-[#202124] px-4 ${
            isHomeHeader ? 'justify-between gap-2' : 'justify-center'
          }`}
        >
          <h1
            className={`tracking-tight truncate ${
              isHomeHeader
                ? 'text-xl font-extrabold text-[#9fe08f]'
                : 'text-lg font-bold text-white'
            }`}
          >
            {currentTitle}
          </h1>
          {isHomeHeader && <PWAInstallButton variant="header" />}
        </header>

        <main
          className={`flex-1 min-h-0 ${
            activeTab === 'explore' && !comingSoon && !sampleProfileId
              ? 'overflow-hidden p-0 bg-black'
              : activeTab === 'home' || activeTab === 'profile'
                ? 'overflow-y-auto px-0 py-0 sm:px-6 sm:py-4'
                : 'overflow-y-auto px-3 py-4 sm:px-6'
          }`}
        >
          {activeTab === 'explore' && !comingSoon && !sampleProfileId ? (
            <div className="h-full w-full">
              <ReelsView
                posts={posts}
                userName={state.name}
                avatarSrc={state.info?.avatar}
                likedReels={state.likedReels || []}
                favReels={state.favReels || []}
                onToggleReelFlag={handleToggleReelFlag}
                onAddPost={handleAddPost}
                onUpdatePost={handleUpdatePost}
                onDeletePost={handleDeletePost}
                onOpenProfile={() => navigate('profile')}
              />
            </div>
          ) : (
            <div
              className={`w-full mx-auto pb-4 ${
                activeTab === 'home' || activeTab === 'profile' ? 'sm:max-w-2xl' : 'max-w-2xl'
              }`}
            >
              {comingSoon ? (
                <div className="space-y-4">
                  <div className="bg-[#202124] rounded-2xl p-6 border border-[#34373c]/80 text-sm text-[#e8e9eb]">
                    {comingSoon.name} is coming soon.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const back = comingSoon.backTab;
                      setComingSoon(null);
                      setActiveTab(back);
                    }}
                    className="w-full h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              ) : sampleProfileId ? (
                (() => {
                  const id = sampleProfileId;
                  const isFriend = social.friends.includes(id);
                  return (
                    <div className="space-y-4">
                      <button
                        type="button"
                        onClick={() => setSampleProfileId(null)}
                        className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#2a2c30] hover:bg-[#34373c] text-sm font-medium text-[#e8e9eb] cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        Back
                      </button>

                      <div className="bg-[#202124] rounded-2xl overflow-hidden pb-5 text-center border border-[#34373c]/80">
                        <div className="h-32 bg-[#2f3237]" />
                        <div className="flex justify-center -mt-12">
                          <Avatar
                            name={PEOPLE[id]}
                            size="xl"
                            className="border-4 border-[#202124]"
                          />
                        </div>
                        <h2 className="text-xl font-bold text-white mt-2.5">{PEOPLE[id]}</h2>
                        <p className="text-xs text-[#9aa0a6] mt-1">
                          {id === 'team' ? 'The Pamwe app' : 'Sample profile. Not a real person.'}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSampleProfileId(null);
                            setChatViewMode('Messages');
                            setOpenThreadId(id);
                            setActiveTab('chat');
                          }}
                          className="h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                          Message
                        </button>

                        {id !== 'team' && id !== 'seller' && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isFriend) {
                                handleUpdateSocial({
                                  ...social,
                                  friends: social.friends.filter((f) => f !== id),
                                  fav: social.fav.filter((f) => f !== id),
                                });
                              } else {
                                handleUpdateSocial({
                                  ...social,
                                  friends: [...social.friends, id],
                                  requests: social.requests.filter((f) => f !== id),
                                  hidden: social.hidden.filter((f) => f !== id),
                                });
                              }
                            }}
                            className="h-11 rounded-xl bg-[#2a2c30] hover:bg-[#34373c] text-[#e8e9eb] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {!isFriend && <UserPlus className="w-4 h-4" />}
                            {isFriend ? 'Unfriend' : 'Add friend'}
                          </button>
                        )}
                      </div>

                      <div className="bg-[#202124] rounded-2xl p-6 text-center text-sm text-[#9aa0a6] border border-[#34373c]/80">
                        No posts yet.
                      </div>
                    </div>
                  );
                })()
              ) : activeTab === 'home' ? (
                <HomeView
                  userName={state.name}
                  avatarSrc={state.info?.avatar}
                  posts={posts}
                  onAddPost={handleAddPost}
                  onUpdatePost={handleUpdatePost}
                  onOpenProfile={() => navigate('profile')}
                  onViewStories={(items, index) => setStoryViewer({ items, index })}
                />
              ) : activeTab === 'chat' ? (
                <ChatView
                  cview={chatViewMode}
                  onChangeView={setChatViewMode}
                  openThreadId={openThreadId}
                  onOpenThread={setOpenThreadId}
                  onOpenSampleProfile={(id) => setSampleProfileId(id)}
                  chatMessages={state.chat}
                  threads={state.threads || {}}
                  social={social}
                  calls={state.calls || []}
                  onSendMessage={handleSendMessage}
                  onUpdateSocial={handleUpdateSocial}
                  onStartCall={(id, video) => setActiveCall({ id, video })}
                />
              ) : activeTab === 'pay' ? (
                <MarketView
                  posts={posts}
                  savedKeys={state.saved || []}
                  onToggleSave={handleToggleSaveItem}
                  onAddPost={handleAddPost}
                  onUpdatePost={handleUpdatePost}
                  onMessageSeller={handleMessageSeller}
                  onComingSoon={(name) => setComingSoon({ name, backTab: 'pay' })}
                />
              ) : (
                <ProfileView
                  mode={activeTab === 'edit' ? 'edit' : 'profile'}
                  userName={state.name}
                  info={state.info || {}}
                  posts={posts}
                  social={social}
                  onUpdateName={handleUpdateName}
                  onUpdateInfo={handleUpdateInfo}
                  onAddPost={handleAddPost}
                  onUpdatePost={handleUpdatePost}
                  onSwitchMode={(m) => setActiveTab(m)}
                  onComingSoon={(name) => setComingSoon({ name, backTab: 'profile' })}
                  onOpenSampleProfile={(id) => setSampleProfileId(id)}
                  onFindFriends={() => {
                    setChatViewMode('Friends');
                    setOpenThreadId('');
                    setActiveTab('chat');
                  }}
                  onViewStories={(items, index) => setStoryViewer({ items, index })}
                />
              )}
            </div>
          )}
        </main>

        {/* Mobile bottom nav */}
        <nav className="lg:hidden shrink-0 flex bg-[#202124] border-t border-[#2b2e33] px-1.5 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
          {NAV_TABS.map(({ id, label, icon: Icon }) => {
            const on = isNavActive(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] transition-colors cursor-pointer ${
                  on
                    ? 'bg-[#1c7c0f] text-white font-bold'
                    : 'text-[#b0b3b8] hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Story / Highlight Viewer */}
      {storyViewer && (
        <StoryViewer
          items={storyViewer.items}
          initialIndex={storyViewer.index}
          userName={state.name}
          avatarSrc={state.info?.avatar}
          onClose={() => setStoryViewer(null)}
          onOpenProfile={() => navigate('profile')}
        />
      )}

      {/* Demo Call Overlay */}
      {activeCall && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center gap-5 p-6 text-center text-white">
          <Avatar name={PEOPLE[activeCall.id]} size="xl" />
          <h2 className="text-2xl font-bold">{PEOPLE[activeCall.id]}</h2>
          <p className="text-sm text-white/75">
            {activeCall.video ? 'Video' : 'Audio'} call (demo, no real call is made)
          </p>
          <button
            type="button"
            onClick={handleEndCall}
            className="w-full max-w-[220px] h-12 rounded-xl bg-[#c62828] hover:bg-[#d93636] text-white font-semibold cursor-pointer transition-colors"
          >
            End call
          </button>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
