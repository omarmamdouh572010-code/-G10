# Firestore Security Specification (Phase 0 — Payload-First Security TDD)

## 1. Data Invariants
1. **Strict PII Isolation (`/users/{userId}`)**: A user profile contains PII (`email`). Only the authenticated owner (`request.auth.uid == userId`) may `get`, `create`, `update`, or `delete` their own profile. Collection-level `list` is permanently denied (`if false`) so no user can enumerate or scrape other accounts.
2. **Verified Email on Writes**: All client writes (`create`, `update`, `delete`) require `request.auth != null && request.auth.token.email_verified == true`.
3. **Master Gate (`/users/{userId}/notes/{noteId}`)**: A study note cannot be created or mutated unless its parent profile `/users/{userId}` exists (`exists(...)`) and belongs to `request.auth.uid == userId`.
4. **Identity & Temporal Integrity**: `uid` / `ownerId` must equal `request.auth.uid` and match the path variable `userId`. `createdAt` and `updatedAt` must equal `request.time` on creation, `createdAt` is immutable on updates, and `updatedAt` must equal `request.time` on updates.
5. **Terminal State Locking (`StudyNote.status`)**: Once a study note reaches `status == 'completed'`, it cannot be further edited (only deleted or viewed).
6. **Zero Shadow Fields & Bounded Sizes**: Every `create` verifies `hasAll` + `hasOnly` and every `update` uses named action branches with `affectedKeys().hasOnly(...)` wrapped by `isValidUserProfile` / `isValidStudyNote`. All strings enforce exact blueprint `minLength` / `maxLength` and regex patterns (`isValidId`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Read (`GET /users/uid_a`)**: `auth = null` attempting to read a profile.
2. **Cross-User PII Leak (`GET /users/uid_b`)**: `auth = uid_a` attempting to read `uid_b`'s email/profile.
3. **Collection Enumeration (`LIST /users`)**: `auth = uid_a` listing `/users`.
4. **Unverified Email Write (`CREATE /users/uid_a`)**: `auth = { uid: 'uid_a', email_verified: false }` creating profile.
5. **Identity Spoofing (`CREATE /users/uid_a`)**: Payload sets `uid: "uid_b"` while authenticated as `uid_a`.
6. **Shadow Field Injection (`CREATE /users/uid_a`)**: Payload includes extra ghost field `"role": "admin"` or `"isVerified": true`.
7. **ID Poisoning (`CREATE /users/bad..id$%200chars`)**: Document ID violates `^[a-zA-Z0-9_\-]+$` or exceeds 128 chars.
8. **Timestamp Forgery (`CREATE /users/uid_a`)**: Payload supplies a backdated client timestamp for `createdAt != request.time`.
9. **Immutable Field Tampering (`UPDATE /users/uid_a`)**: Payload attempts to alter `uid`, `email`, `provider`, or `createdAt`.
10. **Orphaned Note Write (`CREATE /users/uid_a/notes/note_1`)**: Parent `/users/uid_a` does not exist yet (Master Gate failure).
11. **Value Poisoning on Update (`UPDATE /users/uid_a/notes/note_1`)**: Payload updates whitelisted `title` with a 500-char string (exceeds `maxLength: 120`) or boolean.
12. **Terminal State Mutation (`UPDATE /users/uid_a/notes/note_1`)**: Existing note has `status: "completed"` and payload attempts to reopen or modify `content`.
