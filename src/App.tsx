import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bell,
  BellOff,
  Film,
  Home,
  Loader2,
  MessageCircle,
  RefreshCw,
  ShoppingBag,
  User as UserIcon,
  UsersRound,
  X,
} from 'lucide-react';
import type {
  Bookmark,
  ChatViewMode,
  CloudCall,
  CloudListing,
  CloudPost,
  Conversation,
  Friendship,
  GroupChat,
  MediaRect,
  PublicProfile,
  TabId,
} from './types';
import { auth } from './lib/firebase';
import {
  createCallSession,
  ensureUserProfile,
  fetchCallsOnce,
  fetchConversationsOnce,
  fetchFriendshipsOnce,
  fetchGroupById,
  fetchGroupsOnce,
  fetchListingsOnce,
  fetchPostsOnce,
  fetchProfilesOnce,
  joinGroupByInvite,
  markConversationReceipt,
  sendChatMessage,
  subscribeBookmarks,
  subscribeCalls,
  subscribeConversations,
  subscribeFriendships,
  subscribeGroups,
  subscribeListings,
  subscribePosts,
  subscribeProfiles,
  updateUserPresence,
} from './services/firestore';
import { makePairId } from './services/validation';
import { Avatar } from './components/Avatar';
import { AuthGate } from './components/AuthGate';
import { CallOverlay } from './components/CallOverlay';
import { HomeView } from './components/HomeView';
import { ChatView } from './components/ChatView';
import { ReelsView } from './components/ReelsView';
import { MarketView } from './components/MarketView';
import { MediaViewer } from './components/MediaViewer';
import { ProfileView } from './components/ProfileView';
import { StoryViewer } from './components/StoryViewer';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useNotifications } from './hooks/useNotifications';
import { usePullToRefresh } from './hooks/usePullToRefresh';
import { consumeTopOverlayBack } from './utils/overlayBack';

const LAST_SEEN_KEY = 'conect_last_seen_conv';
const NAV_STATE_KEY = 'conect_nav_v1';

interface ToastAlert {
  id: string;
  title: string;
  body: string;
  onTap: () => void;
}

function loadLastSeenMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(LAST_SEEN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function loadSavedNavState(): {
  activeTab: TabId;
  chatViewMode: ChatViewMode;
  openPeerUid: string;
  openGroupId: string;
  viewUserUid: string | null;
} {
  try {
    const raw = sessionStorage.getItem(NAV_STATE_KEY);
    if (!raw) {
      return {
        activeTab: 'home',
        chatViewMode: 'Messages',
        openPeerUid: '',
        openGroupId: '',
        viewUserUid: null,
      };
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const tab = parsed.activeTab;
    const validTab: TabId =
      tab === 'home' ||
      tab === 'chat' ||
      tab === 'explore' ||
      tab === 'pay' ||
      tab === 'profile' ||
      tab === 'edit'
        ? tab
        : 'home';
    const cvm = parsed.chatViewMode;
    const validCvm: ChatViewMode =
      cvm === 'Messages' || cvm === 'Friends' || cvm === 'Calls' || cvm === 'Group'
        ? cvm
        : 'Messages';
    return {
      activeTab: validTab,
      chatViewMode: validCvm,
      openPeerUid: typeof parsed.openPeerUid === 'string' ? parsed.openPeerUid : '',
      openGroupId: typeof parsed.openGroupId === 'string' ? parsed.openGroupId : '',
      viewUserUid: typeof parsed.viewUserUid === 'string' ? parsed.viewUserUid : null,
    };
  } catch {
    return {
      activeTab: 'home',
      chatViewMode: 'Messages',
      openPeerUid: '',
      openGroupId: '',
      viewUserUid: null,
    };
  }
}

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
  const [groups, setGroups] = useState<GroupChat[]>([]);
  const [calls, setCalls] = useState<CloudCall[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);

  const [initialNav] = useState(loadSavedNavState);
  const [activeTab, setActiveTab] = useState<TabId>(initialNav.activeTab);
  const [chatViewMode, setChatViewMode] = useState<ChatViewMode>(initialNav.chatViewMode);
  const [openPeerUid, setOpenPeerUid] = useState(initialNav.openPeerUid);
  const [openGroupId, setOpenGroupId] = useState(initialNav.openGroupId);
  const [viewUserUid, setViewUserUid] = useState<string | null>(initialNav.viewUserUid);
  const [comingSoon, setComingSoon] = useState<{ name: string; backTab: TabId } | null>(null);
  const [storyViewer, setStoryViewer] = useState<{ items: CloudPost[]; index: number } | null>(
    null
  );
  const [mediaViewer, setMediaViewer] = useState<{
    posts: CloudPost[];
    postIndex: number;
    mediaIndex: number;
    originRect?: MediaRect;
  } | null>(null);
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [lastSeenConv, setLastSeenConv] = useState<Record<string, number>>(loadLastSeenMap);
  const [toast, setToast] = useState<ToastAlert | null>(null);
  const [refreshingSection, setRefreshingSection] = useState(false);
  const [chatRefreshTick, setChatRefreshTick] = useState(0);
  const [reelsScrollTopTick, setReelsScrollTopTick] = useState(0);
  const [pendingGroupInviteId, setPendingGroupInviteId] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('joinGroup')?.trim() || '';
    } catch {
      return '';
    }
  });
  const [pendingGroupInvite, setPendingGroupInvite] = useState<GroupChat | null>(null);
  const [loadingGroupInvite, setLoadingGroupInvite] = useState(false);
  const [joiningGroupInvite, setJoiningGroupInvite] = useState(false);
  const [groupInviteError, setGroupInviteError] = useState('');

  const {
    enabled: notificationsEnabled,
    supported: notificationsSupported,
    toggleNotifications,
    showSystemNotification,
  } = useNotifications(fbUser?.uid);

  const seenConvMsRef = useRef<Map<string, number>>(new Map());
  const seenGroupMsRef = useRef<Map<string, number>>(new Map());
  const seenReqIdsRef = useRef<Set<string>>(new Set());
  const seenCallIdsRef = useRef<Set<string>>(new Set());
  const deliveredReceiptRef = useRef<Map<string, number>>(new Map());
  const readReceiptRef = useRef<Map<string, number>>(new Map());
  const convInitRef = useRef(false);
  const groupInitRef = useRef(false);
  const reqInitRef = useRef(false);
  const callInitRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const mainScrollRef = useRef<HTMLElement>(null);
  const navStateRef = useRef({
    activeTab: initialNav.activeTab,
    openPeerUid: initialNav.openPeerUid,
    openGroupId: initialNav.openGroupId,
    viewUserUid: initialNav.viewUserUid,
    comingSoon: null as { name: string; backTab: TabId } | null,
    storyViewer: null as { items: CloudPost[]; index: number } | null,
    mediaViewer: null as {
      posts: CloudPost[];
      postIndex: number;
      mediaIndex: number;
      originRect?: MediaRect;
    } | null,
  });
  const fromPopStateRef = useRef(false);
  const lastTabBackRef = useRef<{ tab: TabId; at: number }>({ tab: 'home', at: 0 });
  const homeGuardDisarmedRef = useRef(false);
  const pendingHomeRefreshRef = useRef(false);
  const reelsScrollTopRef = useRef(0);
  const refreshSectionRef = useRef<() => void>(() => {});

  const pushToast = (alert: ToastAlert) => {
    setToast(alert);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5000);
  };
  const pushToastRef = useRef(pushToast);
  useEffect(() => {
    pushToastRef.current = pushToast;
  });

  const applyNotificationUrl = useCallback((rawUrl: string) => {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      const params = parsed.searchParams;
      const tab = params.get('tab');
      const peer = params.get('peer');
      const group = params.get('group');
      const mode = params.get('mode');
      const callId = params.get('call');
      if (!tab && !peer && !group && !mode && !callId) return false;

      setToast(null);
      setViewUserUid(null);
      setComingSoon(null);

      if (callId) {
        setActiveTab('chat');
        setChatViewMode('Calls');
        setActiveCallId(callId);
      } else if (group) {
        setOpenPeerUid('');
        setChatViewMode('Group');
        setOpenGroupId(group);
        setActiveTab('chat');
      } else if (peer) {
        setOpenGroupId('');
        setChatViewMode('Messages');
        setOpenPeerUid(peer);
        setActiveTab('chat');
      } else if (mode === 'Friends' || mode === 'Messages' || mode === 'Calls' || mode === 'Group') {
        setOpenPeerUid('');
        setOpenGroupId('');
        setChatViewMode(mode);
        setActiveTab('chat');
      } else if (tab === 'home' || tab === 'chat' || tab === 'explore' || tab === 'pay' || tab === 'profile') {
        setActiveTab(tab);
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  // Consume notification deep-link query params on cold launch
  const currentUid = fbUser?.uid;
  useEffect(() => {
    if (!currentUid) return;
    try {
      const search = window.location.search;
      if (!search) return;
      const params = new URLSearchParams(search);
      const hasNotifParam =
        params.has('peer') || params.has('group') || params.has('mode') || params.has('call');
      if (!hasNotifParam) return;
      applyNotificationUrl(window.location.href);
      ['tab', 'peer', 'group', 'mode', 'call'].forEach((k) => params.delete(k));
      const nextQuery = params.toString();
      const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
      window.history.replaceState(window.history.state, '', nextUrl);
    } catch {
      // Ignore malformed URLs
    }
  }, [currentUid, applyNotificationUrl]);

  // Route warm taps on system notifications delivered by push-sw.js
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type === 'conect-notification-click' && typeof data.url === 'string') {
        applyNotificationUrl(data.url);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [applyNotificationUrl]);

  useEffect(() => {
    navStateRef.current = {
      activeTab,
      openPeerUid,
      openGroupId,
      viewUserUid,
      comingSoon,
      storyViewer,
      mediaViewer,
    };
  }, [activeTab, openPeerUid, openGroupId, viewUserUid, comingSoon, storyViewer, mediaViewer]);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        NAV_STATE_KEY,
        JSON.stringify({ activeTab, chatViewMode, openPeerUid, openGroupId, viewUserUid })
      );
    } catch {
      // Ignore storage write errors
    }
  }, [activeTab, chatViewMode, openPeerUid, openGroupId, viewUserUid]);

  // Keep Android/browser Back button navigating cleanly back instead of closing the app
  useEffect(() => {
    const handlePopState = () => {
      if (consumeTopOverlayBack()) return;
      const s = navStateRef.current;
      if (s.mediaViewer) {
        fromPopStateRef.current = true;
        setMediaViewer(null);
      } else if (s.storyViewer) {
        fromPopStateRef.current = true;
        setStoryViewer(null);
      } else if (s.comingSoon) {
        fromPopStateRef.current = true;
        setActiveTab(s.comingSoon.backTab);
        setComingSoon(null);
      } else if (s.viewUserUid) {
        fromPopStateRef.current = true;
        setViewUserUid(null);
      } else if (s.activeTab === 'chat' && s.openGroupId) {
        fromPopStateRef.current = true;
        setOpenGroupId('');
      } else if (s.activeTab === 'chat' && s.openPeerUid) {
        fromPopStateRef.current = true;
        setOpenPeerUid('');
      } else if (s.activeTab === 'edit') {
        fromPopStateRef.current = true;
        setActiveTab('profile');
      } else if (s.activeTab !== 'home' && auth.currentUser) {
        const isReelsTab = s.activeTab === 'explore';
        const scrollTop = isReelsTab
          ? reelsScrollTopRef.current
          : (mainScrollRef.current?.scrollTop ?? 0);
        const now = Date.now();
        const sectionToastMeta: Record<string, { title: string; body: string }> = {
          chat: {
            title: 'Chat refreshed',
            body: 'Showing latest messages. Press back again for Home.',
          },
          explore: {
            title: 'Latest reels loaded',
            body: 'Showing newest reels. Press back again for Home.',
          },
          pay: {
            title: 'Market refreshed',
            body: 'Showing latest listings. Press back again for Home.',
          },
          profile: {
            title: 'Profile refreshed',
            body: 'Showing latest posts. Press back again for Home.',
          },
        };
        const meta = sectionToastMeta[s.activeTab];

        if (scrollTop > 40) {
          lastTabBackRef.current = { tab: s.activeTab, at: 0 };
          refreshSectionRef.current();
          if (isReelsTab) {
            reelsScrollTopRef.current = 0;
            setReelsScrollTopTick((n) => n + 1);
          } else {
            mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          }
          try {
            window.history.pushState({ conectNavKey: s.activeTab }, '');
          } catch {
            // Ignore history restrictions
          }
        } else if (
          meta &&
          (now - lastTabBackRef.current.at > 2500 || lastTabBackRef.current.tab !== s.activeTab)
        ) {
          lastTabBackRef.current = { tab: s.activeTab, at: now };
          refreshSectionRef.current();
          if (isReelsTab) {
            reelsScrollTopRef.current = 0;
            setReelsScrollTopTick((n) => n + 1);
          } else {
            mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          }
          pushToastRef.current({
            id: `tab-back-${s.activeTab}-${now}`,
            title: meta.title,
            body: meta.body,
            onTap: () => setToast(null),
          });
          try {
            window.history.pushState({ conectNavKey: s.activeTab }, '');
          } catch {
            // Ignore history restrictions
          }
        } else {
          lastTabBackRef.current = { tab: 'home', at: 0 };
          fromPopStateRef.current = true;
          pendingHomeRefreshRef.current = true;
          setActiveTab('home');
        }
      } else if (auth.currentUser) {
        const scrollTop = mainScrollRef.current?.scrollTop ?? 0;
        const now = Date.now();
        if (scrollTop > 40) {
          lastTabBackRef.current = { tab: 'home', at: 0 };
          homeGuardDisarmedRef.current = false;
          mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          refreshSectionRef.current();
          try {
            window.history.pushState({ conectNavKey: 'home-guard' }, '');
          } catch {
            // Ignore history restrictions
          }
        } else if (
          now - lastTabBackRef.current.at > 2500 ||
          lastTabBackRef.current.tab !== 'home'
        ) {
          lastTabBackRef.current = { tab: 'home', at: now };
          homeGuardDisarmedRef.current = false;
          mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          refreshSectionRef.current();
          pushToastRef.current({
            id: `home-back-${now}`,
            title: 'Latest feed loaded',
            body: 'Showing newest posts. Press back again to exit.',
            onTap: () => setToast(null),
          });
          try {
            window.history.pushState({ conectNavKey: 'home-guard' }, '');
          } catch {
            // Ignore history restrictions
          }
        } else {
          homeGuardDisarmedRef.current = true;
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navKey = mediaViewer
    ? 'media'
    : storyViewer
      ? 'story'
      : comingSoon
        ? `soon:${comingSoon.name}`
        : viewUserUid
          ? `user:${viewUserUid}`
          : activeTab === 'chat' && openGroupId
            ? `group:${openGroupId}`
            : activeTab === 'chat' && openPeerUid
              ? `chat:${openPeerUid}`
              : activeTab;

  useEffect(() => {
    if (fromPopStateRef.current) {
      fromPopStateRef.current = false;
      return;
    }
    if (navKey === 'home') return;
    homeGuardDisarmedRef.current = false;
    lastTabBackRef.current = { tab: activeTab, at: 0 };
    if (navKey !== 'explore') reelsScrollTopRef.current = 0;
    if (window.history.state?.conectNavKey !== navKey) {
      window.history.pushState({ conectNavKey: navKey }, '');
    }
  }, [navKey]);

  // Keep a single guard entry on Home so the first Back press refreshes & jumps to newest posts
  useEffect(() => {
    if (navKey !== 'home' || !fbUser || homeGuardDisarmedRef.current) return;
    const state = window.history.state;
    if (!state?.conectOverlayId && state?.conectNavKey !== 'home-guard') {
      try {
        window.history.pushState({ conectNavKey: 'home-guard' }, '');
      } catch {
        // Ignore history restrictions
      }
    }
  }, [navKey, fbUser]);

  // Auth readiness gate (render immediately from Auth cache; sync Firestore profile in parallel)
  useEffect(() => {
    let retryTimer: number | null = null;
    const clearRetry = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const unsub = onAuthStateChanged(auth, (user) => {
      clearRetry();
      setFbUser(user);
      if (!user) {
        try {
          sessionStorage.removeItem(NAV_STATE_KEY);
        } catch {
          // Ignore storage errors
        }
        setActiveTab('home');
        setChatViewMode('Messages');
        setOpenPeerUid('');
        setOpenGroupId('');
        setViewUserUid(null);
        setMe(null);
        setProfiles([]);
        setPosts([]);
        setListings([]);
        setFriendships([]);
        setConversations([]);
        setGroups([]);
        setCalls([]);
        setBookmarks([]);
        setActiveCallId(null);
        setAuthReady(true);
        return;
      }

      const displayName = (
        user.displayName ||
        user.email?.split('@')[0] ||
        'Conect User'
      ).trim().slice(0, 80);

      setMe((prev) =>
        prev && prev.uid === user.uid
          ? prev
          : {
              uid: user.uid,
              displayName,
              displayNameLower: displayName.toLowerCase(),
              avatarUrl: user.photoURL || '',
              coverUrl: '',
              bio: '',
              pinned: '',
              category: '',
              pageType: '',
              city: '',
              hometown: '',
              work: '',
              school: '',
              university: '',
              hobbies: '',
              music: '',
              tv: '',
              films: '',
              games: '',
              sports: '',
              places: '',
              links: '',
              groups: '',
              offers: '',
              socialLinks: '',
              discoverable: true,
              createdAtMs: 0,
              updatedAtMs: 0,
            }
      );
      setAuthReady(true);

      const bootstrap = (attempt: number) => {
        void ensureUserProfile(user)
          .then((profile) => {
            setMe((prev) => (prev && prev.uid === user.uid ? profile : prev));
          })
          .catch((err) => {
            console.error('Failed to bootstrap profile:', err);
            if (attempt === 0 && auth.currentUser?.uid === user.uid) {
              retryTimer = window.setTimeout(() => bootstrap(1), 3000);
            }
          });
      };
      bootstrap(0);
    });
    return () => {
      clearRetry();
      unsub();
    };
  }, []);

  // Real-time cloud subscriptions once authenticated
  const uid = fbUser?.uid;

  useEffect(() => {
    if (!authReady || !uid || !pendingGroupInviteId) return;
    let active = true;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('joinGroup')) {
        url.searchParams.delete('joinGroup');
        const nextUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState(window.history.state, '', nextUrl);
      }
    } catch {
      // Ignore history URL cleanup errors
    }

    setLoadingGroupInvite(true);
    setGroupInviteError('');
    void fetchGroupById(pendingGroupInviteId)
      .then((group) => {
        if (!active) return;
        if (!group) {
          setGroupInviteError('This group invite link is invalid or the group no longer exists.');
          setPendingGroupInviteId('');
          return;
        }
        if (group.memberIds.includes(uid)) {
          setPendingGroupInviteId('');
          setPendingGroupInvite(null);
          setViewUserUid(null);
          setComingSoon(null);
          setOpenPeerUid('');
          setChatViewMode('Group');
          setOpenGroupId(group.id);
          setActiveTab('chat');
          return;
        }
        if (group.inviteOpen === false) {
          setGroupInviteError('Invite links are currently paused for this group.');
          setPendingGroupInviteId('');
          return;
        }
        setPendingGroupInvite(group);
        setPendingGroupInviteId('');
      })
      .catch(() => {
        if (!active) return;
        setGroupInviteError('Could not open this group invite link. It may be paused or removed.');
        setPendingGroupInviteId('');
      })
      .finally(() => {
        if (active) setLoadingGroupInvite(false);
      });

    return () => {
      active = false;
    };
  }, [authReady, uid, pendingGroupInviteId]);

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
      subscribeGroups(uid, setGroups),
      subscribeCalls(uid, setCalls),
      subscribeBookmarks(uid, setBookmarks),
    ];
    return () => unsubs.forEach((fn) => fn());
  }, [authReady, uid]);

  // Live online / last-seen presence heartbeat (lightweight 60s tick only while visible)
  const [isPageVisible, setIsPageVisible] = useState(
    () => (typeof document === 'undefined' ? true : document.visibilityState === 'visible')
  );
  useEffect(() => {
    if (!authReady || !uid) return;
    let disposed = false;
    const isActiveNow = () =>
      document.visibilityState === 'visible' &&
      (typeof navigator === 'undefined' || navigator.onLine);

    const setPresence = (online: boolean) => {
      if (disposed) return;
      void updateUserPresence(uid, online);
    };

    setIsPageVisible(document.visibilityState === 'visible');
    if (isActiveNow()) setPresence(true);

    const heartbeat = window.setInterval(() => {
      if (isActiveNow()) setPresence(true);
    }, 60_000);

    const handleVisibility = () => {
      const visible = document.visibilityState === 'visible';
      setIsPageVisible(visible);
      setPresence(visible && (typeof navigator === 'undefined' || navigator.onLine));
    };
    const handleOnline = () => {
      if (document.visibilityState === 'visible') setPresence(true);
    };
    const handleOffline = () => {
      setPresence(false);
    };
    const handlePageHide = () => {
      setPresence(false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      disposed = true;
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  }, [authReady, uid]);

  // Clear per-user receipt dedup caches when switching accounts
  useEffect(() => {
    deliveredReceiptRef.current.clear();
    readReceiptRef.current.clear();
  }, [uid]);

  // Mark incoming conversations as delivered while the user is online
  useEffect(() => {
    if (!authReady || !uid || !isPageVisible) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    conversations.forEach((c) => {
      if (c.lastSenderId === uid || !c.lastMessageAtMs) return;
      const myDelivered =
        c.participants[0] === uid ? c.deliveredAt0Ms || 0 : c.deliveredAt1Ms || 0;
      const lastMarked = deliveredReceiptRef.current.get(c.id) || 0;
      if (myDelivered < c.lastMessageAtMs && lastMarked < c.lastMessageAtMs) {
        deliveredReceiptRef.current.set(c.id, c.lastMessageAtMs);
        void markConversationReceipt(c.id, c.participants, uid, { delivered: true });
      }
    });
  }, [authReady, uid, isPageVisible, conversations]);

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
  const unfollowedUids = useMemo(
    () => new Set(bookmarks.filter((b) => b.kind === 'unfollow').map((b) => b.targetId)),
    [bookmarks]
  );
  const blockedUids = useMemo(
    () => new Set(bookmarks.filter((b) => b.kind === 'block').map((b) => b.targetId)),
    [bookmarks]
  );

  const visibleProfiles = useMemo(
    () => profiles.filter((p) => !blockedUids.has(p.uid)),
    [profiles, blockedUids]
  );
  const visibleFeedPosts = useMemo(
    () =>
      posts.filter(
        (p) => !blockedUids.has(p.authorId) && !unfollowedUids.has(p.authorId)
      ),
    [posts, blockedUids, unfollowedUids]
  );
  const visibleListings = useMemo(
    () => listings.filter((l) => !blockedUids.has(l.sellerId)),
    [listings, blockedUids]
  );
  const visibleConversations = useMemo(
    () =>
      conversations.filter((c) => {
        const peerUid = c.participants[0] === uid ? c.participants[1] : c.participants[0];
        return !blockedUids.has(peerUid);
      }),
    [conversations, blockedUids, uid]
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

  // Mark active chat conversation as read (locally + cloud read receipt for blue ticks)
  useEffect(() => {
    if (!uid || activeTab !== 'chat' || !openPeerUid) return;
    const convId = makePairId(uid, openPeerUid).id;
    const conv = conversations.find((c) => c.id === convId);
    const stamp = Math.max(Date.now(), conv?.lastMessageAtMs || 0);
    setLastSeenConv((prev) => {
      if ((prev[convId] || 0) >= stamp) return prev;
      const next = { ...prev, [convId]: stamp };
      try {
        localStorage.setItem(LAST_SEEN_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });

    if (
      conv &&
      isPageVisible &&
      conv.lastMessageAtMs > 0 &&
      (typeof navigator === 'undefined' || navigator.onLine)
    ) {
      const myRead =
        conv.participants[0] === uid ? conv.readAt0Ms || 0 : conv.readAt1Ms || 0;
      const myDelivered =
        conv.participants[0] === uid ? conv.deliveredAt0Ms || 0 : conv.deliveredAt1Ms || 0;
      const lastReadMarked = readReceiptRef.current.get(conv.id) || 0;
      if (
        (myRead < conv.lastMessageAtMs || myDelivered < conv.lastMessageAtMs) &&
        lastReadMarked < conv.lastMessageAtMs
      ) {
        readReceiptRef.current.set(conv.id, conv.lastMessageAtMs);
        deliveredReceiptRef.current.set(conv.id, conv.lastMessageAtMs);
        void markConversationReceipt(conv.id, conv.participants, uid, {
          delivered: true,
          read: true,
        });
      }
    }
  }, [uid, activeTab, openPeerUid, conversations, isPageVisible]);

  // Notify on new incoming messages (skip initial snapshot)
  useEffect(() => {
    if (!uid) return;
    if (!convInitRef.current) {
      conversations.forEach((c) => seenConvMsRef.current.set(c.id, c.lastMessageAtMs));
      convInitRef.current = true;
      return;
    }
    conversations.forEach((c) => {
      const prevMs = seenConvMsRef.current.get(c.id) || 0;
      if (c.lastMessageAtMs > prevMs) {
        seenConvMsRef.current.set(c.id, c.lastMessageAtMs);
        const peerUid = c.participants[0] === uid ? c.participants[1] : c.participants[0];
        const viewingThisChat = activeTab === 'chat' && openPeerUid === peerUid;
        if (c.lastSenderId && c.lastSenderId !== uid && !viewingThisChat) {
          const senderName = profilesMap[c.lastSenderId]?.displayName || 'New message';
          const preview = c.lastMessage || 'Sent you a message';
          pushToast({
            id: `msg_${c.id}_${c.lastMessageAtMs}`,
            title: senderName,
            body: preview,
            onTap: () => {
              setToast(null);
              setViewUserUid(null);
              setComingSoon(null);
              setChatViewMode('Messages');
              setOpenPeerUid(peerUid);
              setActiveTab('chat');
            },
          });
          void showSystemNotification(senderName, preview, `msg-${c.id}`, {
            url: `/?tab=chat&peer=${encodeURIComponent(peerUid)}`,
          });
        }
      }
    });
  }, [conversations, uid, activeTab, openPeerUid, profilesMap, showSystemNotification]);

  // Notify on new incoming group messages (skip initial snapshot)
  useEffect(() => {
    if (!uid) return;
    if (!groupInitRef.current) {
      groups.forEach((g) => seenGroupMsRef.current.set(g.id, g.lastMessageAtMs));
      groupInitRef.current = true;
      return;
    }
    groups.forEach((g) => {
      const prevMs = seenGroupMsRef.current.get(g.id) || 0;
      if (g.lastMessageAtMs > prevMs) {
        seenGroupMsRef.current.set(g.id, g.lastMessageAtMs);
        const viewingThisGroup = activeTab === 'chat' && openGroupId === g.id;
        if (g.lastSenderId && g.lastSenderId !== uid && !viewingThisGroup) {
          const senderName = profilesMap[g.lastSenderId]?.displayName || g.lastSenderName;
          const preview = `${senderName}: ${g.lastMessage}`;
          pushToast({
            id: `grp_${g.id}_${g.lastMessageAtMs}`,
            title: g.name,
            body: preview,
            onTap: () => {
              setToast(null);
              setViewUserUid(null);
              setComingSoon(null);
              setOpenPeerUid('');
              setChatViewMode('Group');
              setOpenGroupId(g.id);
              setActiveTab('chat');
            },
          });
          void showSystemNotification(g.name, preview, `grp-${g.id}`, {
            url: `/?tab=chat&group=${encodeURIComponent(g.id)}`,
          });
        }
      }
    });
  }, [groups, uid, activeTab, openGroupId, profilesMap, showSystemNotification]);

  // Notify on new incoming friend requests (skip initial snapshot)
  useEffect(() => {
    if (!uid) return;
    const incoming = friendships.filter((f) => f.status === 'pending' && f.recipientId === uid);
    if (!reqInitRef.current) {
      incoming.forEach((f) => seenReqIdsRef.current.add(f.id));
      reqInitRef.current = true;
      return;
    }
    incoming.forEach((f) => {
      if (!seenReqIdsRef.current.has(f.id)) {
        seenReqIdsRef.current.add(f.id);
        const senderName = profilesMap[f.requesterId]?.displayName || 'Someone';
        pushToast({
          id: `req_${f.id}`,
          title: 'Friend request',
          body: `${senderName} sent you a friend request`,
          onTap: () => {
            setToast(null);
            setViewUserUid(null);
            setComingSoon(null);
            setOpenPeerUid('');
            setChatViewMode('Friends');
            setActiveTab('chat');
          },
        });
        void showSystemNotification(
          'Friend request',
          `${senderName} sent you a friend request`,
          `req-${f.id}`,
          { url: '/?tab=chat&mode=Friends' }
        );
      }
    });
  }, [friendships, uid, profilesMap, showSystemNotification]);

  // Notify on new incoming calls (also catch fresh calls created right as the app opens)
  useEffect(() => {
    if (!uid) return;
    const ringing = calls.filter((c) => c.calleeId === uid && c.status === 'ringing');
    if (!callInitRef.current) {
      callInitRef.current = true;
      const now = Date.now();
      ringing.forEach((c) => {
        seenCallIdsRef.current.add(c.id);
        if (now - c.createdAtMs < 90_000) {
          const callerName = profilesMap[c.callerId]?.displayName || c.callerName || 'Incoming call';
          void showSystemNotification(
            c.video ? 'Incoming video call' : 'Incoming audio call',
            `${callerName} is calling you on Conect`,
            `call-${c.id}`,
            {
              requireInteraction: true,
              vibrate: [400, 200, 400, 200, 400],
              url: `/?tab=chat&call=${encodeURIComponent(c.id)}`,
            }
          );
        }
      });
      return;
    }
    ringing.forEach((c) => {
      if (!seenCallIdsRef.current.has(c.id)) {
        seenCallIdsRef.current.add(c.id);
        const callerName = profilesMap[c.callerId]?.displayName || c.callerName || 'Incoming call';
        void showSystemNotification(
          c.video ? 'Incoming video call' : 'Incoming audio call',
          `${callerName} is calling you on Conect`,
          `call-${c.id}`,
          {
            requireInteraction: true,
            vibrate: [400, 200, 400, 200, 400],
            url: `/?tab=chat&call=${encodeURIComponent(c.id)}`,
          }
        );
      }
    });
  }, [calls, uid, profilesMap, showSystemNotification]);

  const handleCloseCall = useCallback(() => {
    setActiveCallId(null);
  }, []);

  const handleAnswerCall = useCallback((callId: string) => {
    setActiveCallId(callId);
  }, []);

  const handleCloseMediaViewer = useCallback(() => {
    if (window.history.state?.conectNavKey === 'media') {
      window.history.back();
    } else {
      setMediaViewer(null);
    }
  }, []);

  const handleOpenMediaViewer = useCallback(
    (mediaPosts: CloudPost[], postIndex: number, mediaIndex: number, originRect?: MediaRect) => {
      setMediaViewer({ posts: mediaPosts, postIndex, mediaIndex, originRect });
    },
    []
  );

  const handleRefreshCurrentSection = useCallback(async () => {
    if (!uid || refreshingSection) return;
    setRefreshingSection(true);
    if (activeTab === 'explore' && !comingSoon && !viewUserUid) {
      setReelsScrollTopTick((n) => n + 1);
    } else if (
      !(
        activeTab === 'chat' &&
        (Boolean(openPeerUid) || Boolean(openGroupId)) &&
        !comingSoon &&
        !viewUserUid
      )
    ) {
      mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
    try {
      if (viewUserUid) {
        const [nextPosts, nextProfiles, nextFriends] = await Promise.all([
          fetchPostsOnce(),
          fetchProfilesOnce(),
          fetchFriendshipsOnce(uid),
        ]);
        setPosts(nextPosts);
        setProfiles(nextProfiles);
        const mine = nextProfiles.find((p) => p.uid === uid);
        if (mine) setMe(mine);
        setFriendships(nextFriends);
      } else if (activeTab === 'chat') {
        const [nextConvs, nextGroups, nextFriends, nextCalls, nextProfiles] = await Promise.all([
          fetchConversationsOnce(uid),
          fetchGroupsOnce(uid),
          fetchFriendshipsOnce(uid),
          fetchCallsOnce(uid),
          fetchProfilesOnce(),
        ]);
        setConversations(nextConvs);
        setGroups(nextGroups);
        setFriendships(nextFriends);
        setCalls(nextCalls);
        setProfiles(nextProfiles);
        const mine = nextProfiles.find((p) => p.uid === uid);
        if (mine) setMe(mine);
        setChatRefreshTick((n) => n + 1);
      } else if (activeTab === 'pay') {
        const [nextListings, nextProfiles] = await Promise.all([
          fetchListingsOnce(),
          fetchProfilesOnce(),
        ]);
        setListings(nextListings);
        setProfiles(nextProfiles);
      } else if (activeTab === 'profile' || activeTab === 'edit') {
        const [nextPosts, nextProfiles, nextFriends] = await Promise.all([
          fetchPostsOnce(),
          fetchProfilesOnce(),
          fetchFriendshipsOnce(uid),
        ]);
        setPosts(nextPosts);
        setProfiles(nextProfiles);
        const mine = nextProfiles.find((p) => p.uid === uid);
        if (mine) setMe(mine);
        setFriendships(nextFriends);
      } else {
        const [nextPosts, nextProfiles] = await Promise.all([
          fetchPostsOnce(),
          fetchProfilesOnce(),
        ]);
        setPosts(nextPosts);
        setProfiles(nextProfiles);
        const mine = nextProfiles.find((p) => p.uid === uid);
        if (mine) setMe(mine);
      }
    } catch {
      // Live listeners remain active even if manual refresh encounters a transient error
    } finally {
      setRefreshingSection(false);
    }
  }, [uid, refreshingSection, activeTab, viewUserUid, openPeerUid, openGroupId, comingSoon]);

  useEffect(() => {
    refreshSectionRef.current = () => {
      void handleRefreshCurrentSection();
    };
  }, [handleRefreshCurrentSection]);

  useEffect(() => {
    if (!pendingHomeRefreshRef.current || navKey !== 'home' || !uid) return;
    pendingHomeRefreshRef.current = false;
    lastTabBackRef.current = { tab: 'home', at: 0 };
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    void handleRefreshCurrentSection();
  }, [navKey, uid, handleRefreshCurrentSection]);

  const {
    pullDistance: mainPullDistance,
    readyToRefresh: mainReadyToRefresh,
    handlers: mainPullHandlers,
  } = usePullToRefresh({
    scrollRef: mainScrollRef,
    enabled:
      Boolean(fbUser && me) &&
      !(activeTab === 'explore' && !comingSoon && !viewUserUid) &&
      !(
        activeTab === 'chat' &&
        (Boolean(openPeerUid) || Boolean(openGroupId)) &&
        !comingSoon &&
        !viewUserUid
      ) &&
      !comingSoon,
    refreshing: refreshingSection,
    onRefresh: handleRefreshCurrentSection,
  });

  if (!authReady || (fbUser && !me)) {
    return (
      <div className="min-h-dvh bg-[var(--c-canvas)] text-[var(--c-text)] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-[var(--c-accent-text)] animate-spin" />
        <p className="text-sm text-[var(--c-text-dim)]">Loading Conect...</p>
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
    if (tab !== 'chat') {
      setOpenPeerUid('');
      setOpenGroupId('');
    }
    setActiveTab(tab);
  };

  const handleOpenUser = (targetUid: string) => {
    setMediaViewer(null);
    setStoryViewer(null);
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
    setOpenGroupId('');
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
  const unreadChatCount = conversations.filter((c) => {
    const peerUid = c.participants[0] === me.uid ? c.participants[1] : c.participants[0];
    const viewingThis = activeTab === 'chat' && openPeerUid === peerUid;
    return (
      !viewingThis &&
      c.lastSenderId !== me.uid &&
      c.lastMessageAtMs > (lastSeenConv[c.id] || 0)
    );
  }).length;
  const chatBadgeCount = pendingReqCount + unreadChatCount;

  const handleToggleNotifications = async () => {
    const res = await toggleNotifications();
    if (res === 'enabled') {
      pushToast({
        id: 'notif_on',
        title: 'Background alerts enabled',
        body: 'You will receive alerts for messages, groups, requests, and calls even when the app is closed.',
        onTap: () => setToast(null),
      });
    } else if (res === 'enabled_foreground') {
      pushToast({
        id: 'notif_fg',
        title: 'Alerts enabled in-app',
        body: 'Push keys are not configured on the server yet, so alerts only appear while the app is open.',
        onTap: () => setToast(null),
      });
    } else if (res === 'enabled_retry') {
      pushToast({
        id: 'notif_retry',
        title: 'Alerts turned on (syncing)',
        body: 'Background push setup will retry automatically when your connection and app service are ready.',
        onTap: () => setToast(null),
      });
    } else if (res === 'disabled') {
      pushToast({
        id: 'notif_off',
        title: 'Notifications paused',
        body: 'Tap the bell anytime to turn alerts back on.',
        onTap: () => setToast(null),
      });
    } else if (res === 'denied') {
      pushToast({
        id: 'notif_denied',
        title: 'Notifications blocked',
        body: 'Allow notifications for Conect in your browser or phone settings.',
        onTap: () => setToast(null),
      });
    } else {
      pushToast({
        id: 'notif_unsupported',
        title: 'Alerts stay in-app',
        body: 'System notifications are not supported in this browser.',
        onTap: () => setToast(null),
      });
    }
  };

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
  const isInReels = activeTab === 'explore' && !comingSoon && !viewProfile;
  const isInChatThread =
    activeTab === 'chat' &&
    (Boolean(openPeerUid) || Boolean(openGroupId)) &&
    !comingSoon &&
    !viewProfile;

  return (
    <div className="min-h-dvh h-dvh flex bg-[var(--c-canvas)] text-[var(--c-text)]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-[var(--c-line-subtle)] bg-[var(--c-sidebar)] p-4">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="text-left px-3 py-2 mb-6 text-2xl font-extrabold tracking-tight text-[var(--c-text-strong)] cursor-pointer"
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
                    : 'text-[var(--c-text-muted)] hover:bg-[var(--c-raised)] hover:text-[var(--c-text-strong)]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
                {id === 'chat' && chatBadgeCount > 0 && (
                  <span className="ml-auto text-xs font-bold tabular-nums">{chatBadgeCount}</span>
                )}
              </button>
            );
          })}
        </nav>

        {notificationsSupported && (
          <button
            type="button"
            onClick={() => void handleToggleNotifications()}
            className={`mb-2 w-full h-11 px-3.5 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer ${
              notificationsEnabled
                ? 'bg-[var(--c-accent-soft2)] text-[var(--c-accent-text)]'
                : 'bg-[var(--c-raised)] text-[var(--c-text-muted)] hover:text-[var(--c-text-strong)]'
            }`}
          >
            {notificationsEnabled ? (
              <Bell className="w-4 h-4 shrink-0" />
            ) : (
              <BellOff className="w-4 h-4 shrink-0" />
            )}
            <span>{notificationsEnabled ? 'Alerts on' : 'Enable alerts'}</span>
          </button>
        )}

        <PWAInstallButton variant="sidebar" />

        <button
          type="button"
          onClick={() => navigate('profile')}
          className="mt-4 flex items-center gap-3 p-2.5 rounded-xl hover:bg-[var(--c-raised)] transition-colors text-left cursor-pointer"
        >
          <Avatar name={me.displayName} src={me.avatarUrl} size="sm" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--c-text-strong)] truncate">{me.displayName}</p>
            <p className="text-xs text-[var(--c-text-dim)]">View profile</p>
          </div>
        </button>
      </aside>

      {/* Main content shell */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        <header
          className={`shrink-0 h-14 items-center border-b border-[var(--c-line-subtle)] bg-[var(--c-surface)] px-4 ${
            isInReels
              ? 'hidden'
              : isInChatThread
                ? 'hidden lg:flex relative justify-center'
                : isHomeHeader
                  ? 'flex justify-between gap-2'
                  : 'flex relative justify-center'
          }`}
        >
          <h1
            className={`tracking-tight truncate ${
              isHomeHeader
                ? 'text-xl font-extrabold text-[var(--c-accent-text)]'
                : 'text-lg font-bold text-[var(--c-text-strong)]'
            }`}
          >
            {currentTitle}
          </h1>
          {isHomeHeader ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleRefreshCurrentSection()}
                disabled={refreshingSection}
                aria-label="Refresh feed"
                title="Refresh feed"
                className="w-9 h-9 rounded-xl bg-[var(--c-raised)] text-[var(--c-text-muted)] hover:text-[var(--c-text-strong)] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${refreshingSection ? 'animate-spin' : ''}`} />
              </button>
              {notificationsSupported && (
                <button
                  type="button"
                  onClick={() => void handleToggleNotifications()}
                  aria-label={notificationsEnabled ? 'Turn off notifications' : 'Enable notifications'}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                    notificationsEnabled
                      ? 'bg-[var(--c-accent-soft2)] text-[var(--c-accent-text)]'
                      : 'bg-[var(--c-raised)] text-[var(--c-text-muted)] hover:text-[var(--c-text-strong)]'
                  }`}
                >
                  {notificationsEnabled ? (
                    <Bell className="w-4 h-4" />
                  ) : (
                    <BellOff className="w-4 h-4" />
                  )}
                </button>
              )}
              <PWAInstallButton variant="header" />
            </div>
          ) : (
            !comingSoon && (
              <button
                type="button"
                onClick={() => void handleRefreshCurrentSection()}
                disabled={refreshingSection}
                aria-label={`Refresh ${currentTitle}`}
                title={`Refresh ${currentTitle}`}
                className="absolute right-3 w-9 h-9 rounded-xl bg-[var(--c-raised)] text-[var(--c-text-muted)] hover:text-[var(--c-text-strong)] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${refreshingSection ? 'animate-spin' : ''}`} />
              </button>
            )
          )}
        </header>

        <main
          ref={mainScrollRef}
          {...mainPullHandlers}
          className={`flex-1 min-h-0 overscroll-y-contain ${
            activeTab === 'explore' && !comingSoon && !viewProfile
              ? 'overflow-hidden p-0 bg-black'
              : isInChatThread
                ? 'overflow-hidden p-0 flex flex-col'
                : isEdgeToEdge
                  ? 'overflow-y-auto px-0 py-0 sm:px-6 sm:py-4'
                  : 'overflow-y-auto px-3 py-4 sm:px-6'
          }`}
        >
          {!isInReels && !isInChatThread && (mainPullDistance > 0 || refreshingSection) && (
            <div
              style={
                mainPullDistance > 0
                  ? { height: `${Math.max(36, Math.round(mainPullDistance * 0.7))}px` }
                  : undefined
              }
              className="flex items-center justify-center gap-2 py-2 text-xs font-medium text-[var(--c-text-muted)]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[var(--c-accent-text)] ${
                  refreshingSection || mainReadyToRefresh ? 'animate-spin' : ''
                }`}
              />
              <span>
                {refreshingSection
                  ? 'Refreshing...'
                  : mainReadyToRefresh
                    ? 'Release to refresh'
                    : 'Pull to refresh'}
              </span>
            </div>
          )}
          {activeTab === 'explore' && !comingSoon && !viewProfile ? (
            <div className="h-full w-full">
              <ReelsView
                me={me}
                profilesMap={profilesMap}
                posts={visibleFeedPosts}
                savedReelIds={savedReelIds}
                onOpenUser={handleOpenUser}
                onRefresh={handleRefreshCurrentSection}
                refreshing={refreshingSection}
                scrollTopTick={reelsScrollTopTick}
                onScrollTopChange={(y) => {
                  reelsScrollTopRef.current = y;
                }}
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
                openGroupId={openGroupId}
                onOpenGroup={setOpenGroupId}
                onOpenUser={handleOpenUser}
                profiles={visibleProfiles}
                profilesMap={profilesMap}
                friendships={friendships}
                conversations={visibleConversations}
                groups={groups}
                calls={calls}
                unfollowedUids={unfollowedUids}
                blockedUids={blockedUids}
                onStartCall={(peer, video) => void handleStartCall(peer, video)}
                refreshTick={chatRefreshTick}
                refreshing={refreshingSection}
                onRefresh={() => void handleRefreshCurrentSection()}
              />
            </div>
          ) : (
            <div className={`w-full mx-auto pb-4 ${isEdgeToEdge ? 'sm:max-w-2xl' : 'max-w-2xl'}`}>
              {comingSoon ? (
                <div className="space-y-4">
                  <div className="bg-[var(--c-surface)] rounded-2xl p-6 border border-[var(--c-line)]/80 text-sm text-[var(--c-text)]">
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
                  onOpenMedia={handleOpenMediaViewer}
                />
              ) : activeTab === 'home' ? (
                <HomeView
                  me={me}
                  profilesMap={profilesMap}
                  posts={visibleFeedPosts}
                  savedPostIds={savedPostIds}
                  onOpenUser={handleOpenUser}
                  onViewStories={(items, index) => setStoryViewer({ items, index })}
                  onOpenMedia={handleOpenMediaViewer}
                />
              ) : activeTab === 'chat' ? (
                <ChatView
                  me={me}
                  cview={chatViewMode}
                  onChangeView={setChatViewMode}
                  openPeerUid={openPeerUid}
                  onOpenPeer={setOpenPeerUid}
                  openGroupId={openGroupId}
                  onOpenGroup={setOpenGroupId}
                  onOpenUser={handleOpenUser}
                  profiles={visibleProfiles}
                  profilesMap={profilesMap}
                  friendships={friendships}
                  conversations={visibleConversations}
                  groups={groups}
                  calls={calls}
                  unfollowedUids={unfollowedUids}
                  blockedUids={blockedUids}
                  onStartCall={(peer, video) => void handleStartCall(peer, video)}
                  refreshTick={chatRefreshTick}
                  refreshing={refreshingSection}
                  onRefresh={() => void handleRefreshCurrentSection()}
                />
              ) : activeTab === 'pay' ? (
                <MarketView
                  me={me}
                  profilesMap={profilesMap}
                  listings={visibleListings}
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
                    setOpenGroupId('');
                    setActiveTab('chat');
                  }}
                  onViewStories={(items, index) => setStoryViewer({ items, index })}
                  onOpenMedia={handleOpenMediaViewer}
                />
              )}
            </div>
          )}
        </main>

        {/* Mobile bottom nav (hidden inside an active chat thread so the typing bar sits at the bottom) */}
        {!isInChatThread && (
          <nav className="lg:hidden shrink-0 flex bg-[var(--c-surface)] border-t border-[var(--c-line-subtle)] px-1.5 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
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
                      : 'text-[var(--c-text-muted)] hover:text-[var(--c-text-strong)]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{label}</span>
                  {id === 'chat' && chatBadgeCount > 0 && (
                    <span className="absolute top-1 right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#e53935] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {chatBadgeCount > 99 ? '99+' : chatBadgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Live in-app notification toast */}
      {toast && (
        <div className="fixed top-3 left-3 right-3 z-50 max-w-md mx-auto bg-[var(--c-surface)] border border-[var(--c-accent-bright)]/60 rounded-2xl shadow-xl p-3 flex items-center gap-3">
          <button
            type="button"
            onClick={toast.onTap}
            className="flex-1 min-w-0 text-left cursor-pointer"
          >
            <p className="text-sm font-semibold text-[var(--c-accent-text)] truncate">{toast.title}</p>
            <p className="text-xs text-[var(--c-text)] truncate">{toast.body}</p>
          </button>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="w-8 h-8 rounded-full bg-[var(--c-raised)] text-[var(--c-text-muted)] hover:text-[var(--c-text-strong)] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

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

      {/* Full-Screen Swipeable Feed Media Viewer */}
      {mediaViewer && (
        <MediaViewer
          posts={mediaViewer.posts}
          initialPostIndex={mediaViewer.postIndex}
          initialIndex={mediaViewer.mediaIndex}
          originRect={mediaViewer.originRect}
          me={me}
          profilesMap={profilesMap}
          savedPostIds={savedPostIds}
          onClose={handleCloseMediaViewer}
          onOpenUser={handleOpenUser}
        />
      )}

      {/* Live WebRTC Audio / Video Call Overlay */}
      {activeCall && (
        <CallOverlay
          call={activeCall}
          myUid={me.uid}
          onAnswer={() => handleAnswerCall(activeCall.id)}
          onClose={handleCloseCall}
        />
      )}

      {/* Group Invite Link Preview / Join Modal */}
      {(loadingGroupInvite || pendingGroupInvite || groupInviteError) && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[var(--c-surface)] border border-[var(--c-line)] rounded-3xl p-5 shadow-2xl space-y-4">
            {loadingGroupInvite ? (
              <div className="flex flex-col items-center justify-center py-6 gap-3">
                <Loader2 className="w-7 h-7 animate-spin text-[var(--c-accent-text)]" />
                <p className="text-sm text-[var(--c-text-muted)]">Loading group invite...</p>
              </div>
            ) : pendingGroupInvite ? (
              <>
                <div className="flex flex-col items-center text-center gap-2.5 pt-1">
                  {pendingGroupInvite.avatarUrl ? (
                    <img
                      src={pendingGroupInvite.avatarUrl}
                      alt={pendingGroupInvite.name}
                      className="w-20 h-20 rounded-full object-cover border-2 border-[var(--c-line)]"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-full bg-[var(--c-accent-soft)] text-[var(--c-accent-text)] flex items-center justify-center font-bold border-2 border-[var(--c-accent-bright)]/40">
                      <UsersRound className="w-9 h-9" />
                    </div>
                  )}
                  <div className="space-y-1">
                    <h3 className="text-lg font-bold text-[var(--c-text-strong)]">
                      {pendingGroupInvite.name}
                    </h3>
                    <p className="text-xs text-[var(--c-text-muted)]">
                      Group · {pendingGroupInvite.memberIds.length} member
                      {pendingGroupInvite.memberIds.length === 1 ? '' : 's'}
                    </p>
                    {pendingGroupInvite.statusText && (
                      <p className="text-xs text-[var(--c-accent-text)] font-medium">
                        {pendingGroupInvite.statusText}
                      </p>
                    )}
                    {pendingGroupInvite.description && (
                      <p className="text-xs text-[var(--c-text-muted)] leading-relaxed pt-1">
                        {pendingGroupInvite.description}
                      </p>
                    )}
                  </div>
                </div>
                {groupInviteError && (
                  <p className="text-xs text-red-500 text-center">{groupInviteError}</p>
                )}
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    disabled={joiningGroupInvite}
                    onClick={() => {
                      setPendingGroupInvite(null);
                      setGroupInviteError('');
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-[var(--c-raised)] text-[var(--c-text)] text-sm font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={joiningGroupInvite}
                    onClick={async () => {
                      if (!uid || !pendingGroupInvite) return;
                      setJoiningGroupInvite(true);
                      setGroupInviteError('');
                      try {
                        await joinGroupByInvite(
                          pendingGroupInvite.id,
                          pendingGroupInvite.memberIds,
                          uid
                        );
                        const fresh = await fetchGroupsOnce(uid);
                        setGroups(fresh);
                        const joinedId = pendingGroupInvite.id;
                        setPendingGroupInvite(null);
                        setViewUserUid(null);
                        setComingSoon(null);
                        setOpenPeerUid('');
                        setChatViewMode('Group');
                        setOpenGroupId(joinedId);
                        setActiveTab('chat');
                      } catch (err) {
                        setGroupInviteError(
                          err instanceof Error ? err.message : 'Failed to join group.'
                        );
                      } finally {
                        setJoiningGroupInvite(false);
                      }
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {joiningGroupInvite && <Loader2 className="w-4 h-4 animate-spin" />}
                    Join group
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-3 text-center py-2">
                <div className="w-12 h-12 rounded-full bg-[var(--c-raised)] text-[var(--c-text-muted)] flex items-center justify-center mx-auto">
                  <UsersRound className="w-6 h-6" />
                </div>
                <h3 className="text-base font-semibold text-[var(--c-text-strong)]">
                  Group invite unavailable
                </h3>
                <p className="text-xs text-[var(--c-text-muted)] leading-relaxed">
                  {groupInviteError}
                </p>
                <button
                  type="button"
                  onClick={() => setGroupInviteError('')}
                  className="w-full py-2.5 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
