import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  MessageCircle,
  Phone,
  Search,
  UserCheck,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import type {
  ChatViewMode,
  CloudCall,
  CloudMessage,
  Conversation,
  Friendship,
  PublicProfile,
} from '../types';
import {
  acceptFriendRequest,
  removeFriendship,
  sendChatMessage,
  sendFriendRequest,
  subscribeMessages,
} from '../services/firestore';
import { getFriendlyError } from '../lib/firebase';
import { makePairId } from '../services/validation';
import { formatShortDate } from '../utils/storage';
import { Avatar } from './Avatar';

interface ChatViewProps {
  me: PublicProfile;
  cview: ChatViewMode;
  onChangeView: (view: ChatViewMode) => void;
  openPeerUid: string;
  onOpenPeer: (uid: string) => void;
  onOpenUser: (uid: string) => void;
  profiles: PublicProfile[];
  profilesMap: Record<string, PublicProfile>;
  friendships: Friendship[];
  conversations: Conversation[];
  calls: CloudCall[];
  onStartCall: (peer: PublicProfile, video: boolean) => void;
}

export function ChatView({
  me,
  cview,
  onChangeView,
  openPeerUid,
  onOpenPeer,
  onOpenUser,
  profiles,
  profilesMap,
  friendships,
  conversations,
  calls,
  onStartCall,
}: ChatViewProps) {
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<CloudMessage[]>([]);
  const [callFilter, setCallFilter] = useState<'audio' | 'video'>('audio');
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const activeConvId = openPeerUid ? makePairId(me.uid, openPeerUid).id : '';
  const activeConv = activeConvId
    ? conversations.find((c) => c.id === activeConvId)
    : undefined;
  const hasExistingConv = Boolean(activeConv && activeConv.createdAtMs > 0);

  useEffect(() => {
    setNotice('');
  }, [activeConvId]);

  useEffect(() => {
    if (!activeConvId || !hasExistingConv) {
      setMessages([]);
      return;
    }
    return subscribeMessages(activeConvId, setMessages);
  }, [activeConvId, hasExistingConv]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConvId, messages.length]);

  if (openPeerUid) {
    const peer = profilesMap[openPeerUid];
    const peerName = peer?.displayName || 'Conect User';
    const peerAvatar = peer?.avatarUrl;

    const handleSend = async () => {
      const t = draft.trim();
      if (!t) return;
      setDraft('');
      setNotice('');
      try {
        await sendChatMessage(me.uid, openPeerUid, t, hasExistingConv);
      } catch (err) {
        setDraft(t);
        setNotice(getFriendlyError(err, 'Could not send message.'));
      }
    };

    return (
      <div className="flex flex-col h-full min-h-0 w-full max-w-2xl mx-auto">
        <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2.5 border-b border-[var(--c-line-subtle)] bg-[var(--c-surface)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onOpenPeer('')}
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-sm font-medium text-[var(--c-text)] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>

            <button
              type="button"
              onClick={() => onOpenUser(openPeerUid)}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
            >
              <Avatar name={peerName} src={peerAvatar} size="sm" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--c-text)] truncate">{peerName}</p>
                <p className="text-xs text-[var(--c-text-dim)]">View profile</p>
              </div>
            </button>
          </div>

          {peer && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onStartCall(peer, false)}
                aria-label={`Audio call ${peerName}`}
                className="w-10 h-10 rounded-full bg-[var(--c-raised)] hover:bg-[#1c7c0f] text-[var(--c-text)] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <Phone className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onStartCall(peer, true)}
                aria-label={`Video call ${peerName}`}
                className="w-10 h-10 rounded-full bg-[var(--c-raised)] hover:bg-[#1c7c0f] text-[var(--c-text)] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <Video className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-2">
          {messages.length === 0 ? (
            <p className="text-sm text-[var(--c-text-dim)] text-center py-8">
              Say hello to start chatting live with {peerName}.
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[80%] w-fit px-3.5 py-2.5 rounded-2xl text-sm whitespace-pre-wrap break-words ${
                  m.senderId === me.uid
                    ? 'ml-auto bg-[var(--c-accent-soft2)] text-[var(--c-accent-bubble-text)]'
                    : 'bg-[var(--c-raised)] text-[var(--c-text)]'
                }`}
              >
                {m.text}
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        <div className="shrink-0 bg-[var(--c-surface)] border-t border-[var(--c-line-subtle)] px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          {notice && <p className="text-xs text-[var(--c-warn-text)] pb-2">{notice}</p>}
          <div className="flex gap-2">
            <input
              type="text"
              enterKeyHint="send"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSend();
              }}
              placeholder="Type a message"
              aria-label="Type a message"
              className="flex-1 min-w-0 h-11 px-4 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />
            <button
              type="button"
              onClick={() => void handleSend()}
              className="h-11 px-5 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold transition-colors cursor-pointer shrink-0"
            >
              Send
            </button>
          </div>
        </div>
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const matchName = (name: string) => !q || name.toLowerCase().includes(q);

  const otherPeer = (parts: [string, string]) => (parts[0] === me.uid ? parts[1] : parts[0]);

  const acceptedFriendships = friendships.filter((f) => f.status === 'accepted');
  const incomingRequests = friendships.filter(
    (f) => f.status === 'pending' && f.recipientId === me.uid
  );
  const outgoingRequests = friendships.filter(
    (f) => f.status === 'pending' && f.requesterId === me.uid
  );

  const connectedUids = new Set<string>([me.uid]);
  friendships.forEach((f) => connectedUids.add(otherPeer(f.participants)));

  const friendProfiles = acceptedFriendships
    .map((f) => ({ friendship: f, profile: profilesMap[otherPeer(f.participants)] }))
    .filter((x): x is { friendship: Friendship; profile: PublicProfile } =>
      Boolean(x.profile && matchName(x.profile.displayName))
    );

  const discoverProfiles = profiles.filter(
    (p) => !connectedUids.has(p.uid) && matchName(p.displayName)
  );

  const messagePeers = new Map<string, { peerUid: string; subtitle: string; lastAt: number }>();
  conversations.forEach((c) => {
    const pid = otherPeer(c.participants);
    const name = profilesMap[pid]?.displayName || 'Conect User';
    if (!matchName(name)) return;
    messagePeers.set(pid, {
      peerUid: pid,
      subtitle: `${c.lastSenderId === me.uid ? 'You: ' : ''}${c.lastMessage}`,
      lastAt: c.lastMessageAtMs,
    });
  });
  friendProfiles.forEach(({ profile }) => {
    if (!messagePeers.has(profile.uid)) {
      messagePeers.set(profile.uid, {
        peerUid: profile.uid,
        subtitle: 'Tap to start chatting',
        lastAt: 0,
      });
    }
  });
  const sortedMessageList = Array.from(messagePeers.values()).sort((a, b) => b.lastAt - a.lastAt);

  const handleAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    setNotice('');
    try {
      await fn();
    } catch {
      setNotice('Could not update connection right now.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {([
          { id: 'Messages', icon: MessageCircle },
          { id: 'Calls', icon: Phone },
          { id: 'Friends', icon: Users },
        ] as const).map(({ id, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onChangeView(id)}
            className={`inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              cview === id
                ? 'bg-[var(--c-accent-soft2)] text-[var(--c-accent-text)]'
                : 'text-[var(--c-text-muted)] hover:bg-[var(--c-raised)]'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{id}</span>
            {id === 'Friends' && incomingRequests.length > 0 && (
              <span className="ml-0.5 text-xs font-bold text-[var(--c-accent-text)] tabular-nums">
                ({incomingRequests.length})
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-[var(--c-text-dim)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search people or chats"
          aria-label="Search people or chats"
          className="w-full h-11 pl-10 pr-4 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
        />
      </div>

      {notice && (
        <p className="text-xs text-[var(--c-warn-text)] bg-[var(--c-warn-bg)] rounded-lg px-3 py-2">{notice}</p>
      )}

      {cview === 'Messages' && (
        <div className="space-y-1">
          {sortedMessageList.length === 0 ? (
            <div className="bg-[var(--c-surface)] rounded-2xl p-6 text-center space-y-3 border border-[var(--c-line)]/80">
              <p className="text-sm text-[var(--c-text-muted)]">No conversations yet.</p>
              <button
                type="button"
                onClick={() => onChangeView('Friends')}
                className="h-10 px-4 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
              >
                Find friends
              </button>
            </div>
          ) : (
            sortedMessageList.map(({ peerUid, subtitle }) => {
              const peer = profilesMap[peerUid];
              const name = peer?.displayName || 'Conect User';
              return (
                <div
                  key={peerUid}
                  className="flex items-center gap-3 p-2.5 rounded-2xl hover:bg-[var(--c-surface)] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onOpenUser(peerUid)}
                    aria-label={`View ${name}'s profile`}
                    className="shrink-0 cursor-pointer rounded-full"
                  >
                    <Avatar name={name} src={peer?.avatarUrl} size="md" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPeer(peerUid)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="text-sm font-semibold text-[var(--c-text)] truncate">{name}</p>
                    <p className="text-xs text-[var(--c-text-dim)] truncate">{subtitle}</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPeer(peerUid)}
                    aria-label={`Message ${name}`}
                    className="w-10 h-10 shrink-0 rounded-full bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] flex items-center justify-center cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {cview === 'Calls' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setCallFilter('audio')}
              className={`h-11 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                callFilter === 'audio'
                  ? 'bg-[#1c7c0f] text-white'
                  : 'bg-[var(--c-raised)] text-[var(--c-text)] hover:bg-[var(--c-line)]'
              }`}
            >
              <Phone className="w-4 h-4" />
              Audio call
            </button>
            <button
              type="button"
              onClick={() => setCallFilter('video')}
              className={`h-11 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                callFilter === 'video'
                  ? 'bg-[#1c7c0f] text-white'
                  : 'bg-[var(--c-raised)] text-[var(--c-text)] hover:bg-[var(--c-line)]'
              }`}
            >
              <Video className="w-4 h-4" />
              Video call
            </button>
          </div>

          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[var(--c-text)]">
              {callFilter === 'video' ? 'Start a video call' : 'Start an audio call'}
            </h3>
            {friendProfiles.length === 0 ? (
              <p className="text-sm text-[var(--c-text-dim)] py-2">Add friends to start live calls.</p>
            ) : (
              friendProfiles.map(({ profile }) => {
                const isVideo = callFilter === 'video';
                return (
                  <div
                    key={profile.uid}
                    className="flex items-center gap-3 p-2.5 rounded-2xl hover:bg-[var(--c-surface)]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenUser(profile.uid)}
                      className="shrink-0 cursor-pointer rounded-full"
                    >
                      <Avatar name={profile.displayName} src={profile.avatarUrl} size="md" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenUser(profile.uid)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <p className="text-sm font-semibold text-[var(--c-text)] truncate">
                        {profile.displayName}
                      </p>
                      <p className="text-xs text-[var(--c-text-dim)]">Friend</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(profile, isVideo)}
                      aria-label={
                        isVideo
                          ? `Video call ${profile.displayName}`
                          : `Audio call ${profile.displayName}`
                      }
                      className="w-10 h-10 rounded-full bg-[var(--c-raised)] hover:bg-[#1c7c0f] text-[var(--c-text)] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                    >
                      {isVideo ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[var(--c-text)]">Recent</h3>
            {calls.length === 0 ? (
              <p className="text-sm text-[var(--c-text-dim)] py-2">No calls yet.</p>
            ) : (
              calls.map((c) => {
                const isOut = c.callerId === me.uid;
                const peerUid = isOut ? c.calleeId : c.callerId;
                const peer = profilesMap[peerUid];
                const peerName = peer?.displayName || (isOut ? c.calleeName : c.callerName);
                const peerAvatar = peer?.avatarUrl || (isOut ? c.calleeAvatar : c.callerAvatar);
                return (
                  <div
                    key={c.id}
                    className="flex items-center gap-3 p-2.5 rounded-2xl hover:bg-[var(--c-surface)]"
                  >
                    <Avatar name={peerName} src={peerAvatar} size="md" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[var(--c-text)] truncate">{peerName}</p>
                      <p className="text-xs text-[var(--c-text-dim)] flex items-center gap-1">
                        {isOut ? (
                          <ArrowUpRight className="w-3.5 h-3.5 text-[var(--c-accent-bright)]" />
                        ) : (
                          <ArrowDownLeft className="w-3.5 h-3.5 text-[var(--c-accent-bright)]" />
                        )}
                        {isOut ? 'Outgoing' : 'Incoming'} · {c.status} · {formatShortDate(c.createdAtMs)}
                      </p>
                    </div>
                    {peer && (
                      <button
                        type="button"
                        onClick={() => onStartCall(peer, c.video)}
                        aria-label={c.video ? 'Call again with video' : 'Call again'}
                        className="w-10 h-10 rounded-full bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] flex items-center justify-center cursor-pointer"
                      >
                        {c.video ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {cview === 'Friends' && (
        <div className="space-y-5">
          {incomingRequests.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-[var(--c-text)]">Friend requests</h3>
              {incomingRequests.map((f) => {
                const peer = profilesMap[f.requesterId];
                if (!peer || !matchName(peer.displayName)) return null;
                return (
                  <div
                    key={f.id}
                    className="bg-[var(--c-surface)] rounded-2xl p-3.5 border border-[var(--c-line)]/80 space-y-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenUser(peer.uid)}
                      className="flex items-center gap-3 w-full text-left cursor-pointer"
                    >
                      <Avatar name={peer.displayName} src={peer.avatarUrl} size="md" />
                      <div>
                        <p className="text-sm font-semibold text-[var(--c-text)]">{peer.displayName}</p>
                        <p className="text-xs text-[var(--c-text-dim)]">
                          {peer.city || 'Sent you a friend request'}
                        </p>
                      </div>
                    </button>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={busyId === f.id}
                        onClick={() =>
                          void handleAction(f.id, () => acceptFriendRequest(f.id))
                        }
                        className="h-10 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busyId === f.id}
                        onClick={() =>
                          void handleAction(f.id, () => removeFriendship(f.id))
                        }
                        className="h-10 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] text-sm font-semibold cursor-pointer disabled:opacity-60"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-[var(--c-text)]">
              Your friends ({friendProfiles.length})
            </h3>
            {friendProfiles.length === 0 ? (
              <p className="text-sm text-[var(--c-text-dim)]">
                No friends yet. Send a request to someone on Conect below.
              </p>
            ) : (
              friendProfiles.map(({ friendship, profile }) => (
                <div
                  key={friendship.id}
                  className="bg-[var(--c-surface)] rounded-2xl p-3.5 border border-[var(--c-line)]/80 space-y-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenUser(profile.uid)}
                    className="flex items-center gap-3 w-full text-left cursor-pointer"
                  >
                    <Avatar name={profile.displayName} src={profile.avatarUrl} size="md" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--c-text)] truncate">
                        {profile.displayName}
                      </p>
                      <p className="text-xs text-[var(--c-text-dim)] truncate">
                        {profile.city || profile.bio || 'Connected on Conect'}
                      </p>
                    </div>
                  </button>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenPeer(profile.uid)}
                      className="h-10 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
                    >
                      Message
                    </button>
                    <button
                      type="button"
                      disabled={busyId === friendship.id}
                      onClick={() =>
                        void handleAction(friendship.id, () => removeFriendship(friendship.id))
                      }
                      className="h-10 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] text-sm font-semibold cursor-pointer disabled:opacity-60"
                    >
                      Unfriend
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {outgoingRequests.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-[var(--c-text)]">Sent requests</h3>
              {outgoingRequests.map((f) => {
                const peer = profilesMap[f.recipientId];
                if (!peer || !matchName(peer.displayName)) return null;
                return (
                  <div
                    key={f.id}
                    className="bg-[var(--c-surface)] rounded-2xl p-3.5 border border-[var(--c-line)]/80 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenUser(peer.uid)}
                      className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                    >
                      <Avatar name={peer.displayName} src={peer.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--c-text)] truncate">
                          {peer.displayName}
                        </p>
                        <p className="text-xs text-[var(--c-text-dim)]">Pending</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === f.id}
                      onClick={() =>
                        void handleAction(f.id, () => removeFriendship(f.id))
                      }
                      className="h-9 px-3.5 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-xs font-semibold text-[var(--c-text)] cursor-pointer shrink-0"
                    >
                      Cancel
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-[var(--c-text)]">People on Conect</h3>
            {discoverProfiles.length === 0 ? (
              <p className="text-sm text-[var(--c-text-dim)]">
                No new people found yet. Invite friends to sign in on Conect!
              </p>
            ) : (
              discoverProfiles.map((p) => (
                <div
                  key={p.uid}
                  className="bg-[var(--c-surface)] rounded-2xl p-3.5 border border-[var(--c-line)]/80 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenUser(p.uid)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                  >
                    <Avatar name={p.displayName} src={p.avatarUrl} size="md" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--c-text)] truncate">
                        {p.displayName}
                      </p>
                      <p className="text-xs text-[var(--c-text-dim)] truncate">
                        {p.city || p.category || 'Conect member'}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.uid}
                    onClick={() =>
                      void handleAction(p.uid, () => sendFriendRequest(me.uid, p.uid))
                    }
                    className="h-10 px-3.5 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    {busyId === p.uid ? (
                      <UserCheck className="w-4 h-4" />
                    ) : (
                      <UserPlus className="w-4 h-4" />
                    )}
                    Add friend
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
