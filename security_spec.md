# Security Specification — THE LAST BELL: Campus Nightmare

## Data Invariants
1. Private user profiles (`/users/{userId}`) contain PII (`email`) and consent flags; only the owning authenticated user or verified owner/admin may read or write them.
2. Public profiles (`/publicProfiles/{userId}`) never contain email addresses, phone numbers, or selfie image blobs. Only the owner can write their profile, and classmates can read only profiles where `isPublic == true`.
3. Match records (`/matches/{matchId}`) are immutable once created and belong strictly to `ownerUid == request.auth.uid`. List queries require `resource.data.ownerUid == request.auth.uid`.
4. Lobby metadata (`/lobbies/{roomCode}`) can only be created or updated by `hostUid == request.auth.uid` and transitions strictly out of `waiting` / `in_progress` to terminal `closed` (no updates after `closed` except admin).
5. Leaderboard entries (`/leaderboard/{userId}`) contain zero PII and can only be updated by their owning user (`uid == request.auth.uid`).
6. Admin role markers (`/admins/{userId}`) cannot be created, updated, or deleted by client SDKs.

## Dirty Dozen Adversarial Payloads
1. Cross-user PII read on `/users/victimUid` by attacker.
2. Self-assigning `isAdmin: true` ghost field on `/users/attackerUid` create.
3. Spoofed `ownerUid` on `/matches/m1` pointing to another player.
4. Client-supplied fake timestamp `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
5. Oversized `displayName` (> 40 chars) or junk ID poisoning (> 128 chars).
6. Unbounded `achievements` array (> 16 items) or non-string first element.
7. Invalid hex color injection on `skinTone` / `outfitColor`.
8. Unverified email attempting to claim admin privileges matching the owner email.
9. Shadow field injection (`xpBonus: 99999`) on `/leaderboard/{uid}` update.
10. Updating a terminal `status: "closed"` lobby document.
11. Unscoped `list` query on `/matches` returning other players' match history.
12. Attempting to modify `/admins/{uid}` directly from a client.
