import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Film,
  Home,
  Loader2,
  MessageCircle,
  ShoppingBag,
  User as UserIcon,
} from 'lucide-react';
import type {
  Bookmark,
  ChatViewMode,
  CloudCall,
  CloudListing,
  CloudPost,
  Conversation,
  Friendship,
  PublicProfile,
  TabId,
} from './types';
import { auth } from './lib/firebase';
import {
  createCallSession,
  ensureUserProfile,
  sendChatMessage,
  subscribeBookmarks,
  subscribeCalls,
  subscribeConversations,
  subscribeFriendships,
  subscribeListings,
  subscribePosts,
  subscribeProfiles,
} from './services/firestore';
import { makePairId } from './services/validation';
import { Avatar } from './components/Avatar';
import { AuthGate } from './components/AuthGate';
import { CallOverlay } from './components/CallOverlay';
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
  { id: 'profile', label: 'Profile', title: 'Profile', icon: UserIcon },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [me, setMe] = useState<PublicProfile | null>(null);

  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [posts, setPosts] = useState<CloudPost[]>([]);
  const [listings, setListings] = useState<CloudListing[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [calls, setCalls] = useState<CloudCall[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);

  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [chatViewMode, setChatViewMode] = useState<ChatViewMode>('Messages');
  const [openPeerUid, setOpenPeerUid] = useState('');
  const [viewUserUid, setViewUserUid] = useState<string | null>(null);
  const [comingSoon, setComingSoon] = useState<{ name: string; backTab: TabId } | null>(null);
  const [storyViewer, setStoryViewer] = useState<{ items: CloudPost[]; index: number } | null>(
    null
  );
  const [activeCallId, setActiveCallId] = useState<string | null>(null);

  // Auth readiness gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (!user) {
        setMe(null);
        setProfiles([]);
        setPosts([]);
        setListings([]);
        setFriendships([]);
        setConversations([]);
        setCalls([]);
        setBookmarks([]);
        setActiveCallId(null);
        setAuthReady(true);
        return;
      }
      try {
        const profile = await ensureUserProfile(user);
        setMe(profile);
      } catch (err) {
        console.error('Failed to bootstrap profile:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Real-time cloud subscriptions once authenticated
  const uid = fbUser?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsubs = [
      subscribeProfiles((list) => {
        setProfiles(list);
        const mine = list.find((p) => p.uid === uid);
        if (mine) setMe(mine);
      }),
      subscribePosts(setPosts),
      subscribeListings(setListings),
      subscribeFriendships(uid, setFriendships),
      subscribeConversations(uid, setConversations),
      subscribeCalls(uid, setCalls),
      subscribeBookmarks(uid, setBookmarks),
    ];
    return () => unsubs.forEach((fn) => fn());
  }, [authReady, uid]);

  const profilesMap = useMemo(() => {
    const map: Record<string, PublicProfile> = {};
    profiles.forEach((p) => {
      map[p.uid] = p;
    });
    if (me && !map[me.uid]) map[me.uid] = me;
    return map;
  }, [profiles, me]);

  const savedPostIds = useMemo(
    () => new Set(bookmarks.filter((b) => b.kind === 'post').map((b) => b.targetId)),
    [bookmarks]
  );
  const savedReelIds = useMemo(
    () => new Set(bookmarks.filter((b) => b.kind === 'reel').map((b) => b.targetId)),
    [bookmarks]
  );
  const savedListingIds = useMemo(
    () => new Set(bookmarks.filter((b) => b.kind === 'listing').map((b) => b.targetId)),
    [bookmarks]
  );

  const incomingCall = useMemo(
    () =>
      uid
        ? calls.find((c) => c.calleeId === uid && c.status === 'ringing') || null
        : null,
    [calls, uid]
  );

  const activeCall = useMemo(() => {
    if (activeCallId) {
      return calls.find((c) => c.id === activeCallId) || null;
    }
    return incomingCall;
  }, [activeCallId, calls, incomingCall]);

  if (!authReady || (fbUser && !me)) {
    return (
      <div className="min-h-dvh bg-[#141516] text-[#e8e9eb] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-[#9fe08f] animate-spin" />
        <p className="text-sm text-[#9aa0a6]">Loading Conect...</p>
      </div>
    );
  }

  if (!fbUser || !me) {
    return (
      <>
        <AuthGate />
        <OfflineIndicator />
      </>
    );
  }

  const navigate = (tab: TabId) => {
    setViewUserUid(null);
    setComingSoon(null);
    if (tab !== 'chat') setOpenPeerUid('');
    setActiveTab(tab);
  };

  const handleOpenUser = (targetUid: string) => {
    setComingSoon(null);
    if (targetUid === me.uid) {
      setViewUserUid(null);
      setActiveTab('profile');
    } else {
      setViewUserUid(targetUid);
    }
  };

  const handleMessageUser = (peerUid: string) => {
    if (peerUid === me.uid) return;
    setViewUserUid(null);
    setComingSoon(null);
    setChatViewMode('Messages');
    setOpenPeerUid(peerUid);
    setActiveTab('chat');
  };

  const handleMessageSeller = async (sellerUid: string, productTitle: string) => {
    if (sellerUid === me.uid) return;
    const convId = makePairId(me.uid, sellerUid).id;
    const exists = conversations.some((c) => c.id === convId);
    try {
      await sendChatMessage(me.uid, sellerUid, `Hi, is "${productTitle}" still available?`, exists);
    } catch {
      // Open chat thread even if initial message fails
    }
    handleMessageUser(sellerUid);
  };

  const handleStartCall = async (peer: PublicProfile, video: boolean) => {
    if (peer.uid === me.uid) return;
    try {
      const id = await createCallSession({
        caller: me,
        callee: peer,
        video,
      });
      setActiveCallId(id);
    } catch (err) {
      console.error('Could not start call:', err);
    }
  };

  const pendingReqCount = friendships.filter(
    (f) => f.status === 'pending' && f.recipientId === me.uid
  ).length;

  const viewProfile = viewUserUid ? profilesMap[viewUserUid] : null;

  const currentTitle = comingSoon
    ? comingSoon.name
    : viewProfile
      ? viewProfile.displayName
      : activeTab === 'edit'
        ? 'Edit profile'
        : NAV_TABS.find((t) => t.id === activeTab)?.title || 'Conect';

  const isHomeHeader = activeTab === 'home' && !comingSoon && !viewProfile;
  const isNavActive = (id: TabId) =>
    activeTab === id || (id === 'profile' && activeTab === 'edit');
  const isEdgeToEdge =
    (activeTab === 'home' || activeTab === 'profile' || Boolean(viewProfile)) && !comingSoon;
  const isInChatThread = activeTab === 'chat' && Boolean(openPeerUid) && !comingSoon && !viewProfile;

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
                {id === 'chat' && pendingReqCount > 0 && (
                  <span className="ml-auto text-xs font-bold tabular-nums">{pendingReqCount}</span>
                )}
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
          <Avatar name={me.displayName} src={me.avatarUrl} size="sm" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{me.displayName}</p>
            <p className="text-xs text-[#9aa0a6]">View profile</p>
          </div>
        </button>
      </aside>

      {/* Main content shell */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        <header
          className={`shrink-0 h-14 items-center border-b border-[#2b2e33] bg-[#202124] px-4 ${
            isInChatThread ? 'hidden lg:flex justify-center' : isHomeHeader ? 'flex justify-between gap-2' : 'flex justify-center'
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
            activeTab === 'explore' && !comingSoon && !viewProfile
              ? 'overflow-hidden p-0 bg-black'
              : isInChatThread
                ? 'overflow-hidden p-0 flex flex-col'
                : isEdgeToEdge
                  ? 'overflow-y-auto px-0 py-0 sm:px-6 sm:py-4'
                  : 'overflow-y-auto px-3 py-4 sm:px-6'
          }`}
        >
          {activeTab === 'explore' && !comingSoon && !viewProfile ? (
            <div className="h-full w-full">
              <ReelsView
                me={me}
                profilesMap={profilesMap}
                posts={posts}
                savedReelIds={savedReelIds}
                onOpenUser={handleOpenUser}
              />
            </div>
          ) : isInChatThread ? (
            <div className="h-full w-full flex flex-col min-h-0">
              <ChatView
                me={me}
                cview={chatViewMode}
                onChangeView={setChatViewMode}
                openPeerUid={openPeerUid}
                onOpenPeer={setOpenPeerUid}
                onOpenUser={handleOpenUser}
                profiles={profiles}
                profilesMap={profilesMap}
                friendships={friendships}
                conversations={conversations}
                calls={calls}
                onStartCall={(peer, video) => void handleStartCall(peer, video)}
              />
            </div>
          ) : (
            <div className={`w-full mx-auto pb-4 ${isEdgeToEdge ? 'sm:max-w-2xl' : 'max-w-2xl'}`}>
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
              ) : viewProfile ? (
                <ProfileView
                  mode="profile"
                  me={me}
                  targetProfile={viewProfile}
                  profilesMap={profilesMap}
                  posts={posts}
                  friendships={friendships}
                  savedPostIds={savedPostIds}
                  onSwitchMode={(m) => setActiveTab(m)}
                  onBack={() => setViewUserUid(null)}
                  onOpenUser={handleOpenUser}
                  onMessageUser={handleMessageUser}
                  onStartCall={(peer, video) => void handleStartCall(peer, video)}
                  onFindFriends={() => {
                    setViewUserUid(null);
                    setChatViewMode('Friends');
                    setOpenPeerUid('');
                    setActiveTab('chat');
                  }}
                  onViewStories={(items, index) => setStoryViewer({ items, index })}
                />
              ) : activeTab === 'home' ? (
                <HomeView
                  me={me}
                  profilesMap={profilesMap}
                  posts={posts}
                  savedPostIds={savedPostIds}
                  onOpenUser={handleOpenUser}
                  onViewStories={(items, index) => setStoryViewer({ items, index })}
                />
              ) : activeTab === 'chat' ? (
                <ChatView
                  me={me}
                  cview={chatViewMode}
                  onChangeView={setChatViewMode}
                  openPeerUid={openPeerUid}
                  onOpenPeer={setOpenPeerUid}
                  onOpenUser={handleOpenUser}
                  profiles={profiles}
                  profilesMap={profilesMap}
                  friendships={friendships}
                  conversations={conversations}
                  calls={calls}
                  onStartCall={(peer, video) => void handleStartCall(peer, video)}
                />
              ) : activeTab === 'pay' ? (
                <MarketView
                  me={me}
                  profilesMap={profilesMap}
                  listings={listings}
                  savedListingIds={savedListingIds}
                  onMessageSeller={(sellerUid, title) =>
                    void handleMessageSeller(sellerUid, title)
                  }
                  onOpenUser={handleOpenUser}
                  onComingSoon={(name) => setComingSoon({ name, backTab: 'pay' })}
                />
              ) : (
                <ProfileView
                  mode={activeTab === 'edit' ? 'edit' : 'profile'}
                  me={me}
                  targetProfile={me}
                  profilesMap={profilesMap}
                  posts={posts}
                  friendships={friendships}
                  savedPostIds={savedPostIds}
                  onSwitchMode={(m) => setActiveTab(m)}
                  onOpenUser={handleOpenUser}
                  onMessageUser={handleMessageUser}
                  onStartCall={(peer, video) => void handleStartCall(peer, video)}
                  onFindFriends={() => {
                    setChatViewMode('Friends');
                    setOpenPeerUid('');
                    setActiveTab('chat');
                  }}
                  onViewStories={(items, index) => setStoryViewer({ items, index })}
                />
              )}
            </div>
          )}
        </main>

        {/* Mobile bottom nav (hidden inside an active chat thread so the typing bar sits at the bottom) */}
        {!isInChatThread && (
          <nav className="lg:hidden shrink-0 flex bg-[#202124] border-t border-[#2b2e33] px-1.5 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
            {NAV_TABS.map(({ id, label, icon: Icon }) => {
              const on = isNavActive(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigate(id)}
                  className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] transition-colors cursor-pointer ${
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
        )}
      </div>

      {/* Story / Highlight Viewer */}
      {storyViewer && (
        <StoryViewer
          items={storyViewer.items}
          initialIndex={storyViewer.index}
          meUid={me.uid}
          profilesMap={profilesMap}
          onClose={() => setStoryViewer(null)}
          onOpenUser={handleOpenUser}
        />
      )}

      {/* Live WebRTC Audio / Video Call Overlay */}
      {activeCall && (
        <CallOverlay
          call={activeCall}
          myUid={me.uid}
          onClose={() => setActiveCallId(null)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
