import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Ban,
  Check,
  CheckCheck,
  CornerUpLeft,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Phone,
  RefreshCw,
  Search,
  ShieldBan,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UsersRound,
  Video,
  X,
} from 'lucide-react';
import type {
  ChatViewMode,
  CloudCall,
  CloudMessage,
  Conversation,
  Friendship,
  GroupChat,
  MessageReplyRef,
  PublicProfile,
} from '../types';
import {
  acceptFriendRequest,
  deleteChatMessageForEveryone,
  deleteChatMessageForMe,
  fetchMessagesOnce,
  removeFriendship,
  sendChatMessage,
  sendFriendRequest,
  subscribeMessages,
  toggleBookmark,
} from '../services/firestore';
import { uploadMediaFile } from '../services/media';
import { getFriendlyError } from '../lib/firebase';
import { makePairId } from '../services/validation';
import {
  formatChatDayLabel,
  formatConversationTime,
  formatLastSeen,
  formatShortDate,
  formatTimeHHMM,
  getDayKey,
  getMessageTickStatus,
  getPeerReceiptTimestamps,
  isProfileOnline,
  type MessageTickStatus,
} from '../utils/storage';
import { Avatar } from './Avatar';
import { InviteFriendsCard } from './InviteFriendsCard';
import { GroupsTabPanel } from './GroupsTabPanel';
import { GroupChatRoom } from './GroupChatRoom';

function MessageTicks({ status }: { status: MessageTickStatus }) {
  if (status === 'read') {
    return (
      <CheckCheck
        aria-label="Read"
        className="w-4 h-4 shrink-0 text-[var(--c-tick-read)]"
        strokeWidth={2.25}
      />
    );
  }
  if (status === 'delivered') {
    return (
      <CheckCheck
        aria-label="Delivered"
        className="w-4 h-4 shrink-0 text-[var(--c-tick-muted)]"
        strokeWidth={2.1}
      />
    );
  }
  return (
    <Check
      aria-label="Sent"
      className="w-3.5 h-3.5 shrink-0 text-[var(--c-tick-muted)]"
      strokeWidth={2.25}
    />
  );
}

function OnlineAvatar({
  name,
  src,
  size,
  online,
}: {
  name: string;
  src?: string;
  size: 'sm' | 'md';
  online: boolean;
}) {
  return (
    <span className="relative inline-flex shrink-0">
      <Avatar name={name} src={src} size={size} />
      {online && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#22c55e] border-2 border-[var(--c-surface)]"
        />
      )}
    </span>
  );
}

interface ChatViewProps {
  me: PublicProfile;
  cview: ChatViewMode;
  onChangeView: (view: ChatViewMode) => void;
  openPeerUid: string;
  onOpenPeer: (uid: string) => void;
  openGroupId: string;
  onOpenGroup: (groupId: string) => void;
  onOpenUser: (uid: string) => void;
  profiles: PublicProfile[];
  profilesMap: Record<string, PublicProfile>;
  friendships: Friendship[];
  conversations: Conversation[];
  groups: GroupChat[];
  calls: CloudCall[];
  unfollowedUids?: Set<string>;
  blockedUids?: Set<string>;
  onStartCall: (peer: PublicProfile, video: boolean) => void;
  refreshTick?: number;
  refreshing?: boolean;
  onRefresh?: () => void;
}

function formatFriendsSince(ms: number): string {
  if (!ms || ms <= 0) return 'Connected on Conect';
  const label = new Date(ms).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  return `Friends since ${label}`;
}

export function ChatView({
  me,
  cview,
  onChangeView,
  openPeerUid,
  onOpenPeer,
  openGroupId,
  onOpenGroup,
  onOpenUser,
  profiles,
  profilesMap,
  friendships,
  conversations,
  groups,
  calls,
  unfollowedUids,
  blockedUids,
  onStartCall,
  refreshTick = 0,
  refreshing = false,
  onRefresh,
}: ChatViewProps) {
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<CloudMessage[]>([]);
  const [replyTo, setReplyTo] = useState<MessageReplyRef | null>(null);
  const [flashMsgId, setFlashMsgId] = useState('');
  const [callFilter, setCallFilter] = useState<'audio' | 'video'>('audio');
  const [friendsTab, setFriendsTab] = useState<'friends' | 'requests'>('friends');
  const [friendSort, setFriendSort] = useState<'default' | 'az' | 'newest' | 'online'>('default');
  const [friendMenuUid, setFriendMenuUid] = useState('');
  const [confirmSheetAction, setConfirmSheetAction] = useState<'none' | 'block' | 'unfriend'>('none');
  const [showBlockedList, setShowBlockedList] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [menuMsg, setMenuMsg] = useState<{ msg: CloudMessage; senderLabel: string } | null>(null);
  const [deletingMsg, setDeletingMsg] = useState(false);
  const [notice, setNotice] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const chatMediaInputRef = useRef<HTMLInputElement>(null);
  const msgNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const flashTimerRef = useRef<number | null>(null);
  const swipeRef = useRef<{ id: string; startX: number; startY: number } | null>(null);
  const longPressRef = useRef<{ timer: number | null; startX: number; startY: number }>({
    timer: null,
    startX: 0,
    startY: 0,
  });
  const suppressNextClickRef = useRef(false);

  const clearLongPress = () => {
    if (longPressRef.current.timer !== null) {
      window.clearTimeout(longPressRef.current.timer);
      longPressRef.current.timer = null;
    }
  };

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      clearLongPress();
    };
  }, []);

  const activeConvId = openPeerUid ? makePairId(me.uid, openPeerUid).id : '';
  const activeConv = activeConvId
    ? conversations.find((c) => c.id === activeConvId)
    : undefined;
  const hasExistingConv = Boolean(activeConv && activeConv.createdAtMs > 0);

  useEffect(() => {
    setNotice('');
    setReplyTo(null);
    setMenuMsg(null);
  }, [activeConvId]);

  useEffect(() => {
    if (!activeConvId || !hasExistingConv) {
      setMessages([]);
      return;
    }
    return subscribeMessages(activeConvId, setMessages);
  }, [activeConvId, hasExistingConv]);

  useEffect(() => {
    if (!refreshTick || !activeConvId || !hasExistingConv) return;
    let active = true;
    void fetchMessagesOnce(activeConvId).then((fresh) => {
      if (active) {
        setMessages(fresh);
        requestAnimationFrame(() => {
          bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
        });
      }
    });
    return () => {
      active = false;
    };
  }, [refreshTick, activeConvId, hasExistingConv]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConvId, messages.length]);

  const activeGroup = openGroupId ? groups.find((g) => g.id === openGroupId) : undefined;
  if (openGroupId && activeGroup) {
    return (
      <GroupChatRoom
        me={me}
        group={activeGroup}
        profiles={profiles}
        profilesMap={profilesMap}
        nowMs={nowMs}
        refreshTick={refreshTick}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onBack={() => onOpenGroup('')}
        onOpenUser={onOpenUser}
        onStartCall={onStartCall}
      />
    );
  }

  if (openPeerUid) {
    const peer = profilesMap[openPeerUid];
    const peerName = peer?.displayName || 'Conect User';
    const peerAvatar = peer?.avatarUrl;
    const peerOnline = isProfileOnline(peer, nowMs);
    const peerLastSeenText = peer?.lastSeenAtMs
      ? formatLastSeen(peer.lastSeenAtMs, nowMs)
      : '';
    const peerReceipts = getPeerReceiptTimestamps(activeConv, openPeerUid);

    const visibleMessages = messages.filter((m) => !m.deletedFor?.includes(me.uid));

    const selectReply = (msg: CloudMessage, senderName: string) => {
      if (msg.deletedForEveryone) return;
      setReplyTo((prev) =>
        prev?.id === msg.id ? null : { id: msg.id, senderName, text: msg.text }
      );
      requestAnimationFrame(() => inputRef.current?.focus());
    };

    const startLongPress = (
      e: React.PointerEvent<HTMLElement>,
      msg: CloudMessage,
      senderLabel: string
    ) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      clearLongPress();
      longPressRef.current.startX = e.clientX;
      longPressRef.current.startY = e.clientY;
      longPressRef.current.timer = window.setTimeout(() => {
        longPressRef.current.timer = null;
        suppressNextClickRef.current = true;
        swipeRef.current = null;
        setMenuMsg({ msg, senderLabel });
      }, 480);
    };

    const moveLongPress = (e: React.PointerEvent<HTMLElement>) => {
      if (longPressRef.current.timer === null) return;
      const dx = Math.abs(e.clientX - longPressRef.current.startX);
      const dy = Math.abs(e.clientY - longPressRef.current.startY);
      if (dx > 10 || dy > 10) {
        clearLongPress();
      }
    };

    const handleDeleteForMe = async () => {
      if (!menuMsg || !activeConvId || deletingMsg) return;
      const target = menuMsg.msg;
      setDeletingMsg(true);
      setNotice('');
      try {
        await deleteChatMessageForMe(activeConvId, target.id, target.deletedFor, me.uid);
        if (replyTo?.id === target.id) setReplyTo(null);
        setMenuMsg(null);
      } catch (err) {
        setNotice(getFriendlyError(err, 'Could not delete message.'));
      } finally {
        setDeletingMsg(false);
      }
    };

    const handleDeleteForEveryone = async () => {
      if (!menuMsg || !activeConvId || deletingMsg) return;
      const target = menuMsg.msg;
      setDeletingMsg(true);
      setNotice('');
      try {
        await deleteChatMessageForEveryone(activeConvId, target.id);
        if (replyTo?.id === target.id) setReplyTo(null);
        setMenuMsg(null);
      } catch (err) {
        setNotice(getFriendlyError(err, 'Could not delete message for everyone.'));
      } finally {
        setDeletingMsg(false);
      }
    };

    const jumpToMessage = (targetId?: string) => {
      if (!targetId) return;
      const node = msgNodesRef.current.get(targetId);
      if (!node) return;
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setFlashMsgId(targetId);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => setFlashMsgId(''), 1600);
    };

    const handleSend = async () => {
      const t = draft.trim();
      if (!t) return;
      const currentReply = replyTo;
      setDraft('');
      setReplyTo(null);
      setNotice('');
      try {
        await sendChatMessage(me.uid, openPeerUid, t, hasExistingConv, currentReply);
      } catch (err) {
        setDraft(t);
        setReplyTo(currentReply);
        setNotice(getFriendlyError(err, 'Could not send message.'));
      }
    };

    const handleSendMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || uploadingMedia) return;
      setUploadingMedia(true);
      setNotice('');
      try {
        const uploaded = await uploadMediaFile(me.uid, 'posts', file);
        const caption = draft.trim();
        const currentReply = replyTo;
        setDraft('');
        setReplyTo(null);
        await sendChatMessage(me.uid, openPeerUid, caption, hasExistingConv, currentReply, {
          url: uploaded.url,
          type: uploaded.type,
        });
      } catch (err) {
        setNotice(getFriendlyError(err, 'Could not send photo or video.'));
      } finally {
        setUploadingMedia(false);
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
              <OnlineAvatar name={peerName} src={peerAvatar} size="sm" online={peerOnline} />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--c-text)] truncate">{peerName}</p>
                <p
                  className={`text-xs truncate ${
                    peerOnline
                      ? 'text-[var(--c-accent-bright)] font-medium'
                      : 'text-[var(--c-text-dim)]'
                  }`}
                >
                  {peerOnline ? 'online' : peerLastSeenText || 'View profile'}
                </p>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={refreshing}
                aria-label="Refresh chat"
                title="Refresh chat"
                className="w-10 h-10 rounded-full bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            )}
            {peer && (
              <>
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
              </>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-3 py-4 space-y-2">
          {visibleMessages.length === 0 ? (
            <p className="text-sm text-[var(--c-text-dim)] text-center py-8">
              Say hello to start chatting live with {peerName}.
            </p>
          ) : (
            visibleMessages.map((m, idx) => {
              const mine = m.senderId === me.uid;
              const prevDayKey = idx > 0 ? getDayKey(visibleMessages[idx - 1].createdAtMs) : '';
              const curDayKey = getDayKey(m.createdAtMs);
              const showDayHeader = idx === 0 || curDayKey !== prevDayKey;
              const tickStatus = mine
                ? getMessageTickStatus({
                    sentAtMs: m.createdAtMs,
                    peerDeliveredAtMs: peerReceipts.deliveredAtMs,
                    peerReadAtMs: peerReceipts.readAtMs,
                    peerOnline,
                    peerLastSeenAtMs: peer?.lastSeenAtMs || 0,
                  })
                : null;

              const isHighlighted = replyTo?.id === m.id || flashMsgId === m.id;
              const senderLabel = mine ? 'You' : peerName;
              const isDeletedAll = Boolean(m.deletedForEveryone);

              return (
                <div
                  key={m.id}
                  ref={(el) => {
                    if (el) msgNodesRef.current.set(m.id, el);
                    else msgNodesRef.current.delete(m.id);
                  }}
                  className="space-y-2"
                >
                  {showDayHeader && (
                    <div className="flex justify-center py-1">
                      <span className="px-3 py-0.5 rounded-full bg-[var(--c-surface)] border border-[var(--c-line-subtle)] text-[11px] font-medium text-[var(--c-text-muted)]">
                        {formatChatDayLabel(m.createdAtMs, nowMs)}
                      </span>
                    </div>
                  )}
                  <div
                    onTouchStart={(e) => {
                      const t = e.touches[0];
                      if (t) swipeRef.current = { id: m.id, startX: t.clientX, startY: t.clientY };
                    }}
                    onTouchEnd={(e) => {
                      const s = swipeRef.current;
                      swipeRef.current = null;
                      const t = e.changedTouches[0];
                      if (!s || !t || s.id !== m.id) return;
                      const dx = t.clientX - s.startX;
                      const dy = Math.abs(t.clientY - s.startY);
                      if (dx > 40 && dy < 32 && !isDeletedAll) {
                        selectReply(m, senderLabel);
                      }
                    }}
                    className={`group flex items-end gap-1.5 rounded-2xl px-1 py-0.5 transition-colors ${
                      mine ? 'justify-end' : 'justify-start'
                    } ${
                      isHighlighted
                        ? 'bg-[var(--c-accent-soft2)]/35 ring-1 ring-[var(--c-accent-bright)]'
                        : ''
                    }`}
                  >
                    {mine && !isDeletedAll && (
                      <button
                        type="button"
                        onClick={() => selectReply(m, senderLabel)}
                        aria-label="Reply to message"
                        title="Highlight to reply"
                        className="w-8 h-8 rounded-full text-[var(--c-text-dim)] hover:text-[var(--c-text)] hover:bg-[var(--c-raised)] flex items-center justify-center opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                      >
                        <CornerUpLeft className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <div
                      onPointerDown={(e) => startLongPress(e, m, senderLabel)}
                      onPointerMove={moveLongPress}
                      onPointerUp={clearLongPress}
                      onPointerCancel={clearLongPress}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        clearLongPress();
                        setMenuMsg({ msg: m, senderLabel });
                      }}
                      onClick={() => {
                        if (suppressNextClickRef.current) {
                          suppressNextClickRef.current = false;
                          return;
                        }
                        if (window.getSelection()?.toString()) return;
                        if (isDeletedAll) {
                          setMenuMsg({ msg: m, senderLabel });
                          return;
                        }
                        selectReply(m, senderLabel);
                      }}
                      className={`flow-root max-w-[82%] w-fit px-3 py-2 rounded-2xl text-sm whitespace-pre-wrap break-words cursor-pointer select-none sm:select-text ${
                        mine
                          ? 'rounded-tr-sm bg-[var(--c-accent-soft2)] text-[var(--c-accent-bubble-text)]'
                          : 'rounded-tl-sm bg-[var(--c-raised)] text-[var(--c-text)]'
                      }`}
                    >
                      {!isDeletedAll && m.replyToText && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            jumpToMessage(m.replyToId);
                          }}
                          className="block w-full text-left rounded-xl px-2.5 py-1.5 mb-1.5 bg-black/10 dark:bg-white/10 border border-[var(--c-line)]/50 cursor-pointer"
                        >
                          <span className="block text-[11px] font-semibold text-[var(--c-accent-text)] truncate">
                            {m.replyToSenderName || 'Message'}
                          </span>
                          <span className="block text-xs opacity-80 line-clamp-2 break-words">
                            {m.replyToText}
                          </span>
                        </button>
                      )}

                      {!isDeletedAll && m.mediaUrl && (
                        <div className="mb-1.5 rounded-xl overflow-hidden bg-black/20">
                          {m.mediaType === 'video' ? (
                            <video
                              src={m.mediaUrl}
                              controls
                              playsInline
                              onClick={(e) => e.stopPropagation()}
                              className="max-h-64 w-full object-contain"
                            />
                          ) : (
                            <img
                              src={m.mediaUrl}
                              alt="Shared media"
                              draggable={false}
                              referrerPolicy="no-referrer"
                              className="max-h-64 w-full object-cover select-none"
                            />
                          )}
                        </div>
                      )}

                      {isDeletedAll ? (
                        <span className="inline-flex items-center gap-1.5 italic text-[var(--c-text-muted)]">
                          <Ban className="w-3.5 h-3.5 shrink-0 opacity-75" />
                          <span>This message was deleted</span>
                        </span>
                      ) : (
                        <span>{m.text}</span>
                      )}

                      <span className="inline-flex items-center gap-1 ml-2.5 float-right translate-y-[3px] text-[11px] leading-none text-[var(--c-tick-muted)] tabular-nums select-none pt-0.5">
                        <span>{formatTimeHHMM(m.createdAtMs)}</span>
                        {tickStatus && !isDeletedAll && <MessageTicks status={tickStatus} />}
                      </span>
                    </div>

                    {!mine && !isDeletedAll && (
                      <button
                        type="button"
                        onClick={() => selectReply(m, senderLabel)}
                        aria-label={`Reply to ${senderLabel}`}
                        title="Highlight to reply"
                        className="w-8 h-8 rounded-full text-[var(--c-text-dim)] hover:text-[var(--c-text)] hover:bg-[var(--c-raised)] flex items-center justify-center opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                      >
                        <CornerUpLeft className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        <div className="shrink-0 bg-[var(--c-surface)] border-t border-[var(--c-line-subtle)] px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] space-y-2">
          {replyTo && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--c-raised)] border border-[var(--c-accent-bright)]/40">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-[var(--c-accent-text)] flex items-center gap-1 truncate">
                  <CornerUpLeft className="w-3 h-3 shrink-0" />
                  Replying to {replyTo.senderName}
                </p>
                <p className="text-xs text-[var(--c-text-muted)] truncate">{replyTo.text}</p>
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                aria-label="Cancel reply"
                className="w-8 h-8 rounded-full hover:bg-[var(--c-line)] text-[var(--c-text-dim)] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {notice && <p className="text-xs text-[var(--c-warn-text)]">{notice}</p>}
          <div className="flex gap-2">
            <input
              ref={chatMediaInputRef}
              type="file"
              accept="image/*,video/*"
              onChange={(e) => void handleSendMedia(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingMedia}
              onClick={() => chatMediaInputRef.current?.click()}
              aria-label="Send photo or video"
              title="Send photo or video"
              className="w-11 h-11 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-60"
            >
              {uploadingMedia ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ImagePlus className="w-4 h-4" />
              )}
            </button>
            <input
              ref={inputRef}
              type="text"
              enterKeyHint="send"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSend();
              }}
              placeholder={replyTo ? `Reply to ${replyTo.senderName}` : 'Type a message'}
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

        {menuMsg && (
          <div
            onClick={() => {
              if (!deletingMsg) setMenuMsg(null);
            }}
            className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Message options"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[var(--c-surface)] border-t sm:border border-[var(--c-line)] rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            >
              <div className="flex justify-center pt-3 pb-1">
                <span className="w-10 h-1 rounded-full bg-[var(--c-text-dim)]/50" />
              </div>

              <div className="px-4 py-3 border-b border-[var(--c-line-subtle)]">
                <p className="text-xs font-semibold text-[var(--c-accent-text)] truncate">
                  {menuMsg.senderLabel}
                </p>
                <p className="text-sm text-[var(--c-text-muted)] truncate mt-0.5">
                  {menuMsg.msg.deletedForEveryone
                    ? 'This message was deleted'
                    : menuMsg.msg.mediaUrl && !menuMsg.msg.text
                      ? menuMsg.msg.mediaType === 'video'
                        ? 'Video'
                        : 'Photo'
                      : menuMsg.msg.text}
                </p>
              </div>

              <div className="py-1.5">
                {!menuMsg.msg.deletedForEveryone && (
                  <button
                    type="button"
                    disabled={deletingMsg}
                    onClick={() => {
                      const target = menuMsg;
                      setMenuMsg(null);
                      selectReply(target.msg, target.senderLabel);
                    }}
                    className="w-full flex items-center gap-3.5 px-4 min-h-[54px] py-2.5 text-left hover:bg-[var(--c-raised)] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <CornerUpLeft className="w-5 h-5 text-[var(--c-text-muted)] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--c-text)]">Reply</p>
                      <p className="text-xs text-[var(--c-text-dim)]">
                        Highlight and reply to this message
                      </p>
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  disabled={deletingMsg}
                  onClick={() => void handleDeleteForMe()}
                  className="w-full flex items-center gap-3.5 px-4 min-h-[54px] py-2.5 text-left hover:bg-[var(--c-raised)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-5 h-5 text-[var(--c-text-muted)] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--c-text)]">
                      Delete message for me
                    </p>
                    <p className="text-xs text-[var(--c-text-dim)]">
                      Removes it only from your chat view
                    </p>
                  </div>
                </button>

                {menuMsg.msg.senderId === me.uid && !menuMsg.msg.deletedForEveryone && (
                  <button
                    type="button"
                    disabled={deletingMsg}
                    onClick={() => void handleDeleteForEveryone()}
                    className="w-full flex items-center gap-3.5 px-4 min-h-[54px] py-2.5 text-left hover:bg-red-500/10 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Ban className="w-5 h-5 text-red-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-red-400">Delete for everyone</p>
                      <p className="text-xs text-[var(--c-text-dim)]">
                        Deletes this message for both people
                      </p>
                    </div>
                  </button>
                )}
              </div>

              <div className="px-4 pt-1">
                <button
                  type="button"
                  disabled={deletingMsg}
                  onClick={() => setMenuMsg(null)}
                  className="w-full h-11 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-sm font-semibold text-[var(--c-text)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const matchName = (name: string) => !q || name.toLowerCase().includes(q);

  const otherPeer = (parts: [string, string]) => (parts[0] === me.uid ? parts[1] : parts[0]);

  const acceptedFriendships = friendships.filter(
    (f) => f.status === 'accepted' && !blockedUids?.has(otherPeer(f.participants))
  );
  const incomingRequests = friendships.filter(
    (f) => f.status === 'pending' && f.recipientId === me.uid && !blockedUids?.has(f.requesterId)
  );
  const outgoingRequests = friendships.filter(
    (f) => f.status === 'pending' && f.requesterId === me.uid && !blockedUids?.has(f.recipientId)
  );

  const connectedUids = new Set<string>([me.uid]);
  friendships.forEach((f) => connectedUids.add(otherPeer(f.participants)));

  const friendProfiles = acceptedFriendships
    .map((f) => ({ friendship: f, profile: profilesMap[otherPeer(f.participants)] }))
    .filter((x): x is { friendship: Friendship; profile: PublicProfile } =>
      Boolean(x.profile && matchName(x.profile.displayName))
    )
    .sort((a, b) => {
      if (friendSort === 'az') {
        return a.profile.displayName.localeCompare(b.profile.displayName);
      }
      if (friendSort === 'newest') {
        return b.friendship.createdAtMs - a.friendship.createdAtMs;
      }
      if (friendSort === 'online') {
        const ao = isProfileOnline(a.profile, nowMs) ? 1 : 0;
        const bo = isProfileOnline(b.profile, nowMs) ? 1 : 0;
        if (bo !== ao) return bo - ao;
        return (b.profile.lastSeenAtMs || 0) - (a.profile.lastSeenAtMs || 0);
      }
      return 0;
    });

  const friendMenuTarget = friendMenuUid
    ? friendProfiles.find((x) => x.profile.uid === friendMenuUid) || null
    : null;
  const blockedProfilesList = Array.from(blockedUids || [])
    .map((bUid) => profilesMap[bUid])
    .filter((p): p is PublicProfile => Boolean(p));

  const discoverProfiles = profiles.filter(
    (p) => !connectedUids.has(p.uid) && !blockedUids?.has(p.uid) && matchName(p.displayName)
  );

  const messagePeers = new Map<
    string,
    { peerUid: string; subtitle: string; lastAt: number; tickStatus: MessageTickStatus | null }
  >();
  conversations.forEach((c) => {
    const pid = otherPeer(c.participants);
    const peer = profilesMap[pid];
    const name = peer?.displayName || 'Conect User';
    if (!matchName(name)) return;
    const isMine = c.lastSenderId === me.uid;
    const receipts = getPeerReceiptTimestamps(c, pid);
    const tickStatus = isMine
      ? getMessageTickStatus({
          sentAtMs: c.lastMessageAtMs,
          peerDeliveredAtMs: receipts.deliveredAtMs,
          peerReadAtMs: receipts.readAtMs,
          peerOnline: isProfileOnline(peer, nowMs),
          peerLastSeenAtMs: peer?.lastSeenAtMs || 0,
        })
      : null;
    messagePeers.set(pid, {
      peerUid: pid,
      subtitle: c.lastMessage,
      lastAt: c.lastMessageAtMs,
      tickStatus,
    });
  });
  friendProfiles.forEach(({ profile }) => {
    if (!messagePeers.has(profile.uid)) {
      messagePeers.set(profile.uid, {
        peerUid: profile.uid,
        subtitle: 'Tap to start chatting',
        lastAt: 0,
        tickStatus: null,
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
          { id: 'Group', icon: UsersRound },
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

      {cview === 'Friends' && <InviteFriendsCard senderName={me.displayName} />}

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
            sortedMessageList.map(({ peerUid, subtitle, lastAt, tickStatus }) => {
              const peer = profilesMap[peerUid];
              const name = peer?.displayName || 'Conect User';
              const online = isProfileOnline(peer, nowMs);
              const timeLabel = formatConversationTime(lastAt, nowMs);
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
                    <OnlineAvatar name={name} src={peer?.avatarUrl} size="md" online={online} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPeer(peerUid)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[var(--c-text)] truncate">{name}</p>
                      {timeLabel && (
                        <span className="text-[11px] text-[var(--c-text-dim)] tabular-nums shrink-0">
                          {timeLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--c-text-dim)] truncate flex items-center gap-1 mt-0.5">
                      {tickStatus && <MessageTicks status={tickStatus} />}
                      <span className="truncate">{subtitle}</span>
                    </p>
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
                      <OnlineAvatar
                        name={profile.displayName}
                        src={profile.avatarUrl}
                        size="md"
                        online={isProfileOnline(profile, nowMs)}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenUser(profile.uid)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <p className="text-sm font-semibold text-[var(--c-text)] truncate">
                        {profile.displayName}
                      </p>
                      <p
                        className={`text-xs truncate ${
                          isProfileOnline(profile, nowMs)
                            ? 'text-[var(--c-accent-bright)] font-medium'
                            : 'text-[var(--c-text-dim)]'
                        }`}
                      >
                        {isProfileOnline(profile, nowMs)
                          ? 'online'
                          : profile.lastSeenAtMs
                            ? formatLastSeen(profile.lastSeenAtMs, nowMs)
                            : 'Friend'}
                      </p>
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
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setFriendsTab('friends')}
              className={`h-11 px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                friendsTab === 'friends'
                  ? 'bg-[#1c7c0f] text-white'
                  : 'bg-[var(--c-raised)] text-[var(--c-text)] hover:bg-[var(--c-line)]'
              }`}
            >
              <span className="truncate">Your friends</span>
              <span className="tabular-nums">({friendProfiles.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setFriendsTab('requests')}
              className={`h-11 px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                friendsTab === 'requests'
                  ? 'bg-[#1c7c0f] text-white'
                  : 'bg-[var(--c-raised)] text-[var(--c-text)] hover:bg-[var(--c-line)]'
              }`}
            >
              <span className="truncate">Friend requests</span>
              <span className="tabular-nums">
                ({incomingRequests.length + outgoingRequests.length})
              </span>
            </button>
          </div>

          {friendsTab === 'friends' ? (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-1 py-0.5">
                  <h3 className="text-base font-bold text-[var(--c-text-strong)] tabular-nums">
                    {friendProfiles.length} friend{friendProfiles.length === 1 ? '' : 's'}
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setFriendSort((cur) =>
                        cur === 'default'
                          ? 'az'
                          : cur === 'az'
                            ? 'newest'
                            : cur === 'newest'
                              ? 'online'
                              : 'default'
                      )
                    }
                    className="h-9 px-2.5 rounded-lg text-sm font-semibold text-[var(--c-accent-text)] hover:bg-[var(--c-raised)] transition-colors cursor-pointer"
                  >
                    {friendSort === 'default'
                      ? 'Sort'
                      : friendSort === 'az'
                        ? 'Sort · A–Z'
                        : friendSort === 'newest'
                          ? 'Sort · Newest'
                          : 'Sort · Online'}
                  </button>
                </div>

                {friendProfiles.length === 0 ? (
                  <p className="text-sm text-[var(--c-text-dim)] px-1 py-2">
                    No friends yet. Send a request to someone on Conect below.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--c-line-subtle)]/50">
                    {friendProfiles.map(({ friendship, profile }) => {
                      const online = isProfileOnline(profile, nowMs);
                      const isUnfollowed = Boolean(unfollowedUids?.has(profile.uid));
                      const subtitle = online
                        ? 'online'
                        : profile.city || formatFriendsSince(friendship.createdAtMs);
                      return (
                        <div
                          key={friendship.id}
                          className="flex items-center gap-3 py-2.5 px-1 rounded-2xl hover:bg-[var(--c-surface)] transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenUser(profile.uid)}
                            className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <OnlineAvatar
                              name={profile.displayName}
                              src={profile.avatarUrl}
                              size="md"
                              online={online}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-[var(--c-text-strong)] truncate">
                                {profile.displayName}
                              </p>
                              <p
                                className={`text-xs truncate ${
                                  online
                                    ? 'text-[var(--c-accent-bright)] font-medium'
                                    : 'text-[var(--c-text-dim)]'
                                }`}
                              >
                                {subtitle}
                                {isUnfollowed ? ' · Unfollowed' : ''}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmSheetAction('none');
                              setFriendMenuUid(profile.uid);
                            }}
                            aria-label={`More options for ${profile.displayName}`}
                            className="w-11 h-11 rounded-full hover:bg-[var(--c-raised)] text-[var(--c-text-muted)] hover:text-[var(--c-text-strong)] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                          >
                            <MoreHorizontal className="w-5 h-5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {blockedProfilesList.length > 0 && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowBlockedList((v) => !v)}
                    className="text-xs font-semibold text-[var(--c-text-dim)] hover:text-[var(--c-text)] px-1 py-1 cursor-pointer tabular-nums"
                  >
                    {showBlockedList ? 'Hide' : 'Manage'} blocked profiles ({blockedProfilesList.length})
                  </button>
                  {showBlockedList && (
                    <div className="space-y-1.5 bg-[var(--c-surface)] rounded-2xl p-3 border border-[var(--c-line)]/80">
                      {blockedProfilesList.map((bp) => (
                        <div
                          key={bp.uid}
                          className="flex items-center justify-between gap-2.5 py-1"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar name={bp.displayName} src={bp.avatarUrl} size="sm" />
                            <span className="text-sm font-medium text-[var(--c-text)] truncate">
                              {bp.displayName}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={busyId === `unblock_${bp.uid}`}
                            onClick={() =>
                              void handleAction(`unblock_${bp.uid}`, () =>
                                toggleBookmark(me.uid, 'block', bp.uid, true)
                              )
                            }
                            className="h-9 px-3 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-xs font-semibold text-[var(--c-text)] cursor-pointer shrink-0"
                          >
                            Unblock
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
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
          ) : (
            <div className="space-y-4">
              {incomingRequests.length === 0 && outgoingRequests.length === 0 ? (
                <div className="bg-[var(--c-surface)] rounded-2xl p-6 text-center space-y-3 border border-[var(--c-line)]/80">
                  <p className="text-sm text-[var(--c-text-muted)]">
                    No friend requests right now.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFriendsTab('friends')}
                    className="h-10 px-4 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
                  >
                    Find people on Conect
                  </button>
                </div>
              ) : (
                <>
                  {incomingRequests.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-sm font-semibold text-[var(--c-text)]">
                        Incoming requests ({incomingRequests.length})
                      </h3>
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
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[var(--c-text)] truncate">
                                  {peer.displayName}
                                </p>
                                <p className="text-xs text-[var(--c-text-dim)] truncate">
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

                  {outgoingRequests.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-sm font-semibold text-[var(--c-text)]">
                        Sent requests ({outgoingRequests.length})
                      </h3>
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
                              className="h-10 px-3.5 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-xs font-semibold text-[var(--c-text)] cursor-pointer shrink-0"
                            >
                              Cancel
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {cview === 'Group' && (
        <GroupsTabPanel
          me={me}
          groups={groups}
          friends={acceptedFriendships
            .map((f) => profilesMap[otherPeer(f.participants)])
            .filter((p): p is PublicProfile => Boolean(p))}
          otherPeople={profiles.filter(
            (p) =>
              p.uid !== me.uid &&
              !acceptedFriendships.some((f) => otherPeer(f.participants) === p.uid)
          )}
          searchQuery={search}
          nowMs={nowMs}
          onOpenGroup={(id) => {
            onChangeView('Group');
            onOpenGroup(id);
          }}
        />
      )}

      {/* Friend 3-Dots Action Bottom Sheet */}
      {friendMenuTarget && (() => {
        const { friendship, profile } = friendMenuTarget;
        const firstName = profile.displayName.split(' ')[0] || profile.displayName;
        const isUnfollowed = Boolean(unfollowedUids?.has(profile.uid));
        return (
          <div
            onClick={() => {
              setFriendMenuUid('');
              setConfirmSheetAction('none');
            }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end justify-center"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl bg-[var(--c-surface)] rounded-t-3xl border-t border-[var(--c-line)] shadow-2xl pb-[max(1rem,env(safe-area-inset-bottom))]"
            >
              <div className="w-10 h-1.5 bg-[var(--c-line-input)] rounded-full mx-auto my-3" />

              <div className="flex items-center gap-3 px-5 pb-4 border-b border-[var(--c-line-subtle)]">
                <button
                  type="button"
                  onClick={() => {
                    setFriendMenuUid('');
                    onOpenUser(profile.uid);
                  }}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                >
                  <Avatar name={profile.displayName} src={profile.avatarUrl} size="md" />
                  <div className="min-w-0">
                    <p className="text-base font-bold text-[var(--c-text-strong)] truncate">
                      {profile.displayName}
                    </p>
                    <p className="text-xs text-[var(--c-text-dim)]">
                      {formatFriendsSince(friendship.createdAtMs)}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFriendMenuUid('');
                    setConfirmSheetAction('none');
                  }}
                  aria-label="Close friend options"
                  className="w-10 h-10 rounded-full hover:bg-[var(--c-raised)] text-[var(--c-text-muted)] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="py-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setFriendMenuUid('');
                    setConfirmSheetAction('none');
                    onOpenPeer(profile.uid);
                  }}
                  className="w-full flex items-center gap-4 px-5 py-3.5 hover:bg-[var(--c-raised)] text-left transition-colors cursor-pointer min-h-[56px]"
                >
                  <MessageCircle className="w-5 h-5 text-[var(--c-text-strong)] shrink-0" />
                  <span className="text-sm font-semibold text-[var(--c-text-strong)]">
                    Message {firstName}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busyId === `unfollow_${profile.uid}`}
                  onClick={async () => {
                    await handleAction(`unfollow_${profile.uid}`, () =>
                      toggleBookmark(me.uid, 'unfollow', profile.uid, isUnfollowed)
                    );
                    setFriendMenuUid('');
                  }}
                  className="w-full flex items-start gap-4 px-5 py-3.5 hover:bg-[var(--c-raised)] text-left transition-colors cursor-pointer min-h-[56px] disabled:opacity-60"
                >
                  {isUnfollowed ? (
                    <Eye className="w-5 h-5 text-[var(--c-accent-text)] shrink-0 mt-0.5" />
                  ) : (
                    <EyeOff className="w-5 h-5 text-[var(--c-text-strong)] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--c-text-strong)]">
                      {isUnfollowed ? `Follow ${firstName}` : `Unfollow ${firstName}`}
                    </p>
                    <p className="text-xs text-[var(--c-text-dim)] leading-snug mt-0.5">
                      {isUnfollowed
                        ? `See ${firstName}'s posts again in your feed.`
                        : "Stop seeing posts but stay friends. They won't be notified that you unfollowed."}
                    </p>
                  </div>
                </button>

                {confirmSheetAction === 'block' ? (
                  <div className="px-5 py-3 bg-[var(--c-raised)]/60 space-y-2.5">
                    <p className="text-xs font-medium text-[var(--c-text)]">
                      Block {profile.displayName}? They will be removed from your friends and hidden across Conect.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmSheetAction('none')}
                        className="flex-1 h-10 rounded-xl bg-[var(--c-raised)] text-xs font-semibold text-[var(--c-text)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `block_${profile.uid}`}
                        onClick={async () => {
                          await handleAction(`block_${profile.uid}`, async () => {
                            await toggleBookmark(me.uid, 'block', profile.uid, false);
                            await removeFriendship(friendship.id);
                          });
                          setConfirmSheetAction('none');
                          setFriendMenuUid('');
                        }}
                        className="flex-1 h-10 rounded-xl bg-[#e53935] hover:bg-[#c62828] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        Confirm block
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmSheetAction('block')}
                    className="w-full flex items-start gap-4 px-5 py-3.5 hover:bg-[var(--c-raised)] text-left transition-colors cursor-pointer min-h-[56px]"
                  >
                    <ShieldBan className="w-5 h-5 text-[var(--c-text-strong)] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--c-text-strong)]">
                        Block {firstName}&apos;s profile
                      </p>
                      <p className="text-xs text-[var(--c-text-dim)] leading-snug mt-0.5">
                        {firstName} won&apos;t be able to see you or contact you on Conect.
                      </p>
                    </div>
                  </button>
                )}

                {confirmSheetAction === 'unfriend' ? (
                  <div className="px-5 py-3 bg-[var(--c-raised)]/60 space-y-2.5">
                    <p className="text-xs font-medium text-[var(--c-text)]">
                      Remove {profile.displayName} as a friend?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmSheetAction('none')}
                        className="flex-1 h-10 rounded-xl bg-[var(--c-raised)] text-xs font-semibold text-[var(--c-text)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busyId === friendship.id}
                        onClick={async () => {
                          await handleAction(friendship.id, () =>
                            removeFriendship(friendship.id)
                          );
                          setConfirmSheetAction('none');
                          setFriendMenuUid('');
                        }}
                        className="flex-1 h-10 rounded-xl bg-[#e53935] hover:bg-[#c62828] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        Confirm unfriend
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmSheetAction('unfriend')}
                    className="w-full flex items-start gap-4 px-5 py-3.5 hover:bg-[var(--c-raised)] text-left transition-colors cursor-pointer min-h-[56px]"
                  >
                    <UserMinus className="w-5 h-5 text-[var(--c-text-strong)] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--c-text-strong)]">
                        Unfriend {firstName}
                      </p>
                      <p className="text-xs text-[var(--c-text-dim)] leading-snug mt-0.5">
                        Remove {firstName} as a friend.
                      </p>
                    </div>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
