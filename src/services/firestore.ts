import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { OperationType, auth, db, handleFirestoreError } from '../lib/firebase';
import type {
  Bookmark,
  CloudCall,
  CloudComment,
  CloudListing,
  CloudMessage,
  CloudPost,
  CommentReplyTarget,
  Conversation,
  Friendship,
  GroupChat,
  GroupMessage,
  MediaEntry,
  MessageReplyRef,
  PostKind,
  PrivateUserInfo,
  PublicProfile,
  SdpPayload,
  SharedFromRef,
} from '../types';
import { LIMITS, clip, makeDocId, makePairId } from './validation';
import { sendPushAlert } from './push';

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function optTsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return 0;
}

function mapProfile(data: Record<string, unknown>, id: string): PublicProfile {
  return {
    uid: String(data.uid || id),
    displayName: String(data.displayName || 'Conect User'),
    displayNameLower: String(data.displayNameLower || 'conect user'),
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : '',
    coverUrl: typeof data.coverUrl === 'string' ? data.coverUrl : '',
    bio: typeof data.bio === 'string' ? data.bio : '',
    pinned: typeof data.pinned === 'string' ? data.pinned : '',
    category: typeof data.category === 'string' ? data.category : '',
    pageType:
      data.pageType === 'Personal' || data.pageType === 'Business' || data.pageType === 'Creator'
        ? data.pageType
        : '',
    city: typeof data.city === 'string' ? data.city : '',
    hometown: typeof data.hometown === 'string' ? data.hometown : '',
    work: typeof data.work === 'string' ? data.work : '',
    school: typeof data.school === 'string' ? data.school : '',
    university: typeof data.university === 'string' ? data.university : '',
    hobbies: typeof data.hobbies === 'string' ? data.hobbies : '',
    music: typeof data.music === 'string' ? data.music : '',
    tv: typeof data.tv === 'string' ? data.tv : '',
    films: typeof data.films === 'string' ? data.films : '',
    games: typeof data.games === 'string' ? data.games : '',
    sports: typeof data.sports === 'string' ? data.sports : '',
    places: typeof data.places === 'string' ? data.places : '',
    links: typeof data.links === 'string' ? data.links : '',
    groups: typeof data.groups === 'string' ? data.groups : '',
    offers: typeof data.offers === 'string' ? data.offers : '',
    socialLinks: typeof data.socialLinks === 'string' ? data.socialLinks : '',
    discoverable: Boolean(data.discoverable),
    isOnline: Boolean(data.isOnline),
    lastSeenAtMs: optTsToMs(data.lastSeenAt),
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

function mapPost(data: Record<string, unknown>, id: string): CloudPost {
  const mediaRaw = Array.isArray(data.media) ? data.media : [];
  const media: MediaEntry[] = mediaRaw
    .filter(
      (m): m is MediaEntry =>
        Boolean(m) &&
        typeof m === 'object' &&
        typeof (m as MediaEntry).url === 'string' &&
        ((m as MediaEntry).type === 'image' || (m as MediaEntry).type === 'video')
    )
    .map((m) => ({ url: m.url, type: m.type, name: m.name || 'media' }));

  return {
    id,
    authorId: String(data.authorId || ''),
    authorName: String(data.authorName || 'Conect User'),
    authorAvatar: typeof data.authorAvatar === 'string' ? data.authorAvatar : '',
    kind:
      data.kind === 'story' || data.kind === 'highlight' || data.kind === 'reel'
        ? data.kind
        : 'post',
    visibility: 'public',
    text: typeof data.text === 'string' ? data.text : '',
    media,
    likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
    commentsCount: typeof data.commentsCount === 'number' ? data.commentsCount : 0,
    sharesCount: typeof data.sharesCount === 'number' ? data.sharesCount : 0,
    sharedFromPostId: typeof data.sharedFromPostId === 'string' ? data.sharedFromPostId : undefined,
    sharedFromAuthorId: typeof data.sharedFromAuthorId === 'string' ? data.sharedFromAuthorId : undefined,
    sharedFromAuthorName: typeof data.sharedFromAuthorName === 'string' ? data.sharedFromAuthorName : undefined,
    sharedFromAuthorAvatar: typeof data.sharedFromAuthorAvatar === 'string' ? data.sharedFromAuthorAvatar : undefined,
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

function mapListing(data: Record<string, unknown>, id: string): CloudListing {
  return {
    id,
    sellerId: String(data.sellerId || ''),
    sellerName: String(data.sellerName || 'Seller'),
    sellerAvatar: typeof data.sellerAvatar === 'string' ? data.sellerAvatar : '',
    title: String(data.title || 'Item'),
    price: typeof data.price === 'number' ? data.price : 0,
    category: String(data.category || 'Other'),
    town: typeof data.town === 'string' ? data.town : '',
    about: typeof data.about === 'string' ? data.about : '',
    photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : '',
    sold: Boolean(data.sold),
    visibility: 'public',
    clicksCount: typeof data.clicksCount === 'number' ? data.clicksCount : 0,
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

function mapCall(data: Record<string, unknown>, id: string): CloudCall {
  const parts = Array.isArray(data.participants) ? data.participants : ['', ''];
  return {
    id,
    participants: [String(parts[0] || ''), String(parts[1] || '')],
    callerId: String(data.callerId || ''),
    callerName: String(data.callerName || 'User'),
    callerAvatar: typeof data.callerAvatar === 'string' ? data.callerAvatar : '',
    calleeId: String(data.calleeId || ''),
    calleeName: String(data.calleeName || 'User'),
    calleeAvatar: typeof data.calleeAvatar === 'string' ? data.calleeAvatar : '',
    video: Boolean(data.video),
    status:
      data.status === 'answered' || data.status === 'declined' || data.status === 'ended'
        ? data.status
        : 'ringing',
    offer:
      data.offer && typeof data.offer === 'object'
        ? (data.offer as SdpPayload)
        : undefined,
    answer:
      data.answer && typeof data.answer === 'object'
        ? (data.answer as SdpPayload)
        : undefined,
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

// ---------- Profiles & Private User Info ----------
const inFlightEnsures = new Map<string, Promise<PublicProfile>>();

async function waitForInFlightEnsure(uid: string): Promise<void> {
  const pending = inFlightEnsures.get(uid);
  if (pending) {
    try {
      await pending;
    } catch {
      // Allow caller to handle or recreate the doc cleanly
    }
  }
}

export async function ensureUserProfile(user: User): Promise<PublicProfile> {
  const existing = inFlightEnsures.get(user.uid);
  if (existing) return existing;

  const task = (async (): Promise<PublicProfile> => {
    const path = `profiles/${user.uid}`;
    try {
      const profileRef = doc(db, 'profiles', user.uid);
      const privateRef = doc(db, 'users', user.uid, 'private', 'info');

      const [snap, privSnap] = await Promise.all([getDoc(profileRef), getDoc(privateRef)]);

      const rawName =
        (user.displayName || '').trim() ||
        (user.email?.split('@')[0] || '').trim() ||
        'Conect User';
      const cleanName = clip(rawName, LIMITS.displayName) || 'Conect User';
      const safeAvatar =
        user.photoURL && user.photoURL.length <= LIMITS.mediaUrl ? user.photoURL : '';

      const writes: Promise<void>[] = [];

      const profileData = snap.exists()
        ? mapProfile(snap.data() as Record<string, unknown>, user.uid)
        : null;

      if (!snap.exists()) {
        writes.push(
          setDoc(profileRef, {
            uid: user.uid,
            displayName: cleanName,
            displayNameLower: cleanName.toLowerCase(),
            avatarUrl: safeAvatar,
            discoverable: true,
            isOnline: true,
            lastSeenAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }

      if (!privSnap.exists()) {
        writes.push(
          setDoc(privateRef, {
            ownerId: user.uid,
            email: clip(user.email || '', LIMITS.email),
            updatedAt: serverTimestamp(),
          })
        );
      }

      if (writes.length > 0) {
        await Promise.all(writes);
      }

      if (profileData) {
        return profileData;
      }

      const now = Date.now();
      return {
        uid: user.uid,
        displayName: cleanName,
        displayNameLower: cleanName.toLowerCase(),
        avatarUrl: safeAvatar,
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
        isOnline: true,
        lastSeenAtMs: now,
        createdAtMs: now,
        updatedAtMs: now,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  })();

  inFlightEnsures.set(user.uid, task);
  try {
    return await task;
  } finally {
    if (inFlightEnsures.get(user.uid) === task) {
      inFlightEnsures.delete(user.uid);
    }
  }
}

export async function getPrivateUserInfo(uid: string): Promise<PrivateUserInfo | null> {
  const path = `users/${uid}/private/info`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    return {
      ownerId: uid,
      email: typeof d.email === 'string' ? d.email : '',
      phone: typeof d.phone === 'string' ? d.phone : '',
      birthday: typeof d.birthday === 'string' ? d.birthday : '',
      relationship: typeof d.relationship === 'string' ? d.relationship : '',
      family: typeof d.family === 'string' ? d.family : '',
      gender: typeof d.gender === 'string' ? d.gender : '',
      languages: typeof d.languages === 'string' ? d.languages : '',
      mediaKit: typeof d.mediaKit === 'string' ? d.mediaKit : '',
      updatedAtMs: tsToMs(d.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updatePublicProfile(
  uid: string,
  patch: Partial<
    Pick<
      PublicProfile,
      | 'displayName'
      | 'avatarUrl'
      | 'coverUrl'
      | 'bio'
      | 'pinned'
      | 'category'
      | 'pageType'
      | 'city'
      | 'hometown'
      | 'work'
      | 'school'
      | 'university'
      | 'hobbies'
      | 'music'
      | 'tv'
      | 'films'
      | 'games'
      | 'sports'
      | 'places'
      | 'links'
      | 'groups'
      | 'offers'
      | 'socialLinks'
    >
  >
): Promise<void> {
  const path = `profiles/${uid}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.displayName !== undefined) {
    const name = clip(patch.displayName.trim() || 'Conect User', LIMITS.displayName);
    clean.displayName = name;
    clean.displayNameLower = name.toLowerCase();
  }
  if (patch.avatarUrl !== undefined) clean.avatarUrl = clip(patch.avatarUrl, LIMITS.mediaUrl);
  if (patch.coverUrl !== undefined) clean.coverUrl = clip(patch.coverUrl, LIMITS.mediaUrl);
  if (patch.bio !== undefined) clean.bio = clip(patch.bio, LIMITS.bio);
  if (patch.pinned !== undefined) clean.pinned = clip(patch.pinned, LIMITS.pinned);
  if (patch.category !== undefined) clean.category = clip(patch.category, LIMITS.category);
  if (patch.pageType !== undefined) clean.pageType = patch.pageType;
  if (patch.city !== undefined) clean.city = clip(patch.city, LIMITS.city);
  if (patch.hometown !== undefined) clean.hometown = clip(patch.hometown, LIMITS.city);
  if (patch.work !== undefined) clean.work = clip(patch.work, LIMITS.work);
  if (patch.school !== undefined) clean.school = clip(patch.school, LIMITS.school);
  if (patch.university !== undefined) clean.university = clip(patch.university, LIMITS.school);
  if (patch.hobbies !== undefined) clean.hobbies = clip(patch.hobbies, LIMITS.shortField);
  if (patch.music !== undefined) clean.music = clip(patch.music, LIMITS.shortField);
  if (patch.tv !== undefined) clean.tv = clip(patch.tv, LIMITS.shortField);
  if (patch.films !== undefined) clean.films = clip(patch.films, LIMITS.shortField);
  if (patch.games !== undefined) clean.games = clip(patch.games, LIMITS.shortField);
  if (patch.sports !== undefined) clean.sports = clip(patch.sports, LIMITS.shortField);
  if (patch.places !== undefined) clean.places = clip(patch.places, LIMITS.shortField);
  if (patch.links !== undefined) clean.links = clip(patch.links, LIMITS.links);
  if (patch.groups !== undefined) clean.groups = clip(patch.groups, LIMITS.shortField);
  if (patch.offers !== undefined) clean.offers = clip(patch.offers, LIMITS.links);
  if (patch.socialLinks !== undefined) clean.socialLinks = clip(patch.socialLinks, LIMITS.shortField);

  try {
    await waitForInFlightEnsure(uid);
    const profileRef = doc(db, 'profiles', uid);
    const snap = await getDoc(profileRef);
    if (!snap.exists()) {
      const u = auth.currentUser;
      const rawFallback =
        (u?.displayName || '').trim() ||
        (u?.email?.split('@')[0] || '').trim() ||
        'Conect User';
      const fallbackName = clip(rawFallback, LIMITS.displayName) || 'Conect User';
      const safeAvatar =
        u?.photoURL && u.photoURL.length <= LIMITS.mediaUrl ? u.photoURL : '';
      await setDoc(profileRef, {
        uid,
        displayName: fallbackName,
        displayNameLower: fallbackName.toLowerCase(),
        avatarUrl: safeAvatar,
        ...clean,
        discoverable: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, clean);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updatePrivateUserInfo(
  uid: string,
  patch: Partial<
    Pick<
      PrivateUserInfo,
      'email' | 'phone' | 'birthday' | 'relationship' | 'family' | 'gender' | 'languages' | 'mediaKit'
    >
  >
): Promise<void> {
  const path = `users/${uid}/private/info`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.email !== undefined) clean.email = clip(patch.email, LIMITS.email);
  if (patch.phone !== undefined) clean.phone = clip(patch.phone, LIMITS.phone);
  if (patch.birthday !== undefined) clean.birthday = clip(patch.birthday, LIMITS.birthday);
  if (patch.relationship !== undefined) clean.relationship = clip(patch.relationship, LIMITS.relationship);
  if (patch.family !== undefined) clean.family = clip(patch.family, LIMITS.family);
  if (patch.gender !== undefined) clean.gender = clip(patch.gender, LIMITS.gender);
  if (patch.languages !== undefined) clean.languages = clip(patch.languages, LIMITS.languages);
  if (patch.mediaKit !== undefined) clean.mediaKit = clip(patch.mediaKit, LIMITS.mediaKit);

  try {
    await waitForInFlightEnsure(uid);
    const privateRef = doc(db, 'users', uid, 'private', 'info');
    const snap = await getDoc(privateRef);
    if (!snap.exists()) {
      await setDoc(privateRef, {
        ownerId: uid,
        email: clip(auth.currentUser?.email || '', LIMITS.email),
        ...clean,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, clean);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserPresence(uid: string, isOnline: boolean): Promise<void> {
  if (!uid) return;
  try {
    await waitForInFlightEnsure(uid);
    if (!auth.currentUser || auth.currentUser.uid !== uid) return;
    await updateDoc(doc(db, 'profiles', uid), {
      isOnline,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient offline or sign-out presence write errors
  }
}

export function subscribeProfiles(cb: (profiles: PublicProfile[]) => void): Unsubscribe {
  const path = 'profiles';
  const q = query(collection(db, path), where('discoverable', '==', true), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapProfile(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => a.displayNameLower.localeCompare(b.displayNameLower));
      cb(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function fetchProfilesOnce(): Promise<PublicProfile[]> {
  const path = 'profiles';
  try {
    const q = query(collection(db, path), where('discoverable', '==', true), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapProfile(d.data() as Record<string, unknown>, d.id))
      .sort((a, b) => a.displayNameLower.localeCompare(b.displayNameLower));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ---------- Bookmarks ----------
export function subscribeBookmarks(uid: string, cb: (bookmarks: Bookmark[]) => void): Unsubscribe {
  const path = `users/${uid}/bookmarks`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          ownerId: uid,
          kind:
            data.kind === 'reel' ||
            data.kind === 'listing' ||
            data.kind === 'unfollow' ||
            data.kind === 'block'
              ? data.kind
              : 'post',
          targetId: String(data.targetId || ''),
          createdAtMs: tsToMs(data.createdAt),
        } as Bookmark;
      });
      cb(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function toggleBookmark(
  uid: string,
  kind: 'post' | 'reel' | 'listing' | 'unfollow' | 'block',
  targetId: string,
  isSaved: boolean
): Promise<void> {
  const bookmarkId = `${kind}_${targetId}`;
  const path = `users/${uid}/bookmarks/${bookmarkId}`;
  const ref = doc(db, 'users', uid, 'bookmarks', bookmarkId);
  try {
    if (isSaved) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        kind,
        targetId,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isSaved ? OperationType.DELETE : OperationType.CREATE, path);
  }
}

// ---------- Friendships ----------
function mapFriendshipDoc(data: Record<string, unknown>, id: string): Friendship {
  const parts = Array.isArray(data.participants) ? data.participants : ['', ''];
  return {
    id,
    participants: [String(parts[0] || ''), String(parts[1] || '')],
    requesterId: String(data.requesterId || ''),
    recipientId: String(data.recipientId || ''),
    status: data.status === 'accepted' ? 'accepted' : 'pending',
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

export function subscribeFriendships(uid: string, cb: (items: Friendship[]) => void): Unsubscribe {
  const path = 'friendships';
  const q = query(collection(db, path), where('participants', 'array-contains', uid), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      cb(snap.docs.map((d) => mapFriendshipDoc(d.data() as Record<string, unknown>, d.id)));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function fetchFriendshipsOnce(uid: string): Promise<Friendship[]> {
  const path = 'friendships';
  try {
    const q = query(collection(db, path), where('participants', 'array-contains', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapFriendshipDoc(d.data() as Record<string, unknown>, d.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function sendFriendRequest(myUid: string, targetUid: string): Promise<void> {
  const { id, participants } = makePairId(myUid, targetUid);
  const path = `friendships/${id}`;
  try {
    await setDoc(doc(db, 'friendships', id), {
      participants,
      requesterId: myUid,
      recipientId: targetUid,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    sendPushAlert({ targetUid, kind: 'friend_request' });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function acceptFriendRequest(pairId: string): Promise<void> {
  const path = `friendships/${pairId}`;
  try {
    await updateDoc(doc(db, 'friendships', pairId), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeFriendship(pairId: string): Promise<void> {
  const path = `friendships/${pairId}`;
  try {
    await deleteDoc(doc(db, 'friendships', pairId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- Posts, Stories, Highlights, and Reels ----------
export function subscribePosts(cb: (posts: CloudPost[]) => void): Unsubscribe {
  const path = 'posts';
  const q = query(collection(db, path), where('visibility', '==', 'public'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPost(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      cb(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function fetchPostsOnce(): Promise<CloudPost[]> {
  const path = 'posts';
  try {
    const q = query(collection(db, path), where('visibility', '==', 'public'), limit(120));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapPost(d.data() as Record<string, unknown>, d.id))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCloudPost(params: {
  author: PublicProfile;
  kind: PostKind;
  text: string;
  media: MediaEntry[];
  sharedFrom?: SharedFromRef;
}): Promise<string> {
  const postId = makeDocId('post');
  const path = `posts/${postId}`;
  try {
    await waitForInFlightEnsure(params.author.uid);
    const payload: Record<string, unknown> = {
      authorId: params.author.uid,
      authorName: clip(params.author.displayName, LIMITS.displayName),
      authorAvatar: clip(params.author.avatarUrl || '', LIMITS.mediaUrl),
      kind: params.kind,
      visibility: 'public',
      text: clip(params.text, LIMITS.postText),
      media: params.media.slice(0, LIMITS.mediaCount).map((m) => ({
        url: clip(m.url, LIMITS.mediaUrl),
        type: m.type,
        name: clip(m.name || 'media', LIMITS.mediaName),
      })),
      likesCount: 0,
      commentsCount: 0,
      sharesCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.sharedFrom) {
      payload.sharedFromPostId = clip(params.sharedFrom.postId, LIMITS.id);
      payload.sharedFromAuthorId = clip(params.sharedFrom.authorId, LIMITS.id);
      payload.sharedFromAuthorName = clip(params.sharedFrom.authorName, LIMITS.displayName);
      if (params.sharedFrom.authorAvatar) {
        payload.sharedFromAuthorAvatar = clip(params.sharedFrom.authorAvatar, LIMITS.mediaUrl);
      }
    }
    await setDoc(doc(db, 'posts', postId), payload);
    return postId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteCloudPost(postId: string): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await deleteDoc(doc(db, 'posts', postId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function isPostLikedByUser(postId: string, uid: string): Promise<boolean> {
  const path = `posts/${postId}/likes/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'posts', postId, 'likes', uid));
    return snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function togglePostLike(
  postId: string,
  uid: string,
  currentlyLiked: boolean
): Promise<void> {
  const path = `posts/${postId}/likes/${uid}`;
  try {
    const batch = writeBatch(db);
    const likeRef = doc(db, 'posts', postId, 'likes', uid);
    const postRef = doc(db, 'posts', postId);
    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.update(postRef, {
        likesCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(likeRef, {
        userId: uid,
        createdAt: serverTimestamp(),
      });
      batch.update(postRef, {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribePostComments(
  postId: string,
  cb: (comments: CloudComment[]) => void
): Unsubscribe {
  const path = `posts/${postId}/comments`;
  const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const list: CloudComment[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          authorId: String(data.authorId || ''),
          authorName: String(data.authorName || 'User'),
          authorAvatar: typeof data.authorAvatar === 'string' ? data.authorAvatar : '',
          text: String(data.text || ''),
          parentId: typeof data.parentId === 'string' && data.parentId ? data.parentId : undefined,
          replyToAuthorId:
            typeof data.replyToAuthorId === 'string' && data.replyToAuthorId
              ? data.replyToAuthorId
              : undefined,
          replyToAuthorName:
            typeof data.replyToAuthorName === 'string' && data.replyToAuthorName
              ? data.replyToAuthorName
              : undefined,
          likesCount: typeof data.likesCount === 'number' && data.likesCount >= 0 ? data.likesCount : 0,
          createdAtMs: tsToMs(data.createdAt),
        };
      });
      cb(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function addPostComment(
  postId: string,
  author: PublicProfile,
  text: string,
  replyTo?: CommentReplyTarget | null
): Promise<void> {
  const commentId = makeDocId('cmt');
  const path = `posts/${postId}/comments/${commentId}`;
  try {
    const batch = writeBatch(db);
    const payload: Record<string, unknown> = {
      authorId: author.uid,
      authorName: clip(author.displayName, LIMITS.displayName),
      authorAvatar: clip(author.avatarUrl || '', LIMITS.mediaUrl),
      text: clip(text.trim(), LIMITS.commentText),
      likesCount: 0,
      createdAt: serverTimestamp(),
    };
    if (replyTo && replyTo.parentId) {
      payload.parentId = clip(replyTo.parentId, LIMITS.id);
      if (replyTo.replyToAuthorId) {
        payload.replyToAuthorId = clip(replyTo.replyToAuthorId, LIMITS.id);
      }
      if (replyTo.replyToAuthorName) {
        payload.replyToAuthorName = clip(replyTo.replyToAuthorName, LIMITS.displayName);
      }
    }
    batch.set(doc(db, 'posts', postId, 'comments', commentId), payload);
    batch.update(doc(db, 'posts', postId), {
      commentsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function isCommentLikedByUser(
  postId: string,
  commentId: string,
  uid: string
): Promise<boolean> {
  const path = `posts/${postId}/comments/${commentId}/likes/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'posts', postId, 'comments', commentId, 'likes', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function toggleCommentLike(
  postId: string,
  commentId: string,
  uid: string,
  currentlyLiked: boolean
): Promise<void> {
  const path = `posts/${postId}/comments/${commentId}/likes/${uid}`;
  try {
    const batch = writeBatch(db);
    const likeRef = doc(db, 'posts', postId, 'comments', commentId, 'likes', uid);
    const commentRef = doc(db, 'posts', postId, 'comments', commentId);
    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.update(commentRef, {
        likesCount: increment(-1),
      });
    } else {
      batch.set(likeRef, {
        userId: uid,
        createdAt: serverTimestamp(),
      });
      batch.update(commentRef, {
        likesCount: increment(1),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function incrementPostShare(postId: string): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await updateDoc(doc(db, 'posts', postId), {
      sharesCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------- Shared Marketplace Listings ----------
export function subscribeListings(cb: (listings: CloudListing[]) => void): Unsubscribe {
  const path = 'listings';
  const q = query(collection(db, path), where('visibility', '==', 'public'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapListing(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      cb(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function fetchListingsOnce(): Promise<CloudListing[]> {
  const path = 'listings';
  try {
    const q = query(collection(db, path), where('visibility', '==', 'public'), limit(120));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapListing(d.data() as Record<string, unknown>, d.id))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCloudListing(params: {
  seller: PublicProfile;
  title: string;
  price: number;
  category: string;
  town: string;
  about: string;
  photoUrl: string;
}): Promise<string> {
  const id = makeDocId('item');
  const path = `listings/${id}`;
  try {
    await setDoc(doc(db, 'listings', id), {
      sellerId: params.seller.uid,
      sellerName: clip(params.seller.displayName, LIMITS.displayName),
      sellerAvatar: clip(params.seller.avatarUrl || '', LIMITS.mediaUrl),
      title: clip(params.title.trim(), LIMITS.listingTitle),
      price: Math.min(LIMITS.listingMaxPrice, Math.max(0, Math.round(params.price * 100) / 100)),
      category: clip(params.category.trim(), LIMITS.listingCategory),
      town: clip(params.town.trim(), LIMITS.listingTown),
      about: clip(params.about.trim(), LIMITS.listingAbout),
      photoUrl: clip(params.photoUrl || '', LIMITS.mediaUrl),
      sold: false,
      visibility: 'public',
      clicksCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleListingSold(listingId: string, sold: boolean): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    await updateDoc(doc(db, 'listings', listingId), {
      sold,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function incrementListingClick(listingId: string): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    await updateDoc(doc(db, 'listings', listingId), {
      clicksCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudListing(listingId: string): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    await deleteDoc(doc(db, 'listings', listingId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- Private 1-on-1 Chat ----------
function mapConversationDoc(data: Record<string, unknown>, id: string): Conversation {
  const parts = Array.isArray(data.participants) ? data.participants : ['', ''];
  return {
    id,
    participants: [String(parts[0] || ''), String(parts[1] || '')] as [string, string],
    lastMessage: String(data.lastMessage || ''),
    lastSenderId: String(data.lastSenderId || ''),
    lastMessageAtMs: tsToMs(data.lastMessageAt),
    deliveredAt0Ms: optTsToMs(data.deliveredAt0),
    deliveredAt1Ms: optTsToMs(data.deliveredAt1),
    readAt0Ms: optTsToMs(data.readAt0),
    readAt1Ms: optTsToMs(data.readAt1),
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

export function subscribeConversations(
  uid: string,
  cb: (conversations: Conversation[]) => void
): Unsubscribe {
  const path = 'conversations';
  const q = query(collection(db, path), where('participants', 'array-contains', uid), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapConversationDoc(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
      cb(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function fetchConversationsOnce(uid: string): Promise<Conversation[]> {
  const path = 'conversations';
  try {
    const q = query(collection(db, path), where('participants', 'array-contains', uid), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapConversationDoc(d.data() as Record<string, unknown>, d.id))
      .sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function markConversationReceipt(
  conversationId: string,
  participants: [string, string],
  myUid: string,
  options: { delivered?: boolean; read?: boolean }
): Promise<void> {
  if (!conversationId || !myUid || (!options.delivered && !options.read)) return;
  const slot = participants[0] === myUid ? '0' : participants[1] === myUid ? '1' : '';
  if (!slot) return;
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (options.delivered) patch[`deliveredAt${slot}`] = serverTimestamp();
  if (options.read) patch[`readAt${slot}`] = serverTimestamp();
  try {
    await updateDoc(doc(db, 'conversations', conversationId), patch);
  } catch {
    // Ignore transient offline receipt write errors
  }
}

function mapMessageDoc(data: Record<string, unknown>, id: string): CloudMessage {
  const deletedRaw = Array.isArray(data.deletedFor) ? data.deletedFor : undefined;
  return {
    id,
    senderId: String(data.senderId || ''),
    text: String(data.text || ''),
    mediaUrl: typeof data.mediaUrl === 'string' && data.mediaUrl ? data.mediaUrl : undefined,
    mediaType: data.mediaType === 'image' || data.mediaType === 'video' ? data.mediaType : undefined,
    replyToId: typeof data.replyToId === 'string' ? data.replyToId : undefined,
    replyToSenderName:
      typeof data.replyToSenderName === 'string' ? data.replyToSenderName : undefined,
    replyToText: typeof data.replyToText === 'string' ? data.replyToText : undefined,
    deletedFor: deletedRaw
      ? deletedRaw.filter((u): u is string => typeof u === 'string' && u.length > 0)
      : undefined,
    deletedForEveryone: Boolean(data.deletedForEveryone),
    createdAtMs: tsToMs(data.createdAt),
  };
}

export function subscribeMessages(
  conversationId: string,
  cb: (messages: CloudMessage[]) => void
): Unsubscribe {
  const path = `conversations/${conversationId}/messages`;
  const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      cb(snap.docs.map((d) => mapMessageDoc(d.data() as Record<string, unknown>, d.id)));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function fetchMessagesOnce(conversationId: string): Promise<CloudMessage[]> {
  const path = `conversations/${conversationId}/messages`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapMessageDoc(d.data() as Record<string, unknown>, d.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function sendChatMessage(
  myUid: string,
  peerUid: string,
  text: string,
  conversationExists = false,
  replyTo?: MessageReplyRef | null,
  media?: { url: string; type: 'image' | 'video' } | null
): Promise<string> {
  const rawText =
    text.trim() || (media ? (media.type === 'video' ? 'Shared a video' : 'Shared a photo') : '');
  const cleanText = clip(rawText, LIMITS.messageText);
  if (!cleanText) return '';
  const { id: convId, participants } = makePairId(myUid, peerUid);
  const convRef = doc(db, 'conversations', convId);
  const msgId = makeDocId('msg');
  const msgRef = doc(db, 'conversations', convId, 'messages', msgId);
  try {
    const batch = writeBatch(db);
    if (conversationExists) {
      batch.update(convRef, {
        lastMessage: cleanText,
        lastSenderId: myUid,
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(convRef, {
        participants,
        lastMessage: cleanText,
        lastSenderId: myUid,
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const msgPayload: Record<string, unknown> = {
      senderId: myUid,
      text: cleanText,
      createdAt: serverTimestamp(),
    };
    if (media && media.url) {
      msgPayload.mediaUrl = clip(media.url, LIMITS.mediaUrl);
      msgPayload.mediaType = media.type;
    }
    if (replyTo && replyTo.id) {
      msgPayload.replyToId = clip(replyTo.id, LIMITS.id);
      msgPayload.replyToSenderName = clip(replyTo.senderName, LIMITS.displayName);
      msgPayload.replyToText = clip(replyTo.text, LIMITS.replyPreview);
    }
    batch.set(msgRef, msgPayload);
    await batch.commit();
    sendPushAlert({ targetUid: peerUid, kind: 'message', preview: cleanText });
    return convId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${convId}`);
  }
}

export async function sendPostToFriendMessage(
  myUid: string,
  peerUid: string,
  text: string,
  media?: { url: string; type: 'image' | 'video' } | null
): Promise<string> {
  const { id: convId } = makePairId(myUid, peerUid);
  let exists = false;
  try {
    const snap = await getDoc(doc(db, 'conversations', convId));
    exists = snap.exists();
  } catch {
    exists = false;
  }
  return sendChatMessage(myUid, peerUid, text, exists, null, media);
}

export async function deleteChatMessageForMe(
  conversationId: string,
  messageId: string,
  existingDeletedFor: string[] | undefined,
  myUid: string
): Promise<void> {
  const path = `conversations/${conversationId}/messages/${messageId}`;
  const nextDeletedFor = Array.from(new Set([...(existingDeletedFor || []), myUid])).slice(0, 2);
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      deletedFor: nextDeletedFor,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteChatMessageForEveryone(
  conversationId: string,
  messageId: string
): Promise<void> {
  const path = `conversations/${conversationId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      text: 'This message was deleted',
      deletedForEveryone: true,
      mediaUrl: deleteField(),
      mediaType: deleteField(),
      replyToId: deleteField(),
      replyToSenderName: deleteField(),
      replyToText: deleteField(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------- WebRTC Call Signaling ----------
export function subscribeCalls(uid: string, cb: (calls: CloudCall[]) => void): Unsubscribe {
  const path = 'calls';
  const q = query(collection(db, path), where('participants', 'array-contains', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapCall(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      cb(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function fetchCallsOnce(uid: string): Promise<CloudCall[]> {
  const path = 'calls';
  try {
    const q = query(collection(db, path), where('participants', 'array-contains', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapCall(d.data() as Record<string, unknown>, d.id))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCallSession(params: {
  caller: PublicProfile;
  callee: PublicProfile;
  video: boolean;
}): Promise<string> {
  const callId = makeDocId('call');
  const { participants } = makePairId(params.caller.uid, params.callee.uid);
  const path = `calls/${callId}`;
  try {
    await setDoc(doc(db, 'calls', callId), {
      participants,
      callerId: params.caller.uid,
      callerName: clip(params.caller.displayName, LIMITS.displayName),
      callerAvatar: clip(params.caller.avatarUrl || '', LIMITS.mediaUrl),
      calleeId: params.callee.uid,
      calleeName: clip(params.callee.displayName, LIMITS.displayName),
      calleeAvatar: clip(params.callee.avatarUrl || '', LIMITS.mediaUrl),
      video: params.video,
      status: 'ringing',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    sendPushAlert({
      targetUid: params.callee.uid,
      kind: 'call',
      video: params.video,
      callId,
    });
    return callId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function attachCallOffer(callId: string, offer: SdpPayload): Promise<void> {
  const path = `calls/${callId}`;
  try {
    await updateDoc(doc(db, 'calls', callId), {
      offer: { type: 'offer', sdp: clip(offer.sdp, LIMITS.sdp) },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function answerCallSession(callId: string, answer: SdpPayload): Promise<void> {
  const path = `calls/${callId}`;
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status: 'answered',
      answer: { type: 'answer', sdp: clip(answer.sdp, LIMITS.sdp) },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCallStatus(
  callId: string,
  status: 'declined' | 'ended'
): Promise<void> {
  const path = `calls/${callId}`;
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Call may already be ended/declined (terminal state locked in rules)
  }
}

export async function sendIceCandidate(
  callId: string,
  senderId: string,
  candidate: RTCIceCandidateInit
): Promise<void> {
  if (!candidate.candidate) return;
  const candId = makeDocId('ice');
  const path = `calls/${callId}/candidates/${candId}`;
  try {
    const payload: Record<string, unknown> = {
      senderId,
      candidate: clip(candidate.candidate, LIMITS.candidate),
      createdAt: serverTimestamp(),
    };
    if (typeof candidate.sdpMid === 'string') {
      payload.sdpMid = clip(candidate.sdpMid, 100);
    }
    if (typeof candidate.sdpMLineIndex === 'number') {
      payload.sdpMLineIndex = Math.round(candidate.sdpMLineIndex);
    }
    await setDoc(doc(db, 'calls', callId, 'candidates', candId), payload);
  } catch {
    // Ignore late ICE candidates after call ends
  }
}

export function subscribeCallDoc(callId: string, cb: (call: CloudCall | null) => void): Unsubscribe {
  const path = `calls/${callId}`;
  return onSnapshot(
    doc(db, 'calls', callId),
    (snap) => {
      if (!snap.exists()) {
        cb(null);
        return;
      }
      cb(mapCall(snap.data() as Record<string, unknown>, snap.id));
    },
    (err) => handleFirestoreError(err, OperationType.GET, path)
  );
}

export function subscribeIceCandidates(
  callId: string,
  cb: (cand: { id: string; senderId: string; init: RTCIceCandidateInit }) => void
): Unsubscribe {
  const path = `calls/${callId}/candidates`;
  const q = query(collection(db, path), limit(100));
  const seen = new Set<string>();
  return onSnapshot(
    q,
    (snap) => {
      snap.docChanges().forEach((change) => {
        if (change.type !== 'added' || seen.has(change.doc.id)) return;
        seen.add(change.doc.id);
        const d = change.doc.data() as Record<string, unknown>;
        cb({
          id: change.doc.id,
          senderId: String(d.senderId || ''),
          init: {
            candidate: String(d.candidate || ''),
            sdpMid: typeof d.sdpMid === 'string' ? d.sdpMid : undefined,
            sdpMLineIndex:
              typeof d.sdpMLineIndex === 'number' ? d.sdpMLineIndex : undefined,
          },
        });
      });
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

// ---------- Write-Only Reports ----------
export async function submitContentReport(
  reporterId: string,
  targetType: 'post' | 'reel' | 'story' | 'listing' | 'user',
  targetId: string,
  reason: string
): Promise<void> {
  const reportId = makeDocId('rpt');
  const path = `reports/${reportId}`;
  try {
    await setDoc(doc(db, 'reports', reportId), {
      reporterId,
      targetType,
      targetId,
      reason: clip(reason.trim() || 'User reported content', LIMITS.reportReason),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// ---------- Multi-Member Group Chats ----------
function mapGroupDoc(data: Record<string, unknown>, id: string): GroupChat {
  const membersRaw = Array.isArray(data.memberIds) ? data.memberIds : [];
  return {
    id,
    name: String(data.name || 'Group Chat'),
    description: typeof data.description === 'string' ? data.description : '',
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : '',
    statusText: typeof data.statusText === 'string' ? data.statusText : '',
    inviteOpen: typeof data.inviteOpen === 'boolean' ? data.inviteOpen : true,
    creatorId: String(data.creatorId || ''),
    memberIds: membersRaw.filter((u): u is string => typeof u === 'string' && u.length > 0),
    lastMessage: String(data.lastMessage || ''),
    lastSenderId: String(data.lastSenderId || ''),
    lastSenderName: String(data.lastSenderName || 'Member'),
    lastMessageAtMs: tsToMs(data.lastMessageAt),
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

function mapGroupMessageDoc(data: Record<string, unknown>, id: string): GroupMessage {
  const deletedRaw = Array.isArray(data.deletedFor) ? data.deletedFor : undefined;
  return {
    id,
    senderId: String(data.senderId || ''),
    senderName: String(data.senderName || 'Conect User'),
    senderAvatar: typeof data.senderAvatar === 'string' ? data.senderAvatar : '',
    text: String(data.text || ''),
    mediaUrl: typeof data.mediaUrl === 'string' && data.mediaUrl ? data.mediaUrl : undefined,
    mediaType: data.mediaType === 'image' || data.mediaType === 'video' ? data.mediaType : undefined,
    replyToId: typeof data.replyToId === 'string' ? data.replyToId : undefined,
    replyToSenderName:
      typeof data.replyToSenderName === 'string' ? data.replyToSenderName : undefined,
    replyToText: typeof data.replyToText === 'string' ? data.replyToText : undefined,
    deletedFor: deletedRaw
      ? deletedRaw.filter((u): u is string => typeof u === 'string' && u.length > 0)
      : undefined,
    deletedForEveryone: Boolean(data.deletedForEveryone),
    createdAtMs: tsToMs(data.createdAt),
  };
}

export function subscribeGroups(uid: string, cb: (groups: GroupChat[]) => void): Unsubscribe {
  const path = 'groups';
  const q = query(collection(db, path), where('memberIds', 'array-contains', uid), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapGroupDoc(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
      cb(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function fetchGroupsOnce(uid: string): Promise<GroupChat[]> {
  const path = 'groups';
  try {
    const q = query(collection(db, path), where('memberIds', 'array-contains', uid), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGroupDoc(d.data() as Record<string, unknown>, d.id))
      .sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchGroupById(groupId: string): Promise<GroupChat | null> {
  const path = `groups/${groupId}`;
  try {
    const snap = await getDoc(doc(db, 'groups', groupId));
    if (!snap.exists()) return null;
    return mapGroupDoc(snap.data() as Record<string, unknown>, snap.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createGroupChat(params: {
  creator: PublicProfile;
  name: string;
  description?: string;
  avatarUrl?: string;
  statusText?: string;
  memberIds: string[];
}): Promise<string> {
  const groupId = makeDocId('grp');
  const path = `groups/${groupId}`;
  const cleanName = clip(params.name.trim(), LIMITS.groupName);
  if (!cleanName) throw new Error('Group name is required.');

  const uniqueMembers = Array.from(
    new Set([params.creator.uid, ...params.memberIds.filter((id) => Boolean(id))])
  ).slice(0, LIMITS.groupMaxMembers);

  const creatorName = clip(params.creator.displayName, LIMITS.displayName) || 'Conect User';
  try {
    await waitForInFlightEnsure(params.creator.uid);
    await setDoc(doc(db, 'groups', groupId), {
      name: cleanName,
      description: clip((params.description || '').trim(), LIMITS.groupDescription),
      avatarUrl: clip(params.avatarUrl || '', LIMITS.mediaUrl),
      statusText: clip((params.statusText || '').trim(), LIMITS.groupStatus),
      inviteOpen: true,
      creatorId: params.creator.uid,
      memberIds: uniqueMembers,
      lastMessage: `Created "${cleanName}"`,
      lastSenderId: params.creator.uid,
      lastSenderName: creatorName,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return groupId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeGroupMessages(
  groupId: string,
  cb: (messages: GroupMessage[]) => void
): Unsubscribe {
  const path = `groups/${groupId}/messages`;
  const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      cb(snap.docs.map((d) => mapGroupMessageDoc(d.data() as Record<string, unknown>, d.id)));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function fetchGroupMessagesOnce(groupId: string): Promise<GroupMessage[]> {
  const path = `groups/${groupId}/messages`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapGroupMessageDoc(d.data() as Record<string, unknown>, d.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function sendGroupMessage(
  groupId: string,
  sender: PublicProfile,
  text: string,
  replyTo?: MessageReplyRef | null,
  media?: { url: string; type: 'image' | 'video' } | null
): Promise<void> {
  const rawText = text.trim() || (media ? (media.type === 'video' ? 'Shared a video' : 'Shared a photo') : '');
  const cleanText = clip(rawText, LIMITS.messageText);
  if (!cleanText) return;
  const senderName = clip(sender.displayName, LIMITS.displayName) || 'Conect User';
  const groupRef = doc(db, 'groups', groupId);
  const msgId = makeDocId('gmsg');
  const msgRef = doc(db, 'groups', groupId, 'messages', msgId);
  try {
    const batch = writeBatch(db);
    batch.update(groupRef, {
      lastMessage: cleanText,
      lastSenderId: sender.uid,
      lastSenderName: senderName,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const msgPayload: Record<string, unknown> = {
      senderId: sender.uid,
      senderName,
      senderAvatar: clip(sender.avatarUrl || '', LIMITS.mediaUrl),
      text: cleanText,
      createdAt: serverTimestamp(),
    };
    if (media && media.url) {
      msgPayload.mediaUrl = clip(media.url, LIMITS.mediaUrl);
      msgPayload.mediaType = media.type;
    }
    if (replyTo && replyTo.id) {
      msgPayload.replyToId = clip(replyTo.id, LIMITS.id);
      msgPayload.replyToSenderName = clip(replyTo.senderName, LIMITS.displayName);
      msgPayload.replyToText = clip(replyTo.text, LIMITS.replyPreview);
    }
    batch.set(msgRef, msgPayload);
    await batch.commit();
    sendPushAlert({ kind: 'group_message', groupId, preview: cleanText });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `groups/${groupId}`);
  }
}

export async function deleteGroupMessageForMe(
  groupId: string,
  messageId: string,
  existingDeletedFor: string[] | undefined,
  myUid: string
): Promise<void> {
  const path = `groups/${groupId}/messages/${messageId}`;
  const nextDeletedFor = Array.from(new Set([...(existingDeletedFor || []), myUid])).slice(
    0,
    LIMITS.groupMaxMembers
  );
  try {
    await updateDoc(doc(db, 'groups', groupId, 'messages', messageId), {
      deletedFor: nextDeletedFor,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteGroupMessageForEveryone(
  groupId: string,
  messageId: string
): Promise<void> {
  const path = `groups/${groupId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'groups', groupId, 'messages', messageId), {
      text: 'This message was deleted',
      deletedForEveryone: true,
      mediaUrl: deleteField(),
      mediaType: deleteField(),
      replyToId: deleteField(),
      replyToSenderName: deleteField(),
      replyToText: deleteField(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function addGroupMembers(
  groupId: string,
  existingMemberIds: string[],
  uidsToAdd: string[]
): Promise<void> {
  const path = `groups/${groupId}`;
  const merged = Array.from(new Set([...existingMemberIds, ...uidsToAdd])).slice(
    0,
    LIMITS.groupMaxMembers
  );
  if (merged.length === existingMemberIds.length) return;
  try {
    await updateDoc(doc(db, 'groups', groupId), {
      memberIds: merged,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function joinGroupByInvite(
  groupId: string,
  existingMemberIds: string[],
  myUid: string
): Promise<void> {
  const path = `groups/${groupId}`;
  if (existingMemberIds.includes(myUid)) return;
  if (existingMemberIds.length >= LIMITS.groupMaxMembers) {
    throw new Error('This group has reached the maximum member limit.');
  }
  try {
    await updateDoc(doc(db, 'groups', groupId), {
      memberIds: [...existingMemberIds, myUid],
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateGroupMemberMeta(
  groupId: string,
  patch: { avatarUrl?: string; statusText?: string }
): Promise<void> {
  const path = `groups/${groupId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.avatarUrl !== undefined) {
    payload.avatarUrl = clip(patch.avatarUrl, LIMITS.mediaUrl);
  }
  if (patch.statusText !== undefined) {
    payload.statusText = clip(patch.statusText.trim(), LIMITS.groupStatus);
  }
  try {
    await updateDoc(doc(db, 'groups', groupId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateGroupInfo(
  groupId: string,
  patch: {
    name?: string;
    description?: string;
    avatarUrl?: string;
    statusText?: string;
    inviteOpen?: boolean;
    memberIds?: string[];
  }
): Promise<void> {
  const path = `groups/${groupId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.name !== undefined) {
    const cleanName = clip(patch.name.trim(), LIMITS.groupName);
    if (!cleanName) return;
    payload.name = cleanName;
  }
  if (patch.description !== undefined) {
    payload.description = clip(patch.description.trim(), LIMITS.groupDescription);
  }
  if (patch.avatarUrl !== undefined) {
    payload.avatarUrl = clip(patch.avatarUrl, LIMITS.mediaUrl);
  }
  if (patch.statusText !== undefined) {
    payload.statusText = clip(patch.statusText.trim(), LIMITS.groupStatus);
  }
  if (patch.inviteOpen !== undefined) {
    payload.inviteOpen = patch.inviteOpen;
  }
  if (patch.memberIds !== undefined) {
    payload.memberIds = Array.from(new Set(patch.memberIds)).slice(0, LIMITS.groupMaxMembers);
  }
  try {
    await updateDoc(doc(db, 'groups', groupId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function leaveGroupChat(
  groupId: string,
  existingMemberIds: string[],
  uid: string
): Promise<void> {
  const path = `groups/${groupId}`;
  const nextMembers = existingMemberIds.filter((id) => id !== uid);
  if (nextMembers.length === existingMemberIds.length || nextMembers.length === 0) return;
  try {
    await updateDoc(doc(db, 'groups', groupId), {
      memberIds: nextMembers,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteGroupChat(groupId: string): Promise<void> {
  const path = `groups/${groupId}`;
  try {
    await deleteDoc(doc(db, 'groups', groupId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
