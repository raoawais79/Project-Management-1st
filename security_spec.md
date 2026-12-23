# BaseGrid Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}` can only be read, listed, created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == userId` and `resource.data.ownerId == request.auth.uid` (or `uid == userId`).
2. **PII Isolation**: User email addresses are stored exclusively inside `/users/{userId}/private/profile`, never inside `/users/{userId}`.
3. **Master Gate Integrity**: Tables cannot exist without an existing parent base owned by `request.auth.uid`. Records cannot exist without an existing parent base and table owned by `request.auth.uid`. Project Suite documents cannot exist without an existing parent base owned by `request.auth.uid`.
4. **Immutability & Temporal Integrity**: `ownerId`, `uid`, `baseId`, `tableId`, and `createdAt` cannot change after creation. `createdAt` and `updatedAt` must match `request.time`.
5. **Bounded Payloads**: Every string, map, and list has an explicit upper bound matching `firebase-blueprint.json`. Document IDs must match `^[a-zA-Z0-9_\-]+$` (1–128 chars).

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: `PERMISSION_DENIED`)
1. **Cross-User Base Read**: User B calls `get(/users/userA/bases/base_1)`.
2. **Cross-User Record Write**: User B calls `set(/users/userA/bases/base_1/tables/tbl_1/records/rec_1, ...)`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` creates a base.
4. **Shadow Ghost Field on Create**: User A creates a base with extra key `isAdmin: true`.
5. **Shadow Ghost Field on Update**: User A updates a base adding `planTier: "enterprise"`.
6. **Owner Spoofing on Create**: User A creates `/users/userA/bases/b1` with `ownerId: "userB"`.
7. **Owner Mutation on Update**: User A updates `/users/userA/bases/b1` changing `ownerId` to `"userB"`.
8. **ID Poisoning**: User A creates `/users/userA/bases/` with a 300-character ID or spaces/symbols.
9. **Client Timestamp Forgery**: User A creates a record with `createdAt: Timestamp(2020-01-01)`.
10. **Orphaned Record Creation**: User A creates a record referencing a non-existent parent table.
11. **Value Poisoning**: User A updates `name` on a base to a boolean or a 5,000-character string.
12. **Blanket List Without Owner Constraint**: Any user queries `/users/{userA}/bases` when `userA != request.auth.uid`.
