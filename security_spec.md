# Conect Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. **Default Deny**: Any path not explicitly matched is denied for all reads and writes.
2. **PII Isolation**: `email`, `phone`, `birthday`, `relationship`, `family`, `gender`, `languages`, and `mediaKit` live strictly under `/users/{uid}/private/info` and are readable/writable only by `uid`. Public `/profiles/{uid}` never stores PII.
3. **Verified Writes**: All standard client writes require `request.auth != null && request.auth.token.email_verified == true`.
4. **Master Gate & Participants**: Private conversations (`/conversations/{id}/messages/*`) and WebRTC calls (`/calls/{id}/candidates/*`) verify the caller is in the parent document's 2-element `participants` array.
5. **Atomic Counters**: Liking a post creates/deletes `/posts/{postId}/likes/{uid}` atomically with `likesCount +/- 1` via `existsAfter()`. Commenting creates a comment atomically with `commentsCount + 1`. Sending a message writes the message atomically with updating parent conversation `lastMessage`, `lastSenderId`, `lastMessageAt`, and `updatedAt`.
6. **Terminal State Locking**: Once a call reaches `declined` or `ended`, no further updates are permitted.
7. **Server Timestamps**: All `createdAt` / `updatedAt` / `lastMessageAt` timestamps must equal `request.time`.
8. **Secure List Queries**: Every `allow list` explicitly gates on `resource.data` (`discoverable == true`, `visibility == 'public'`, or `request.auth.uid in resource.data.participants`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing (Post)**: User A tries to create `/posts/p1` with `authorId: "userB"`. → `PERMISSION_DENIED`.
2. **Shadow Field Injection (Profile)**: User A creates `/profiles/userA` with extra ghost field `isVerified: true`. → `PERMISSION_DENIED`.
3. **PII Theft (Private Info)**: User B tries to `get` `/users/userA/private/info`. → `PERMISSION_DENIED`.
4. **Unverified Email Write**: User with `email_verified: false` tries to create a listing. → `PERMISSION_DENIED`.
5. **Self-Accepting Friend Request**: Requester tries to update `/friendships/userA_userB` from `pending` to `accepted`. → `PERMISSION_DENIED`.
6. **Eavesdropping Chat Messages**: User C (not in `participants`) tries to list `/conversations/userA_userB/messages`. → `PERMISSION_DENIED`.
7. **ID Poisoning**: Creating `/posts/` with a 500-char or invalid-character ID (`"a b$c"`). → `PERMISSION_DENIED`.
8. **Orphaned Like Counter Fraud**: User A increments `likesCount` on `/posts/p1` by `+5` or without creating `/posts/p1/likes/userA`. → `PERMISSION_DENIED`.
9. **Spoofed Timestamp**: Creating a post with `createdAt` set to a past client timestamp. → `PERMISSION_DENIED`.
10. **Terminal Call Resurrection**: Updating a call whose `status` is already `'ended'` back to `'ringing'`. → `PERMISSION_DENIED`.
11. **Marketplace Price Tampering**: Non-seller tries to change `price` or `sold` on `/listings/l1`. → `PERMISSION_DENIED`.
12. **Reading Moderation Reports**: Regular user tries to `list` or `get` `/reports`. → `PERMISSION_DENIED`.
