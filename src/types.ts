export interface CommentItem {
  n: string;
  t: string;
  at?: number;
}

export interface ChatMessage {
  t: string;
  me: boolean;
  at?: number;
}

export interface CallLog {
  id: string;
  video: boolean;
  at: number;
}

export interface SocialState {
  friends: string[];
  requests: string[];
  hidden: string[];
  fav: string[];
}

export interface ProfileInfo {
  cover?: string;
  avatar?: string;
  bio?: string;
  pinned?: string;
  category?: string;
  pageType?: string;
  city?: string;
  hometown?: string;
  birthday?: string;
  relationship?: string;
  family?: string;
  gender?: string;
  languages?: string;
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
  social?: string;
  phone?: string;
  email?: string;
  media?: string;
  [key: string]: string | undefined;
}

export interface PostItem {
  at: number;
  n?: string;
  t?: string;
  file?: File | Blob;
  files?: (File | Blob)[];
  pic?: string;
  story?: boolean;
  highlight?: boolean;
  listing?: boolean;
  liked?: boolean;
  fav?: boolean;
  shares?: number;
  comments?: CommentItem[];
  // Listing fields
  title?: string;
  price?: number;
  category?: string;
  town?: string;
  about?: string;
  photo?: string;
  sold?: boolean;
  clicks?: number;
  sample?: boolean;
  iconKey?: string;
}

export interface AppState {
  name: string;
  balance: number;
  tx: unknown[];
  chat: ChatMessage[];
  posts: PostItem[];
  threads?: Record<string, ChatMessage[]>;
  social?: SocialState;
  calls?: CallLog[];
  saved?: string[];
  info?: ProfileInfo;
  likedReels?: string[];
  favReels?: string[];
}

export type TabId = 'home' | 'chat' | 'explore' | 'pay' | 'profile' | 'edit';
export type MarketView = 'Explore' | 'Sell' | 'Your listings' | 'More' | 'Saved';
export type ChatViewMode = 'Messages' | 'Calls' | 'Friends';
export type ProfileTab = 'All' | 'Reels' | 'Photos' | 'Memories' | 'Events';

export interface CategoryDef {
  name: string;
  iconKey: string;
}
