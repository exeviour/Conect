export interface MediaEntry {
  url: string;
  type: 'image' | 'video';
  name: string;
}

export interface MediaRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export type PostKind = 'post' | 'story' | 'highlight' | 'reel';

export interface SharedFromRef {
  postId: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
}

export interface CloudPost {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  kind: PostKind;
  visibility: 'public';
  text: string;
  media: MediaEntry[];
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  sharedFromPostId?: string;
  sharedFromAuthorId?: string;
  sharedFromAuthorName?: string;
  sharedFromAuthorAvatar?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CommentReplyTarget {
  parentId: string;
  replyToAuthorId: string;
  replyToAuthorName: string;
}

export interface CloudComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  parentId?: string;
  replyToAuthorId?: string;
  replyToAuthorName?: string;
  likesCount?: number;
  createdAtMs: number;
}

export interface PublicProfile {
  uid: string;
  displayName: string;
  displayNameLower: string;
  avatarUrl?: string;
  coverUrl?: string;
  bio?: string;
  pinned?: string;
  category?: string;
  pageType?: '' | 'Personal' | 'Business' | 'Creator';
  city?: string;
  hometown?: string;
  work?: string;
  school?: string;
  university?: string;
  hobbies?: string;
  music?: string;
  tv?: string;
  films?: string;
  games?: string;
  sports?: string;
  places?: string;
  links?: string;
  groups?: string;
  offers?: string;
  socialLinks?: string;
  discoverable: boolean;
  isOnline?: boolean;
  lastSeenAtMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PrivateUserInfo {
  ownerId: string;
  email?: string;
  phone?: string;
  birthday?: string;
  relationship?: string;
  family?: string;
  gender?: string;
  languages?: string;
  mediaKit?: string;
  updatedAtMs: number;
}

export interface Bookmark {
  id: string;
  ownerId: string;
  kind: 'post' | 'reel' | 'listing' | 'unfollow' | 'block';
  targetId: string;
  createdAtMs: number;
}

export interface Friendship {
  id: string;
  participants: [string, string];
  requesterId: string;
  recipientId: string;
  status: 'pending' | 'accepted';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CloudListing {
  id: string;
  sellerId: string;
  sellerName: string;
  sellerAvatar?: string;
  title: string;
  price: number;
  category: string;
  town?: string;
  about?: string;
  photoUrl?: string;
  sold: boolean;
  visibility: 'public';
  clicksCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface Conversation {
  id: string;
  participants: [string, string];
  lastMessage: string;
  lastSenderId: string;
  lastMessageAtMs: number;
  deliveredAt0Ms?: number;
  deliveredAt1Ms?: number;
  readAt0Ms?: number;
  readAt1Ms?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MessageReplyRef {
  id: string;
  senderName: string;
  text: string;
}

export interface CloudMessage {
  id: string;
  senderId: string;
  text: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  replyToId?: string;
  replyToSenderName?: string;
  replyToText?: string;
  deletedFor?: string[];
  deletedForEveryone?: boolean;
  createdAtMs: number;
}

export interface GroupChat {
  id: string;
  name: string;
  description?: string;
  avatarUrl?: string;
  statusText?: string;
  inviteOpen?: boolean;
  creatorId: string;
  memberIds: string[];
  lastMessage: string;
  lastSenderId: string;
  lastSenderName: string;
  lastMessageAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GroupMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  text: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  replyToId?: string;
  replyToSenderName?: string;
  replyToText?: string;
  deletedFor?: string[];
  deletedForEveryone?: boolean;
  createdAtMs: number;
}

export interface SdpPayload {
  type: 'offer' | 'answer';
  sdp: string;
}

export interface CloudCall {
  id: string;
  participants: [string, string];
  callerId: string;
  callerName: string;
  callerAvatar?: string;
  calleeId: string;
  calleeName: string;
  calleeAvatar?: string;
  video: boolean;
  status: 'ringing' | 'answered' | 'declined' | 'ended';
  offer?: SdpPayload;
  answer?: SdpPayload;
  createdAtMs: number;
  updatedAtMs: number;
}

export type TabId = 'home' | 'chat' | 'explore' | 'pay' | 'profile' | 'edit';
export type MarketViewMode = 'Explore' | 'Sell' | 'Your listings' | 'More' | 'Saved';
export type ChatViewMode = 'Messages' | 'Calls' | 'Friends' | 'Group';
export type ProfileTab = 'All' | 'Reels' | 'Photos' | 'Memories' | 'Events';

export interface CategoryDef {
  name: string;
  iconKey: string;
}
