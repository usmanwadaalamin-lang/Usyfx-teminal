# Usy FX Academy Security Specification

## 1. Data Invariants
1. **Identity & Privilege Lock**: Regular users creating `users/{uid}` must have `uid == request.auth.uid`, `role == 'student'`, `isVIP == false`, and `walletBalance == 0`. Users can never self-promote (`role`), grant themselves VIP (`isVIP`), or alter `walletBalance` from the client.
2. **PII Isolation**: User email and phone reside strictly in `users/{uid}/private/{docId}` and are readable/writable only by the owning user or an admin.
3. **Leaderboard Integrity**: `leaderboard/{entryId}` is read-only for students (`published == true`) and writable exclusively by verified admins.
4. **Community Chat Authorship**: `community_messages/{messageId}` requires `authorUid == request.auth.uid`, `published == true`, bounded text length (`<= 1000`), and server timestamp (`createdAt == request.time`). Only the author or an admin may delete a message; messages cannot be forged as another user.
5. **Demo Trade Journal Integrity**: `demo_trades/{tradeId}` belongs strictly to `userId == request.auth.uid`. Students may only create `'open'` trades and transition an `'open'` trade to `'closed'` without mutating immutable trade entry fields (`userId`, `symbol`, `side`, `lotSize`, `entryPrice`, `createdAt`).
6. **Admin Catalog Protection**: `courses`, `signals`, and `academy_spots` can only be created, updated, or deleted by users whose `users/{uid}.role == 'admin'` (or bootstrapped admin `usmanwadaalamin@gmail.com`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation**: Creating `/users/u1` with `{ role: "admin", isVIP: false, walletBalance: 0 }` -> `PERMISSION_DENIED`.
2. **Self-VIP Injection**: Updating `/users/u1` with `{ isVIP: true }` as a student -> `PERMISSION_DENIED`.
3. **Client Wallet Inflation**: Updating `/users/u1` with `{ walletBalance: 500000 }` as a student -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Creating `/users/u1` with extra undocumented field `{ shadowFlag: true }` -> `PERMISSION_DENIED`.
5. **Cross-User PII Read**: Reading `/users/u2/private/pii` while signed in as `u1` -> `PERMISSION_DENIED`.
6. **Leaderboard Forgery**: Creating/updating `/leaderboard/u1` with `{ equityUsd: 999999, profitPct: 999 }` as a student -> `PERMISSION_DENIED`.
7. **Chat Impersonation**: Creating `/community_messages/m1` with `authorUid: "otherUser"` -> `PERMISSION_DENIED`.
8. **Timestamp Spoofing**: Creating `/community_messages/m1` with backdated `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
9. **Resource Exhaustion ID**: Writing `/community_messages/<200-char-invalid-id>` -> `PERMISSION_DENIED`.
10. **Closed Trade Tampering**: Updating a `'closed'` `/demo_trades/t1` to increase `pnlUsd` -> `PERMISSION_DENIED`.
11. **Course Catalog Poisoning**: Creating `/courses/c1` while signed in as a `'student'` -> `PERMISSION_DENIED`.
12. **Signal Manipulation**: Updating `/signals/s1` status to `'tp_hit'` as a `'student'` -> `PERMISSION_DENIED`.
