// Constants mirrored verbatim from firebase-blueprint.json & firestore.rules
export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export const LIMITS = {
  id: 128,
  displayName: 80,
  mediaUrl: 350000,
  mediaName: 200,
  mediaCount: 10,
  postText: 5000,
  commentText: 1000,
  messageText: 2000,
  listingTitle: 120,
  listingCategory: 60,
  listingTown: 100,
  listingAbout: 2000,
  listingMaxPrice: 10000000,
  bio: 500,
  pinned: 500,
  category: 80,
  city: 100,
  work: 500,
  school: 300,
  shortField: 300,
  links: 500,
  email: 200,
  phone: 40,
  birthday: 20,
  relationship: 50,
  family: 500,
  gender: 40,
  languages: 200,
  mediaKit: 500,
  reportReason: 500,
  sdp: 20000,
  candidate: 2000,
  groupName: 80,
  groupDescription: 300,
  groupStatus: 200,
  groupMaxMembers: 50,
  replyPreview: 300,
} as const;

export function clip(value: string | undefined, max: number): string {
  if (!value) return '';
  return value.length > max ? value.slice(0, max) : value;
}

export function isValidId(id: string): boolean {
  return id.length >= 1 && id.length <= LIMITS.id && ID_PATTERN.test(id);
}

export function makePairId(uidA: string, uidB: string): { id: string; participants: [string, string] } {
  const sorted: [string, string] = uidA < uidB ? [uidA, uidB] : [uidB, uidA];
  return { id: `${sorted[0]}_${sorted[1]}`, participants: sorted };
}

export function makeDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${rand}`.slice(0, 64);
}
