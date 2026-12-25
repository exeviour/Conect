import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Camera,
  Check,
  CheckCheck,
  Copy,
  CornerUpLeft,
  ImagePlus,
  Info,
  Link2,
  Loader2,
  LogOut,
  Phone,
  Radio,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  UserPlus,
  UsersRound,
  Video,
  X,
} from 'lucide-react';
import type { GroupChat, GroupMessage, MessageReplyRef, PublicProfile } from '../types';
import {
  addGroupMembers,
  deleteGroupChat,
  deleteGroupMessageForEveryone,
  deleteGroupMessageForMe,
  fetchGroupMessagesOnce,
  leaveGroupChat,
  sendGroupMessage,
  subscribeGroupMessages,
  updateGroupInfo,
  updateGroupMemberMeta,
} from '../services/firestore';
import { uploadMediaFile } from '../services/media';
import { getFriendlyError } from '../lib/firebase';
import {
  formatChatDayLabel,
  formatTimeHHMM,
  getDayKey,
  isProfileOnline,
} from '../utils/storage';
import { Avatar } from './Avatar';

interface GroupChatRoomProps {
  me: PublicProfile;
  group: GroupChat;
  profiles: PublicProfile[];
  profilesMap: Record<string, PublicProfile>;
  nowMs: number;
  refreshTick?: number;
  refreshing?: boolean;
  onRefresh?: () => void;
  onStartCall: (peer: PublicProfile, video: boolean) => void;
  onBack: () => void;
  onOpenUser: (uid: string) => void;
}

type GroupInfoTab = 'Members' | 'Media' | 'Settings';
type GroupActionSheet = 'none' | 'call' | 'status' | 'share';

export function GroupChatRoom({
  me,
  group,
  profiles,
  profilesMap,
  nowMs,
  refreshTick = 0,
  refreshing = false,
  onRefresh,
  onStartCall,
  onBack,
  onOpenUser,
}: GroupChatRoomProps) {
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<MessageReplyRef | null>(null);
  const [flashMsgId, setFlashMsgId] = useState('');
  const [notice, setNotice] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // Search inside group chat
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');

  // Rich Group Profile / Info Screen
  const [showInfo, setShowInfo] = useState(false);
  const [infoTab, setInfoTab] = useState<GroupInfoTab>('Members');
  const [actionSheet, setActionSheet] = useState<GroupActionSheet>('none');
  const [expandDesc, setExpandDesc] = useState(false);
  const [memberSearchOpen, setMemberSearchOpen] = useState(false);
  const [memberQuery, setMemberQuery] = useState('');
  const [addingMembers, setAddingMembers] = useState(false);
  const [toAddUids, setToAddUids] = useState<string[]>([]);

  // Editable group fields
  const [editName, setEditName] = useState(group.name);
  const [editDesc, setEditDesc] = useState(group.description || '');
  const [statusInput, setStatusInput] = useState(group.statusText || '');
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [savingInfo, setSavingInfo] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [menuMsg, setMenuMsg] = useState<{ msg: GroupMessage; senderLabel: string } | null>(null);
  const [deletingMsg, setDeletingMsg] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const iconInputRef = useRef<HTMLInputElement>(null);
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

  const isCreator = group.creatorId === me.uid;
  const inviteLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?joinGroup=${group.id}`
      : `https://conect.app/?joinGroup=${group.id}`;

  useEffect(() => {
    setEditName(group.name);
    setEditDesc(group.description || '');
    setStatusInput(group.statusText || '');
  }, [group.id, group.name, group.description, group.statusText]);

  useEffect(() => {
    setNotice('');
    setReplyTo(null);
    setMenuMsg(null);
    return subscribeGroupMessages(group.id, setMessages);
  }, [group.id]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      clearLongPress();
    };
  }, []);

  useEffect(() => {
    if (!refreshTick) return;
    let active = true;
    void fetchGroupMessagesOnce(group.id).then((fresh) => {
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
  }, [refreshTick, group.id]);

  useEffect(() => {
    if (!showInfo) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [group.id, messages.length, showInfo]);

  const selectReply = (msg: GroupMessage, senderName: string) => {
    if (msg.deletedForEveryone) return;
    setReplyTo((prev) =>
      prev?.id === msg.id ? null : { id: msg.id, senderName, text: msg.text }
    );
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const startLongPress = (
    e: React.PointerEvent<HTMLElement>,
    msg: GroupMessage,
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
    if (!menuMsg || deletingMsg) return;
    const target = menuMsg.msg;
    setDeletingMsg(true);
    setNotice('');
    try {
      await deleteGroupMessageForMe(group.id, target.id, target.deletedFor, me.uid);
      if (replyTo?.id === target.id) setReplyTo(null);
      setMenuMsg(null);
    } catch (err) {
      setNotice(getFriendlyError(err, 'Could not delete message.'));
    } finally {
      setDeletingMsg(false);
    }
  };

  const handleDeleteForEveryone = async () => {
    if (!menuMsg || deletingMsg) return;
    const target = menuMsg.msg;
    setDeletingMsg(true);
    setNotice('');
    try {
      await deleteGroupMessageForEveryone(group.id, target.id);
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
    setShowInfo(false);
    requestAnimationFrame(() => {
      const node = msgNodesRef.current.get(targetId);
      if (!node) return;
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setFlashMsgId(targetId);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => setFlashMsgId(''), 1600);
    });
  };

  const handleSend = async () => {
    const t = draft.trim();
    if (!t) return;
    const currentReply = replyTo;
    setDraft('');
    setReplyTo(null);
    setNotice('');
    try {
      await sendGroupMessage(group.id, me, t, currentReply);
    } catch (err) {
      setDraft(t);
      setReplyTo(currentReply);
      setNotice(getFriendlyError(err, 'Could not send group message.'));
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
      await sendGroupMessage(group.id, me, caption, currentReply, {
        url: uploaded.url,
        type: uploaded.type,
      });
    } catch (err) {
      setNotice(getFriendlyError(err, 'Could not send media to group.'));
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleUploadGroupIcon = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingIcon) return;
    setUploadingIcon(true);
    setNotice('');
    try {
      const uploaded = await uploadMediaFile(me.uid, 'avatars', file);
      await updateGroupMemberMeta(group.id, { avatarUrl: uploaded.url });
      setNotice('Group icon updated.');
    } catch (err) {
      setNotice(getFriendlyError(err, 'Could not update group icon.'));
    } finally {
      setUploadingIcon(false);
    }
  };

  const handleSaveStatus = async (announceInChat: boolean) => {
    const clean = statusInput.trim();
    setSavingInfo(true);
    setNotice('');
    try {
      await updateGroupMemberMeta(group.id, { statusText: clean });
      if (announceInChat && clean) {
        await sendGroupMessage(group.id, me, `Group status: ${clean}`);
      }
      setActionSheet('none');
      setNotice(clean ? 'Group status updated.' : 'Group status cleared.');
    } catch (err) {
      setNotice(getFriendlyError(err, 'Could not update group status.'));
    } finally {
      setSavingInfo(false);
    }
  };

  const handleSaveDetails = async () => {
    const clean = editName.trim();
    if (!clean) {
      setNotice('Group name cannot be empty.');
      return;
    }
    setSavingInfo(true);
    setNotice('');
    try {
      await updateGroupInfo(group.id, {
        name: clean,
        description: editDesc.trim(),
      });
      setNotice('Group details saved.');
    } catch (err) {
      setNotice(getFriendlyError(err, 'Could not update group details.'));
    } finally {
      setSavingInfo(false);
    }
  };

  const handleToggleInviteLink = async () => {
    if (!isCreator) return;
    setSavingInfo(true);
    setNotice('');
    try {
      const next = !(group.inviteOpen ?? true);
      await updateGroupInfo(group.id, { inviteOpen: next });
      setNotice(next ? 'Group invite link enabled.' : 'Group invite link paused.');
    } catch (err) {
      setNotice(getFriendlyError(err, 'Could not update invite link setting.'));
    } finally {
      setSavingInfo(false);
    }
  };

  const handleCopyGroupLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteLink);
      }
      setCopiedLink(true);
      setNotice('Group invite link copied.');
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setNotice('Could not copy link automatically.');
    }
  };

  const handleShareGroupLink = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: group.name,
          text: `Join "${group.name}" on Conect!`,
          url: inviteLink,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    await handleCopyGroupLink();
  };

  const handleAddSelectedMembers = async () => {
    if (toAddUids.length === 0) return;
    setSavingInfo(true);
    setNotice('');
    try {
      await addGroupMembers(group.id, group.memberIds, toAddUids);
      setToAddUids([]);
      setAddingMembers(false);
    } catch (err) {
      setNotice(getFriendlyError(err, 'Could not add members right now.'));
    } finally {
      setSavingInfo(false);
    }
  };

  const handleRemoveMember = async (uid: string) => {
    if (!isCreator || uid === me.uid) return;
    setSavingInfo(true);
    setNotice('');
    try {
      await updateGroupInfo(group.id, {
        memberIds: group.memberIds.filter((id) => id !== uid),
      });
    } catch (err) {
      setNotice(getFriendlyError(err, 'Could not remove member.'));
    } finally {
      setSavingInfo(false);
    }
  };

  const handleLeave = async () => {
    setSavingInfo(true);
    setNotice('');
    try {
      await leaveGroupChat(group.id, group.memberIds, me.uid);
      onBack();
    } catch (err) {
      setNotice(getFriendlyError(err, 'Could not leave group.'));
      setSavingInfo(false);
    }
  };

  const handleDelete = async () => {
    setSavingInfo(true);
    setNotice('');
    try {
      await deleteGroupChat(group.id);
      onBack();
    } catch (err) {
      setNotice(getFriendlyError(err, 'Could not delete group.'));
      setSavingInfo(false);
    }
  };

  const otherMembers = group.memberIds
    .filter((id) => id !== me.uid)
    .map((id) => profilesMap[id])
    .filter((p): p is PublicProfile => Boolean(p));

  const candidateNewMembers = profiles.filter((p) => !group.memberIds.includes(p.uid));

  const activeMessages = messages.filter((m) => !m.deletedFor?.includes(me.uid));
  const mediaMessages = activeMessages.filter(
    (m) => Boolean(m.mediaUrl) && !m.deletedForEveryone
  );

  const qSearch = searchText.trim().toLowerCase();
  const visibleMessages = qSearch
    ? activeMessages.filter(
        (m) =>
          m.text.toLowerCase().includes(qSearch) ||
          m.senderName.toLowerCase().includes(qSearch)
      )
    : activeMessages;

  const mq = memberQuery.trim().toLowerCase();
  const sortedMemberIds = [...group.memberIds].sort((a, b) => {
    if (a === me.uid) return -1;
    if (b === me.uid) return 1;
    if (a === group.creatorId) return -1;
    if (b === group.creatorId) return 1;
    return (profilesMap[a]?.displayName || '').localeCompare(
      profilesMap[b]?.displayName || ''
    );
  });
  const filteredMemberIds = mq
    ? sortedMemberIds.filter((id) =>
        (profilesMap[id]?.displayName || 'Conect User').toLowerCase().includes(mq)
      )
    : sortedMemberIds;

  // Full Group Info View (inspired by the shared group profile layout)
  if (showInfo) {
    const desc = (group.description || '').trim();
    const needsReadMore = desc.length > 90;
    const shownDesc =
      needsReadMore && !expandDesc ? `${desc.slice(0, 90).trimEnd()}...` : desc;

    return (
      <div className="flex flex-col h-full min-h-0 w-full max-w-2xl mx-auto bg-[var(--c-canvas)]">
        <input
          ref={iconInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleUploadGroupIcon(e)}
          className="hidden"
        />

        {/* Top bar */}
        <div className="shrink-0 flex items-center justify-between px-3 py-2.5 bg-[var(--c-surface)] border-b border-[var(--c-line-subtle)]">
          <button
            type="button"
            onClick={() => setShowInfo(false)}
            className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-sm font-medium text-[var(--c-text)] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Chat
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => iconInputRef.current?.click()}
              disabled={uploadingIcon}
              aria-label="Change group icon"
              title="Change group icon"
              className="w-10 h-10 rounded-full bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] flex items-center justify-center cursor-pointer"
            >
              {uploadingIcon ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                setActionSheet((cur) => (cur === 'share' ? 'none' : 'share'))
              }
              aria-label="Share group link"
              title="Share group link"
              className="w-10 h-10 rounded-full bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] flex items-center justify-center cursor-pointer"
            >
              <Link2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Group Profile Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain pb-6">
          {/* Hero Section */}
          <div className="px-4 pt-6 pb-5 bg-[var(--c-surface)] border-b border-[var(--c-line-subtle)] flex flex-col items-center text-center">
            <button
              type="button"
              disabled={uploadingIcon}
              onClick={() => iconInputRef.current?.click()}
              aria-label="Upload group icon"
              className="relative w-24 h-24 rounded-full bg-[#1c7c0f]/15 text-[var(--c-accent-text)] flex items-center justify-center overflow-hidden cursor-pointer group"
            >
              {group.avatarUrl ? (
                <img
                  src={group.avatarUrl}
                  alt={group.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <UsersRound className="w-10 h-10" />
              )}
              <span className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[#1c7c0f] text-white flex items-center justify-center border-2 border-[var(--c-surface)]">
                {uploadingIcon ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
              </span>
            </button>

            <h2 className="mt-3 text-xl font-bold text-[var(--c-text-strong)]">
              {group.name}
            </h2>
            <p className="text-xs text-[var(--c-text-dim)] mt-0.5 tabular-nums">
              Group · {group.memberIds.length} member
              {group.memberIds.length === 1 ? '' : 's'}
            </p>

            {group.statusText && (
              <p className="mt-2 text-xs font-medium text-[var(--c-accent-text)]">
                Status: {group.statusText}
              </p>
            )}

            {desc && (
              <p className="mt-2.5 max-w-md text-sm text-[var(--c-text-muted)] leading-relaxed">
                {shownDesc}{' '}
                {needsReadMore && (
                  <button
                    type="button"
                    onClick={() => setExpandDesc((v) => !v)}
                    className="text-[var(--c-accent-text)] font-semibold hover:underline cursor-pointer"
                  >
                    {expandDesc ? 'Show less' : 'Read more'}
                  </button>
                )}
              </p>
            )}

            {/* 4 Quick Actions Row: Call, Status, Share, Search */}
            <div className="grid grid-cols-4 gap-3 w-full max-w-sm mt-5">
              <button
                type="button"
                onClick={() =>
                  setActionSheet((cur) => (cur === 'call' ? 'none' : 'call'))
                }
                className="flex flex-col items-center gap-1.5 cursor-pointer group"
              >
                <span
                  className={`w-14 h-12 rounded-2xl flex items-center justify-center transition-colors ${
                    actionSheet === 'call'
                      ? 'bg-[#1c7c0f] text-white'
                      : 'bg-[var(--c-raised)] group-hover:bg-[var(--c-line)] text-[var(--c-text)]'
                  }`}
                >
                  <Video className="w-5 h-5" />
                </span>
                <span className="text-xs font-medium text-[var(--c-text-muted)]">Call</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActionSheet((cur) => (cur === 'status' ? 'none' : 'status'))
                }
                className="flex flex-col items-center gap-1.5 cursor-pointer group"
              >
                <span
                  className={`w-14 h-12 rounded-2xl flex items-center justify-center transition-colors ${
                    actionSheet === 'status'
                      ? 'bg-[#1c7c0f] text-white'
                      : 'bg-[var(--c-raised)] group-hover:bg-[var(--c-line)] text-[var(--c-text)]'
                  }`}
                >
                  <Radio className="w-5 h-5" />
                </span>
                <span className="text-xs font-medium text-[var(--c-text-muted)]">Status</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActionSheet((cur) => (cur === 'share' ? 'none' : 'share'))
                }
                className="flex flex-col items-center gap-1.5 cursor-pointer group"
              >
                <span
                  className={`w-14 h-12 rounded-2xl flex items-center justify-center transition-colors ${
                    actionSheet === 'share'
                      ? 'bg-[#1c7c0f] text-white'
                      : 'bg-[var(--c-raised)] group-hover:bg-[var(--c-line)] text-[var(--c-text)]'
                  }`}
                >
                  <Share2 className="w-5 h-5" />
                </span>
                <span className="text-xs font-medium text-[var(--c-text-muted)]">Share</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowInfo(false);
                  setSearchOpen(true);
                }}
                className="flex flex-col items-center gap-1.5 cursor-pointer group"
              >
                <span className="w-14 h-12 rounded-2xl bg-[var(--c-raised)] group-hover:bg-[var(--c-line)] text-[var(--c-text)] flex items-center justify-center transition-colors">
                  <Search className="w-5 h-5" />
                </span>
                <span className="text-xs font-medium text-[var(--c-text-muted)]">Search</span>
              </button>
            </div>
          </div>

          {notice && (
            <div className="mx-4 mt-3 text-xs text-[var(--c-text)] bg-[var(--c-surface)] border border-[var(--c-line)] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice('')}
                aria-label="Dismiss notice"
                className="text-[var(--c-text-dim)] hover:text-[var(--c-text)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Contextual Action Sheet for Call / Status / Share */}
          {actionSheet === 'call' && (
            <div className="mx-4 mt-3 p-3.5 rounded-2xl bg-[var(--c-surface)] border border-[var(--c-line)] space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[var(--c-text)]">
                  Call group members
                </p>
                <button
                  type="button"
                  onClick={() => setActionSheet('none')}
                  aria-label="Close call options"
                  className="text-[var(--c-text-dim)] hover:text-[var(--c-text)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {otherMembers.length === 0 ? (
                <p className="text-xs text-[var(--c-text-dim)]">
                  Add members to the group to start audio or video calls.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {otherMembers.map((member) => (
                    <div
                      key={member.uid}
                      className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-xl bg-[var(--c-raised)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={member.displayName} src={member.avatarUrl} size="xs" />
                        <span className="text-xs font-semibold text-[var(--c-text)] truncate">
                          {member.displayName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onStartCall(member, false)}
                          aria-label={`Audio call ${member.displayName}`}
                          className="w-9 h-9 rounded-full bg-[var(--c-surface)] hover:bg-[#1c7c0f] text-[var(--c-text)] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(member, true)}
                          aria-label={`Video call ${member.displayName}`}
                          className="w-9 h-9 rounded-full bg-[var(--c-surface)] hover:bg-[#1c7c0f] text-[var(--c-text)] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {actionSheet === 'status' && (
            <div className="mx-4 mt-3 p-3.5 rounded-2xl bg-[var(--c-surface)] border border-[var(--c-line)] space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[var(--c-text)]">Group status</p>
                <button
                  type="button"
                  onClick={() => setActionSheet('none')}
                  aria-label="Close status editor"
                  className="text-[var(--c-text-dim)] hover:text-[var(--c-text)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="text"
                value={statusInput}
                onChange={(e) => setStatusInput(e.target.value)}
                maxLength={200}
                placeholder="Set a group status (e.g. Call tonight at 8pm)"
                className="w-full h-10 px-3 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] focus:outline-none focus:border-[var(--c-accent-bright)]"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={savingInfo}
                  onClick={() => void handleSaveStatus(false)}
                  className="flex-1 h-10 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-xs font-semibold text-[var(--c-text)] cursor-pointer disabled:opacity-60"
                >
                  Save status
                </button>
                <button
                  type="button"
                  disabled={savingInfo || !statusInput.trim()}
                  onClick={() => void handleSaveStatus(true)}
                  className="flex-1 h-10 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                >
                  Save &amp; post in chat
                </button>
              </div>
            </div>
          )}

          {actionSheet === 'share' && (
            <div className="mx-4 mt-3 p-3.5 rounded-2xl bg-[var(--c-surface)] border border-[var(--c-line)] space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[var(--c-text)]">
                  Share group invite link
                </p>
                <button
                  type="button"
                  onClick={() => setActionSheet('none')}
                  aria-label="Close share sheet"
                  className="text-[var(--c-text-dim)] hover:text-[var(--c-text)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {!(group.inviteOpen ?? true) ? (
                <p className="text-xs text-[var(--c-text-dim)]">
                  Invite link is currently paused by the Group Admin. Turn it on under Settings to let people join via link.
                </p>
              ) : (
                <>
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)]">
                    <Link2 className="w-4 h-4 text-[var(--c-accent-text)] shrink-0" />
                    <span className="text-xs text-[var(--c-text)] truncate flex-1 select-all">
                      {inviteLink}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyGroupLink()}
                      className="h-10 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-xs font-semibold text-[var(--c-text)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[var(--c-accent-bright)]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy link
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareGroupLink()}
                      className="h-10 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Share link
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(`Join "${group.name}" on Conect: ${inviteLink}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-xs font-medium text-[var(--c-text)] flex items-center justify-center"
                    >
                      WhatsApp
                    </a>
                    <a
                      href={`https://t.me/share/url?url=${encodeURIComponent(inviteLink)}&text=${encodeURIComponent(`Join "${group.name}" on Conect`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-xs font-medium text-[var(--c-text)] flex items-center justify-center"
                    >
                      Telegram
                    </a>
                    <a
                      href={`sms:?body=${encodeURIComponent(`Join "${group.name}" on Conect: ${inviteLink}`)}`}
                      className="h-9 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-xs font-medium text-[var(--c-text)] flex items-center justify-center"
                    >
                      SMS
                    </a>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Underline Tabs: Members | Media | Settings */}
          <div className="mt-3 bg-[var(--c-surface)] border-y border-[var(--c-line-subtle)]">
            <div className="grid grid-cols-3">
              {(['Members', 'Media', 'Settings'] as const).map((tab) => {
                const active = infoTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setInfoTab(tab)}
                    className={`relative h-12 text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'text-[var(--c-text-strong)]'
                        : 'text-[var(--c-text-dim)] hover:text-[var(--c-text)]'
                    }`}
                  >
                    {tab}
                    {active && (
                      <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-0.5 rounded-full bg-[#1c7c0f]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tab Body */}
          {infoTab === 'Members' && (
            <div className="px-4 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--c-text-muted)] tabular-nums">
                  {group.memberIds.length} member{group.memberIds.length === 1 ? '' : 's'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMemberSearchOpen((v) => !v);
                    setMemberQuery('');
                  }}
                  aria-label="Search members"
                  className="w-9 h-9 rounded-full hover:bg-[var(--c-raised)] text-[var(--c-text-muted)] flex items-center justify-center cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>

              {memberSearchOpen && (
                <input
                  type="text"
                  value={memberQuery}
                  onChange={(e) => setMemberQuery(e.target.value)}
                  placeholder="Search members..."
                  aria-label="Search members"
                  className="w-full h-10 px-3.5 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
                />
              )}

              {/* Prominent Add Members Row */}
              <button
                type="button"
                onClick={() => {
                  setToAddUids([]);
                  setAddingMembers((v) => !v);
                }}
                className="w-full flex items-center gap-3 p-2 rounded-2xl hover:bg-[var(--c-surface)] transition-colors text-left cursor-pointer"
              >
                <span className="w-11 h-11 rounded-full bg-[#1c7c0f] text-white flex items-center justify-center shrink-0">
                  <UserPlus className="w-5 h-5" />
                </span>
                <span className="text-sm font-semibold text-[var(--c-text)]">Add members</span>
              </button>

              {addingMembers && (
                <div className="rounded-2xl bg-[var(--c-surface)] p-3 space-y-2.5 border border-[var(--c-line)]">
                  {candidateNewMembers.length === 0 ? (
                    <p className="text-xs text-[var(--c-text-dim)] py-1">
                      Everyone on Conect is already in this group, or share the group link above to invite new friends.
                    </p>
                  ) : (
                    <>
                      <div className="max-h-48 overflow-y-auto space-y-1">
                        {candidateNewMembers.map((p) => {
                          const checked = toAddUids.includes(p.uid);
                          return (
                            <button
                              key={p.uid}
                              type="button"
                              onClick={() =>
                                setToAddUids((prev) =>
                                  prev.includes(p.uid)
                                    ? prev.filter((id) => id !== p.uid)
                                    : [...prev, p.uid]
                                )
                              }
                              className="w-full flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-[var(--c-raised)] text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Avatar name={p.displayName} src={p.avatarUrl} size="sm" />
                                <span className="text-sm font-medium text-[var(--c-text)] truncate">
                                  {p.displayName}
                                </span>
                              </div>
                              <span
                                className={`w-6 h-6 rounded-full flex items-center justify-center border ${
                                  checked
                                    ? 'bg-[#1c7c0f] border-[#1c7c0f] text-white'
                                    : 'border-[var(--c-line-input)]'
                                }`}
                              >
                                {checked && <Check className="w-3.5 h-3.5" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={savingInfo || toAddUids.length === 0}
                        onClick={() => void handleAddSelectedMembers()}
                        className="w-full h-10 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Add selected {toAddUids.length > 0 ? `(${toAddUids.length})` : ''}
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Members List */}
              <div className="space-y-1">
                {filteredMemberIds.map((memberId) => {
                  const profile = profilesMap[memberId];
                  const isMe = memberId === me.uid;
                  const displayName = isMe ? 'You' : profile?.displayName || 'Conect User';
                  const online = isProfileOnline(profile, nowMs);
                  const isAdmin = memberId === group.creatorId;
                  return (
                    <div
                      key={memberId}
                      className="flex items-center justify-between gap-2.5 p-2 rounded-2xl hover:bg-[var(--c-surface)]"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenUser(memberId)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <Avatar
                          name={profile?.displayName || 'Conect User'}
                          src={profile?.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--c-text)] truncate">
                            {displayName}
                          </p>
                          <p
                            className={`text-xs truncate ${
                              online
                                ? 'text-[var(--c-accent-bright)] font-medium'
                                : 'text-[var(--c-text-dim)]'
                            }`}
                          >
                            {online ? 'online' : profile?.city || 'Conect member'}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        {isAdmin && (
                          <span className="px-2 py-0.5 rounded-md bg-[var(--c-raised)] border border-[var(--c-line)] text-[11px] font-medium text-[var(--c-text-muted)]">
                            Group Admin
                          </span>
                        )}
                        {isCreator && !isMe && (
                          <button
                            type="button"
                            disabled={savingInfo}
                            onClick={() => void handleRemoveMember(memberId)}
                            className="text-xs text-[var(--c-text-dim)] hover:text-[#e53935] px-2 py-1 rounded-lg cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {infoTab === 'Media' && (
            <div className="px-4 pt-4 space-y-3">
              {mediaMessages.length === 0 ? (
                <div className="bg-[var(--c-surface)] rounded-2xl p-6 text-center border border-[var(--c-line)]/80 space-y-1.5">
                  <p className="text-sm font-medium text-[var(--c-text)]">No shared media yet</p>
                  <p className="text-xs text-[var(--c-text-dim)]">
                    Photos and videos sent inside this group will appear here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {mediaMessages.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => jumpToMessage(m.id)}
                      className="aspect-square rounded-xl overflow-hidden bg-black/80 cursor-pointer relative"
                    >
                      {m.mediaType === 'video' ? (
                        <video
                          src={m.mediaUrl}
                          muted
                          playsInline
                          className="w-full h-full object-cover pointer-events-none"
                        />
                      ) : (
                        <img
                          src={m.mediaUrl}
                          alt={m.text}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {infoTab === 'Settings' && (
            <div className="px-4 pt-4 space-y-4">
              <div className="bg-[var(--c-surface)] rounded-2xl p-4 border border-[var(--c-line)]/80 space-y-3">
                <p className="text-xs font-semibold text-[var(--c-text-muted)]">
                  Group icon &amp; status
                </p>
                <button
                  type="button"
                  disabled={uploadingIcon}
                  onClick={() => iconInputRef.current?.click()}
                  className="w-full h-11 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-sm font-medium text-[var(--c-text)] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  {uploadingIcon ? 'Uploading icon...' : 'Change group icon'}
                </button>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={statusInput}
                    onChange={(e) => setStatusInput(e.target.value)}
                    maxLength={200}
                    placeholder="Group status"
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] focus:outline-none focus:border-[var(--c-accent-bright)]"
                  />
                  <button
                    type="button"
                    disabled={savingInfo}
                    onClick={() => void handleSaveStatus(false)}
                    className="h-10 px-4 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-xs font-semibold cursor-pointer disabled:opacity-60 shrink-0"
                  >
                    Update
                  </button>
                </div>
              </div>

              {isCreator && (
                <div className="bg-[var(--c-surface)] rounded-2xl p-4 border border-[var(--c-line)]/80 space-y-3">
                  <p className="text-xs font-semibold text-[var(--c-text-muted)]">
                    Admin details
                  </p>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={80}
                    placeholder="Group name"
                    className="w-full h-10 px-3 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] focus:outline-none focus:border-[var(--c-accent-bright)]"
                  />
                  <textarea
                    rows={3}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    maxLength={300}
                    placeholder="Group description"
                    className="w-full p-3 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] focus:outline-none focus:border-[var(--c-accent-bright)] resize-none"
                  />
                  <button
                    type="button"
                    disabled={savingInfo}
                    onClick={() => void handleSaveDetails()}
                    className="w-full h-10 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    Save name &amp; description
                  </button>

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--c-line-subtle)]">
                    <div>
                      <p className="text-sm font-medium text-[var(--c-text)]">
                        Allow joining via link
                      </p>
                      <p className="text-xs text-[var(--c-text-dim)]">
                        Anyone with the link can join this group
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={savingInfo}
                      onClick={() => void handleToggleInviteLink()}
                      className={`h-9 px-3.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                        (group.inviteOpen ?? true)
                          ? 'bg-[#1c7c0f] text-white'
                          : 'bg-[var(--c-raised)] text-[var(--c-text-muted)]'
                      }`}
                    >
                      {(group.inviteOpen ?? true) ? 'On' : 'Off'}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {group.memberIds.length > 1 && (
                  <button
                    type="button"
                    disabled={savingInfo}
                    onClick={() => void handleLeave()}
                    className="flex-1 h-11 px-3 rounded-xl bg-[var(--c-surface)] border border-[var(--c-line)] hover:bg-[var(--c-raised)] text-xs font-semibold text-[var(--c-text)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Leave group
                  </button>
                )}
                {isCreator &&
                  (!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="flex-1 h-11 px-3 rounded-xl bg-[#e53935]/15 hover:bg-[#e53935]/25 text-xs font-semibold text-[#e53935] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete group
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={savingInfo}
                      onClick={() => void handleDelete()}
                      className="flex-1 h-11 px-3 rounded-xl bg-[#e53935] hover:bg-[#c62828] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      Confirm delete
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Group Chat Thread View
  return (
    <div className="flex flex-col h-full min-h-0 w-full max-w-2xl mx-auto">
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2.5 border-b border-[var(--c-line-subtle)] bg-[var(--c-surface)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-sm font-medium text-[var(--c-text)] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>

          <button
            type="button"
            onClick={() => setShowInfo(true)}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            {group.avatarUrl ? (
              <Avatar name={group.name} src={group.avatarUrl} size="sm" />
            ) : (
              <span className="w-10 h-10 rounded-full bg-[#1c7c0f]/15 text-[var(--c-accent-text)] flex items-center justify-center shrink-0">
                <UsersRound className="w-5 h-5" />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--c-text)] truncate">{group.name}</p>
              <p className="text-xs text-[var(--c-text-dim)] truncate tabular-nums">
                {group.memberIds.length} member{group.memberIds.length === 1 ? '' : 's'}
                {group.statusText ? ` · ${group.statusText}` : ''}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowInfo(true);
              setActionSheet('call');
            }}
            aria-label="Call group members"
            title="Call group"
            className="w-10 h-10 rounded-full bg-[var(--c-raised)] hover:bg-[#1c7c0f] text-[var(--c-text)] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <Video className="w-4 h-4" />
          </button>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Refresh group chat"
              title="Refresh group chat"
              className="w-10 h-10 rounded-full bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowInfo(true)}
            aria-label="Group profile and members"
            title="Group info"
            className="w-10 h-10 rounded-full bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="shrink-0 flex items-center gap-2 px-3 py-2 bg-[var(--c-surface)] border-b border-[var(--c-line-subtle)]">
          <Search className="w-4 h-4 text-[var(--c-text-dim)] shrink-0" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search messages in this group..."
            aria-label="Search messages in this group"
            className="flex-1 min-w-0 h-9 bg-transparent text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchText('');
            }}
            aria-label="Close message search"
            className="w-8 h-8 rounded-full hover:bg-[var(--c-raised)] text-[var(--c-text-dim)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-3 py-4 space-y-2.5">
        {visibleMessages.length === 0 ? (
          <p className="text-sm text-[var(--c-text-dim)] text-center py-8">
            {qSearch
              ? 'No messages match your search.'
              : `Welcome to ${group.name}! Say hello to everyone in the group.`}
          </p>
        ) : (
          visibleMessages.map((m, idx) => {
            const mine = m.senderId === me.uid;
            const senderProfile = profilesMap[m.senderId];
            const senderName = senderProfile?.displayName || m.senderName;
            const senderAvatar = senderProfile?.avatarUrl || m.senderAvatar;
            const prevDayKey = idx > 0 ? getDayKey(visibleMessages[idx - 1].createdAtMs) : '';
            const curDayKey = getDayKey(m.createdAtMs);
            const showDayHeader = idx === 0 || curDayKey !== prevDayKey;
            const showSenderLabel =
              !mine &&
              (showDayHeader || idx === 0 || visibleMessages[idx - 1].senderId !== m.senderId);
            const isHighlighted = replyTo?.id === m.id || flashMsgId === m.id;
            const senderLabel = mine ? 'You' : senderName;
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
                      onClick={() => selectReply(m, 'You')}
                      aria-label="Reply to message"
                      title="Highlight to reply"
                      className="w-8 h-8 rounded-full text-[var(--c-text-dim)] hover:text-[var(--c-text)] hover:bg-[var(--c-raised)] flex items-center justify-center opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                    >
                      <CornerUpLeft className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {!mine && (
                    <button
                      type="button"
                      onClick={() => onOpenUser(m.senderId)}
                      aria-label={`View ${senderName}'s profile`}
                      className="shrink-0 cursor-pointer rounded-full"
                    >
                      <Avatar name={senderName} src={senderAvatar} size="xs" />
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
                    className={`flow-root max-w-[78%] min-w-0 w-fit px-3 py-2 rounded-2xl text-sm whitespace-pre-wrap break-words cursor-pointer select-none sm:select-text ${
                      mine
                        ? 'rounded-tr-sm bg-[var(--c-accent-soft2)] text-[var(--c-accent-bubble-text)]'
                        : 'rounded-tl-sm bg-[var(--c-raised)] text-[var(--c-text)]'
                    }`}
                  >
                    {showSenderLabel && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenUser(m.senderId);
                        }}
                        className="block text-[11px] font-semibold text-[var(--c-accent-text)] mb-0.5 hover:underline cursor-pointer"
                      >
                        {senderName}
                      </button>
                    )}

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
                            alt="Shared group media"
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
                      {mine && !isDeletedAll && (
                        <CheckCheck
                          aria-label="Delivered"
                          className="w-4 h-4 shrink-0 text-[var(--c-tick-muted)]"
                          strokeWidth={2.1}
                        />
                      )}
                    </span>
                  </div>

                  {!mine && !isDeletedAll && (
                    <button
                      type="button"
                      onClick={() => selectReply(m, senderName)}
                      aria-label={`Reply to ${senderName}`}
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
            placeholder={
              replyTo ? `Reply to ${replyTo.senderName}` : `Message ${group.name}`
            }
            aria-label={`Message ${group.name}`}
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

              {(menuMsg.msg.senderId === me.uid || isCreator) && !menuMsg.msg.deletedForEveryone && (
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
                      Deletes this message for everyone in the group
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
