import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  MessageCircle,
  Phone,
  Search,
  Star,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import type { CallLog, ChatMessage, ChatViewMode, SocialState } from '../types';
import { PEOPLE } from '../data/constants';
import { formatShortDate } from '../utils/storage';
import { Avatar } from './Avatar';

interface ChatViewProps {
  cview: ChatViewMode;
  onChangeView: (view: ChatViewMode) => void;
  openThreadId: string;
  onOpenThread: (id: string) => void;
  onOpenSampleProfile: (id: string) => void;
  chatMessages: ChatMessage[];
  threads: Record<string, ChatMessage[]>;
  social: SocialState;
  calls: CallLog[];
  onSendMessage: (threadId: string, text: string) => void;
  onUpdateSocial: (next: SocialState) => void;
  onStartCall: (id: string, video: boolean) => void;
}

export function ChatView({
  cview,
  onChangeView,
  openThreadId,
  onOpenThread,
  onOpenSampleProfile,
  chatMessages,
  threads,
  social,
  calls,
  onSendMessage,
  onUpdateSocial,
  onStartCall,
}: ChatViewProps) {
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [callFilter, setCallFilter] = useState<'audio' | 'video' | 'fav'>('audio');
  const bottomRef = useRef<HTMLDivElement>(null);

  const getThread = (id: string): ChatMessage[] => {
    if (id === 'team') return chatMessages;
    return threads[id] || [];
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [openThreadId, chatMessages.length, threads]);

  if (openThreadId) {
    const msgs = getThread(openThreadId);
    const name = PEOPLE[openThreadId] || 'User';

    const handleSend = () => {
      const t = draft.trim();
      if (!t) return;
      onSendMessage(openThreadId, t);
      setDraft('');
    };

    return (
      <div className="flex flex-col h-full min-h-[70vh]">
        <div className="flex items-center gap-3 pb-3 border-b border-[#34373c]">
          <button
            type="button"
            onClick={() => onOpenThread('')}
            className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl bg-[#2a2c30] hover:bg-[#34373c] text-sm font-medium text-[#e8e9eb] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>

          <button
            type="button"
            onClick={() => onOpenSampleProfile(openThreadId)}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <Avatar name={name} size="sm" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#e8e9eb] truncate">{name}</p>
              <p className="text-xs text-[#9aa0a6]">View profile</p>
            </div>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-2">
          {msgs.length === 0 ? (
            <p className="text-sm text-[#9aa0a6] text-center py-8">
              Say hello to start chatting with {name}.
            </p>
          ) : (
            msgs.map((m, idx) => (
              <div
                key={idx}
                className={`max-w-[80%] w-fit px-3.5 py-2.5 rounded-2xl text-sm whitespace-pre-wrap break-words ${
                  m.me
                    ? 'ml-auto bg-[#1f4a1a] text-[#e8f6e4]'
                    : 'bg-[#2a2c30] text-[#e8e9eb]'
                }`}
              >
                {m.t}
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        <div className="pt-2 flex gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSend();
            }}
            placeholder="Type a message"
            aria-label="Type a message"
            className="flex-1 min-w-0 h-11 px-4 rounded-xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
          />
          <button
            type="button"
            onClick={handleSend}
            className="h-11 px-5 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold transition-colors cursor-pointer shrink-0"
          >
            Send
          </button>
        </div>
      </div>
    );
  }

  const query = search.toLowerCase();
  const matches = (id: string) => (PEOPLE[id] || '').toLowerCase().includes(query);

  const acceptRequest = (id: string) => {
    onUpdateSocial({
      ...social,
      requests: social.requests.filter((r) => r !== id),
      friends: social.friends.includes(id) ? social.friends : [...social.friends, id],
    });
  };

  const dropPerson = (key: 'requests' | 'friends', id: string) => {
    onUpdateSocial({
      ...social,
      [key]: social[key].filter((r) => r !== id),
      fav: social.fav.filter((f) => f !== id),
      hidden: social.hidden.includes(id) ? social.hidden : [...social.hidden, id],
    });
  };

  const addFriend = (id: string) => {
    onUpdateSocial({
      ...social,
      friends: social.friends.includes(id) ? social.friends : [...social.friends, id],
    });
  };

  const hideSuggestion = (id: string) => {
    onUpdateSocial({
      ...social,
      hidden: social.hidden.includes(id) ? social.hidden : [...social.hidden, id],
    });
  };

  const toggleFavCall = (id: string) => {
    const nextFav = social.fav.includes(id)
      ? social.fav.filter((f) => f !== id)
      : [...social.fav, id];
    onUpdateSocial({ ...social, fav: nextFav });
  };

  const messageIds = ['team', ...social.friends, ...(getThread('seller').length ? ['seller'] : [])].filter(
    matches
  );

  const callFriends = social.friends
    .filter(matches)
    .filter((id) => callFilter !== 'fav' || social.fav.includes(id));

  const recentCalls = calls.filter((c) => matches(c.id));

  const requestIds = social.requests.filter(matches);
  const friendIds = social.friends.filter(matches);
  const suggestionIds = Object.keys(PEOPLE).filter(
    (id) =>
      id.startsWith('s') &&
      id !== 'seller' &&
      !social.friends.includes(id) &&
      !social.requests.includes(id) &&
      !social.hidden.includes(id) &&
      matches(id)
  );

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
                ? 'bg-[#1f4a1a] text-[#9fe08f]'
                : 'text-[#b0b3b8] hover:bg-[#2a2c30]'
            }`}
          >
            <Icon className="w-4 h-4" />
            {id}
          </button>
        ))}
      </div>

      <div className="text-xs text-[#ffe9a0] bg-[#4a3f10] rounded-xl px-3.5 py-2">
        Demo: people marked Sample are not real.
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-[#9aa0a6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search"
          aria-label="Search"
          className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
        />
      </div>

      {cview === 'Messages' && (
        <div className="space-y-1">
          {messageIds.map((id) => {
            const last = getThread(id).slice(-1)[0];
            const subtitle = last ? `${last.me ? 'You: ' : ''}${last.t}` : 'Tap to chat';
            return (
              <div
                key={id}
                className="flex items-center gap-3 p-2.5 rounded-2xl hover:bg-[#202124] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenSampleProfile(id)}
                  aria-label={`Picture of ${PEOPLE[id]}`}
                  className="shrink-0 cursor-pointer rounded-full"
                >
                  <Avatar name={PEOPLE[id]} size="md" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenThread(id)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <p className="text-sm font-semibold text-[#e8e9eb] truncate">{PEOPLE[id]}</p>
                  <p className="text-xs text-[#9aa0a6] truncate">{subtitle}</p>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenThread(id)}
                  aria-label={`Message ${PEOPLE[id]}`}
                  className="w-10 h-10 shrink-0 rounded-full bg-[#2a2c30] hover:bg-[#34373c] text-[#e8e9eb] flex items-center justify-center cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                </button>
              </div>
            );
          })}
          {!social.friends.length && (
            <p className="text-sm text-[#9aa0a6] py-3">Add friends to start more chats.</p>
          )}
        </div>
      )}

      {cview === 'Calls' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setCallFilter('audio')}
              className={`h-11 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                callFilter === 'audio'
                  ? 'bg-[#1c7c0f] text-white'
                  : 'bg-[#2a2c30] text-[#e8e9eb] hover:bg-[#34373c]'
              }`}
            >
              <Phone className="w-4 h-4" />
              Audio call
            </button>
            <button
              type="button"
              onClick={() => setCallFilter('video')}
              className={`h-11 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                callFilter === 'video'
                  ? 'bg-[#1c7c0f] text-white'
                  : 'bg-[#2a2c30] text-[#e8e9eb] hover:bg-[#34373c]'
              }`}
            >
              <Video className="w-4 h-4" />
              Video call
            </button>
            <button
              type="button"
              onClick={() => setCallFilter('fav')}
              className={`h-11 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                callFilter === 'fav'
                  ? 'bg-[#1c7c0f] text-white'
                  : 'bg-[#2a2c30] text-[#e8e9eb] hover:bg-[#34373c]'
              }`}
            >
              <Star className="w-4 h-4" />
              Favourites
            </button>
          </div>

          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#e8e9eb]">
              {callFilter === 'fav'
                ? 'Favourites'
                : callFilter === 'video'
                  ? 'Start a video call'
                  : 'Start an audio call'}
            </h3>
            {callFriends.length === 0 ? (
              <p className="text-sm text-[#9aa0a6] py-2">
                {callFilter === 'fav' ? 'No favourites yet.' : 'Add friends to call them.'}
              </p>
            ) : (
              callFriends.map((id) => {
                const isFav = social.fav.includes(id);
                const isVideo = callFilter === 'video';
                return (
                  <div
                    key={id}
                    className="flex items-center gap-3 p-2.5 rounded-2xl hover:bg-[#202124]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenSampleProfile(id)}
                      className="shrink-0 cursor-pointer rounded-full"
                    >
                      <Avatar name={PEOPLE[id]} size="md" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenSampleProfile(id)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <p className="text-sm font-semibold text-[#e8e9eb] truncate">{PEOPLE[id]}</p>
                      <p className="text-xs text-[#9aa0a6]">Friend</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(id, isVideo)}
                      aria-label={isVideo ? `Video call ${PEOPLE[id]}` : `Audio call ${PEOPLE[id]}`}
                      className="w-10 h-10 rounded-full bg-[#2a2c30] hover:bg-[#1c7c0f] text-white flex items-center justify-center cursor-pointer transition-colors"
                    >
                      {isVideo ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFavCall(id)}
                      aria-label={isFav ? 'Remove from favourites' : 'Add to favourites'}
                      className={`w-10 h-10 rounded-full bg-[#2a2c30] hover:bg-[#34373c] flex items-center justify-center cursor-pointer ${
                        isFav ? 'text-[#f5c542]' : 'text-[#b0b3b8]'
                      }`}
                    >
                      <Star className={`w-4 h-4 ${isFav ? 'fill-[#f5c542]' : ''}`} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#e8e9eb]">Recent</h3>
            {recentCalls.length === 0 ? (
              <p className="text-sm text-[#9aa0a6] py-2">No calls yet.</p>
            ) : (
              recentCalls.map((c, idx) => (
                <div
                  key={`${c.id}-${c.at}-${idx}`}
                  className="flex items-center gap-3 p-2.5 rounded-2xl hover:bg-[#202124]"
                >
                  <Avatar name={PEOPLE[c.id]} size="md" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-[#e8e9eb] truncate">{PEOPLE[c.id]}</p>
                    <p className="text-xs text-[#9aa0a6] flex items-center gap-1">
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#6cc85a]" />
                      Outgoing · {formatShortDate(c.at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartCall(c.id, c.video)}
                    aria-label={c.video ? 'Call again with video' : 'Call again'}
                    className="w-10 h-10 rounded-full bg-[#2a2c30] hover:bg-[#34373c] text-white flex items-center justify-center cursor-pointer"
                  >
                    {c.video ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {cview === 'Friends' && (
        <div className="space-y-5">
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-[#e8e9eb]">Friend requests</h3>
            {requestIds.length === 0 ? (
              <p className="text-sm text-[#9aa0a6]">No requests.</p>
            ) : (
              requestIds.map((id) => (
                <div
                  key={id}
                  className="bg-[#202124] rounded-2xl p-3.5 border border-[#34373c]/80 space-y-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenSampleProfile(id)}
                    className="flex items-center gap-3 w-full text-left cursor-pointer"
                  >
                    <Avatar name={PEOPLE[id]} size="md" />
                    <div>
                      <p className="text-sm font-semibold text-[#e8e9eb]">{PEOPLE[id]}</p>
                      <p className="text-xs text-[#9aa0a6]">Sample profile</p>
                    </div>
                  </button>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => acceptRequest(id)}
                      className="h-10 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => dropPerson('requests', id)}
                      className="h-10 rounded-xl bg-[#2a2c30] hover:bg-[#34373c] text-[#e8e9eb] text-sm font-semibold cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-[#e8e9eb]">Your friends</h3>
            {friendIds.length === 0 ? (
              <p className="text-sm text-[#9aa0a6]">No friends yet.</p>
            ) : (
              friendIds.map((id) => (
                <div
                  key={id}
                  className="bg-[#202124] rounded-2xl p-3.5 border border-[#34373c]/80 space-y-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenSampleProfile(id)}
                    className="flex items-center gap-3 w-full text-left cursor-pointer"
                  >
                    <Avatar name={PEOPLE[id]} size="md" />
                    <div>
                      <p className="text-sm font-semibold text-[#e8e9eb]">{PEOPLE[id]}</p>
                      <p className="text-xs text-[#9aa0a6]">Sample profile</p>
                    </div>
                  </button>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenThread(id)}
                      className="h-10 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
                    >
                      Message
                    </button>
                    <button
                      type="button"
                      onClick={() => dropPerson('friends', id)}
                      className="h-10 rounded-xl bg-[#2a2c30] hover:bg-[#34373c] text-[#e8e9eb] text-sm font-semibold cursor-pointer"
                    >
                      Unfriend
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-[#e8e9eb]">People you may know</h3>
            {suggestionIds.length === 0 ? (
              <p className="text-sm text-[#9aa0a6]">No suggestions right now.</p>
            ) : (
              suggestionIds.map((id) => (
                <div
                  key={id}
                  className="bg-[#202124] rounded-2xl p-3.5 border border-[#34373c]/80 space-y-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenSampleProfile(id)}
                    className="flex items-center gap-3 w-full text-left cursor-pointer"
                  >
                    <Avatar name={PEOPLE[id]} size="md" />
                    <div>
                      <p className="text-sm font-semibold text-[#e8e9eb]">{PEOPLE[id]}</p>
                      <p className="text-xs text-[#9aa0a6]">Sample profile</p>
                    </div>
                  </button>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => addFriend(id)}
                      className="h-10 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      Add friend
                    </button>
                    <button
                      type="button"
                      onClick={() => hideSuggestion(id)}
                      className="h-10 rounded-xl bg-[#2a2c30] hover:bg-[#34373c] text-[#e8e9eb] text-sm font-semibold cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
