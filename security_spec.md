# STEMate Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict PII Isolation (`users/{userId}` vs `leaderboard/{userId}`)**:
   - `users/{userId}` contains private PII (`email`) and is readable/writable ONLY by `request.auth.uid == userId`. Collection listing on `/users` is permanently disabled (`allow list: if false`).
   - `leaderboard/{userId}` is a public mirror strictly forbidden from containing `email` or unapproved fields (`hasOnly`). Readable by authenticated users, writable ONLY by `request.auth.uid == userId` with verified email and strict type/range checks.
2. **Non-Negative Gamification & Valid Rank Titles**:
   - `xp` must be `int` in `[0, 10000000]`.
   - `eloRating` must be `int` in `[0, 100000]`.
   - `streak` must be `int` in `[0, 10000]`.
   - `rankTitle` must be one of the 7 official Chess × STEM titles (`Lab Pawn`, `Vector Knight`, `Quantum Bishop`, `Circuit Rook`, `Capstone Queen`, `Grandmaster of LOs`, `STEMate Grandmaster`).
3. **Owner-Scoped Progress, Quiz History & Bookmarks**:
   - `progress/{userId}/subjects/{subjectId}`, `quiz_history/{userId}/attempts/{attemptId}`, and `bookmarks/{userId}/questions/{questionId}` are readable, listable, and writable ONLY by `request.auth.uid == userId` with `ownerId == request.auth.uid`.
   - `quiz_history/{userId}/attempts/{attemptId}` is immutable after creation (`allow update: if false`).
4. **Master-Gated Subcollections & Terminal State Locking**:
   - `users/{userId}/notes`, `tasks`, `study_plans`, and `streaks` require parent `exists(/databases/$(database)/documents/users/$(userId))`, enforce `request.time` timestamps, and lock completed notes/tasks against post-completion edits.
5. **Key-Addressed AI Question Cache (`ai_question_cache/{hash}`)**:
   - Readable by any authenticated user via single-document `get` (`allow list: if false` prevents bulk enumeration).
   - Writable only by verified users with an existing `/users/{uid}` profile, strict `hash` path-to-field matching, bounded `questions` list (`1..20` maps), server `request.time` timestamps, and creator-only updates/deletes (`existing().createdBy == request.auth.uid`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **PII Leak Attempt**: User B executes `get` or `list` on `/users/{userA}` -> DENIED (`isOwner` + `allow list: if false`).
2. **Leaderboard PII Injection**: User A writes `{ email: "leak@stem.edu.eg", ... }` into `/leaderboard/{userA}` -> DENIED (`hasOnly` rejects `email`).
3. **Negative XP / Elo Tampering**: User A writes `{ xp: -500, eloRating: -100 }` into `/users/{userA}` or `/leaderboard/{userA}` -> DENIED (`>= 0`).
4. **Fake Rank Title Injection**: User A writes `{ rankTitle: "Supreme God" }` into `/leaderboard/{userA}` -> DENIED (enum allowlist check).
5. **Cross-User Leaderboard Overwrite**: User B writes to `/leaderboard/{userA}` -> DENIED (`isOwner(userId)`).
6. **Shadow Field Injection ("Ghost Field")**: User A updates `/users/{userA}` with `{ isAdmin: true, role: "admin" }` -> DENIED (`hasOnly` + `affectedKeys().hasOnly`).
7. **Unverified Email Write Spoofing**: User with `email_verified == false` attempts to create `/bookmarks/{uid}/questions/q1` or `/ai_question_cache/{hash}` -> DENIED (`isVerifiedUser()`).
8. **Malformed Resource ID Poisoning**: Client writes to `/bookmarks/{uid}/questions/../../admin` or 500-char doc ID -> DENIED (`isValidId`).
9. **Quiz History Tampering**: User A attempts to `update` an existing `/quiz_history/{uid}/attempts/{attemptId}` to inflate `score` -> DENIED (`allow update: if false`).
10. **Cross-User Progress/Bookmark Read**: User B executes `list` on `/progress/{userA}/subjects` or `/bookmarks/{userA}/questions` -> DENIED (`isOwner(userId) && resource.data.ownerId == request.auth.uid`).
11. **Backdated Timestamp Spoofing**: Client supplies a client-fabricated `createdAt` instead of `serverTimestamp()` (`request.time`) -> DENIED (`incoming().createdAt == request.time`).
12. **Array / Cache Poisoning & Bulk Scrape**: Client lists `/ai_question_cache`, submits 500 `completedLOs` or 100 cached questions, or overwrites another user's cache entry -> DENIED (`allow list: if false`, bounded `.size()` checks, and `existing().createdBy == request.auth.uid`).
