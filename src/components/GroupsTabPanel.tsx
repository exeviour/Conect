import { useRef, useState } from 'react';
import { Camera, Check, CheckCheck, Loader2, MessageCircle, Plus, UsersRound, X } from 'lucide-react';
import type { GroupChat, PublicProfile } from '../types';
import { createGroupChat } from '../services/firestore';
import { uploadMediaFile } from '../services/media';
import { getFriendlyError } from '../lib/firebase';
import { formatConversationTime } from '../utils/storage';
import { Avatar } from './Avatar';

interface GroupsTabPanelProps {
  me: PublicProfile;
  groups: GroupChat[];
  friends: PublicProfile[];
  otherPeople: PublicProfile[];
  searchQuery: string;
  nowMs: number;
  onOpenGroup: (groupId: string) => void;
}

export function GroupsTabPanel({
  me,
  groups,
  friends,
  otherPeople,
  searchQuery,
  nowMs,
  onOpenGroup,
}: GroupsTabPanelProps) {
  const [creating, setCreating] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [description, setDescription] = useState('');
  const [statusText, setStatusText] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [memberFilter, setMemberFilter] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const iconInputRef = useRef<HTMLInputElement>(null);

  const q = searchQuery.trim().toLowerCase();
  const filteredGroups = groups.filter(
    (g) =>
      !q ||
      g.name.toLowerCase().includes(q) ||
      (g.description || '').toLowerCase().includes(q) ||
      (g.statusText || '').toLowerCase().includes(q) ||
      g.lastMessage.toLowerCase().includes(q)
  );

  const mq = memberFilter.trim().toLowerCase();
  const selectablePeople = [...friends, ...otherPeople].filter(
    (p) => p.uid !== me.uid && (!mq || p.displayName.toLowerCase().includes(mq))
  );
  const friendSet = new Set(friends.map((f) => f.uid));

  const toggleUid = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleIconFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingIcon) return;
    setUploadingIcon(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadMediaFile(me.uid, 'avatars', file);
      setAvatarUrl(uploaded.url);
    } catch (err) {
      setErrorMsg(getFriendlyError(err, 'Could not upload group icon.'));
    } finally {
      setUploadingIcon(false);
    }
  };

  const handleCreate = async () => {
    const cleanName = groupName.trim();
    if (!cleanName) {
      setErrorMsg('Please enter a group name.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const id = await createGroupChat({
        creator: me,
        name: cleanName,
        description: description.trim(),
        avatarUrl,
        statusText: statusText.trim(),
        memberIds: selectedUids,
      });
      setGroupName('');
      setDescription('');
      setStatusText('');
      setAvatarUrl('');
      setSelectedUids([]);
      setMemberFilter('');
      setCreating(false);
      onOpenGroup(id);
    } catch (err) {
      setErrorMsg(getFriendlyError(err, 'Could not create group right now.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {!creating ? (
        <button
          type="button"
          onClick={() => {
            setErrorMsg('');
            setCreating(true);
          }}
          className="w-full h-12 px-4 rounded-2xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <Plus className="w-4 h-4" />
          Create a group
        </button>
      ) : (
        <div className="bg-[var(--c-surface)] rounded-2xl p-4 border border-[var(--c-line)]/80 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--c-text)]">New group chat</h3>
            <button
              type="button"
              onClick={() => setCreating(false)}
              aria-label="Cancel group creation"
              className="w-9 h-9 rounded-full bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text-muted)] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col items-center gap-2 pt-1">
            <input
              ref={iconInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleIconFile(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingIcon}
              onClick={() => iconInputRef.current?.click()}
              aria-label="Add group icon"
              className="relative w-20 h-20 rounded-full bg-[var(--c-raised)] border border-[var(--c-line-input)] flex items-center justify-center overflow-hidden cursor-pointer hover:opacity-90 transition-opacity"
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Group icon preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <UsersRound className="w-8 h-8 text-[var(--c-text-dim)]" />
              )}
              <span className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-[#1c7c0f] text-white flex items-center justify-center border-2 border-[var(--c-surface)]">
                {uploadingIcon ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </span>
            </button>
            <span className="text-xs text-[var(--c-text-dim)]">
              {uploadingIcon ? 'Uploading icon...' : 'Tap to add group icon'}
            </span>
          </div>

          <div className="space-y-2.5">
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              maxLength={80}
              placeholder="Group name (e.g. Brainstorm AI)"
              aria-label="Group name"
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={300}
              placeholder="Group description (optional)"
              aria-label="Group description"
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />
            <input
              type="text"
              value={statusText}
              onChange={(e) => setStatusText(e.target.value)}
              maxLength={200}
              placeholder="Group status (optional, e.g. Open for ideas)"
              aria-label="Group status"
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--c-text-muted)]">
                Add friends to group
              </p>
              <span className="text-xs text-[var(--c-accent-text)] font-semibold tabular-nums">
                {selectedUids.length} selected
              </span>
            </div>

            <input
              type="text"
              value={memberFilter}
              onChange={(e) => setMemberFilter(e.target.value)}
              placeholder="Filter friends or people..."
              aria-label="Filter friends or people"
              className="w-full h-10 px-3 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-xs text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />

            <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
              {selectablePeople.length === 0 ? (
                <p className="text-xs text-[var(--c-text-dim)] py-2">
                  No people match your filter yet. You can still create the group and add members later.
                </p>
              ) : (
                selectablePeople.map((person) => {
                  const picked = selectedUids.includes(person.uid);
                  const isFriend = friendSet.has(person.uid);
                  return (
                    <button
                      key={person.uid}
                      type="button"
                      onClick={() => toggleUid(person.uid)}
                      className={`w-full flex items-center justify-between gap-3 p-2 rounded-xl text-left transition-colors cursor-pointer ${
                        picked
                          ? 'bg-[var(--c-accent-soft2)]/60'
                          : 'hover:bg-[var(--c-raised)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={person.displayName} src={person.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--c-text)] truncate">
                            {person.displayName}
                          </p>
                          <p className="text-[11px] text-[var(--c-text-dim)] truncate">
                            {isFriend ? 'Friend' : person.city || 'Conect member'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border ${
                          picked
                            ? 'bg-[#1c7c0f] border-[#1c7c0f] text-white'
                            : 'border-[var(--c-line-input)] bg-[var(--c-raised)]'
                        }`}
                      >
                        {picked && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs text-[var(--c-warn-text)] bg-[var(--c-warn-bg)] rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="flex-1 h-11 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-sm font-semibold text-[var(--c-text)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || uploadingIcon}
              onClick={() => void handleCreate()}
              className="flex-1 h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Creating...' : 'Create group'}
            </button>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-sm font-semibold text-[var(--c-text)]">Your groups</h3>
          <span className="text-xs text-[var(--c-text-dim)] tabular-nums">
            {filteredGroups.length}
          </span>
        </div>

        {filteredGroups.length === 0 ? (
          <div className="bg-[var(--c-surface)] rounded-2xl p-6 text-center space-y-2 border border-[var(--c-line)]/80">
            <div className="w-11 h-11 rounded-full bg-[var(--c-raised)] text-[var(--c-accent-text)] flex items-center justify-center mx-auto">
              <UsersRound className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-[var(--c-text)]">
              {q ? 'No matching groups' : 'No group chats yet'}
            </p>
            <p className="text-xs text-[var(--c-text-dim)]">
              Create a group to chat together with multiple friends at once.
            </p>
          </div>
        ) : (
          filteredGroups.map((g) => {
            const timeLabel = formatConversationTime(g.lastMessageAtMs, nowMs);
            const senderPrefix =
              g.lastSenderId === me.uid ? 'You' : g.lastSenderName.split(' ')[0];
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onOpenGroup(g.id)}
                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-[var(--c-surface)] transition-colors text-left cursor-pointer"
              >
                {g.avatarUrl ? (
                  <Avatar name={g.name} src={g.avatarUrl} size="md" />
                ) : (
                  <span className="w-12 h-12 rounded-full bg-[#1c7c0f]/15 text-[var(--c-accent-text)] flex items-center justify-center shrink-0">
                    <UsersRound className="w-5 h-5" />
                  </span>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[var(--c-text)] truncate">{g.name}</p>
                    {timeLabel && (
                      <span className="text-[11px] text-[var(--c-text-dim)] tabular-nums shrink-0">
                        {timeLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--c-text-dim)] truncate mt-0.5 flex items-center gap-1">
                    {g.lastSenderId === me.uid && (
                      <CheckCheck
                        aria-label="Delivered"
                        className="w-4 h-4 shrink-0 text-[var(--c-tick-muted)]"
                        strokeWidth={2.1}
                      />
                    )}
                    <span className="truncate">
                      {g.memberIds.length} member{g.memberIds.length === 1 ? '' : 's'} ·{' '}
                      {senderPrefix}: {g.lastMessage}
                    </span>
                  </p>
                </div>
                <span className="w-10 h-10 shrink-0 rounded-full bg-[var(--c-raised)] text-[var(--c-text)] flex items-center justify-center">
                  <MessageCircle className="w-4 h-4" />
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
