import { doc, getDoc, runTransaction, serverTimestamp, Timestamp } from 'firebase/firestore';
import { auth, db, handleFirestoreError, isTransientFirestoreError, OperationType } from '../firebase';

export interface StreakDateBlock {
  current: number;
  best: number;
  lastActiveDate?: string;
  lastStudyDate?: string;
}

export interface StreakCountBlock {
  current: number;
  best: number;
}

export interface UserStreaksPayload {
  daily: { current: number; best: number; lastActiveDate: string };
  study: { current: number; best: number; lastStudyDate: string };
  question: StreakCountBlock;
  correctAnswer: StreakCountBlock;
  freezesAvailable: number;
  lastFreezeUsedDate: string;
  unlockedMilestones: string[];
  rewards: string[];
}

const YMD_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

const CANONICAL_STREAK_KEYS = new Set([
  'ownerId',
  'daily',
  'study',
  'question',
  'correctAnswer',
  'freezesAvailable',
  'lastFreezeUsedDate',
  'unlockedMilestones',
  'rewards',
  'createdAt',
  'updatedAt',
]);

// Serialize concurrent streak writes per user so rapid STEM_STREAK_SYNC events never race on createdAt
const inFlightStreakSaves = new Map<string, Promise<void>>();

function clampInt(val: unknown, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  const clamped = Math.min(max, Math.max(min, Math.trunc(num)));
  return Object.is(clamped, -0) ? 0 : clamped;
}

function safeYmd(val: unknown): string {
  return typeof val === 'string' && YMD_RE.test(val) ? val : '';
}

function isValidOptionalYmd(val: unknown): boolean {
  return val === null || (typeof val === 'string' && (val.length === 0 || YMD_RE.test(val)));
}

export function extractFirestoreTimestamp(val: unknown): Timestamp | null {
  if (val instanceof Timestamp) return val;
  if (val && typeof val === 'object') {
    const rec = val as { seconds?: unknown; nanoseconds?: unknown };
    if (
      typeof rec.seconds === 'number' &&
      Number.isInteger(rec.seconds) &&
      typeof rec.nanoseconds === 'number' &&
      Number.isInteger(rec.nanoseconds)
    ) {
      return new Timestamp(rec.seconds, rec.nanoseconds);
    }
  }
  return null;
}

function isValidCanonicalDateBlock(
  val: unknown,
  dateKey: 'lastActiveDate' | 'lastStudyDate',
): boolean {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const rec = val as Record<string, unknown>;
  const keys = Object.keys(rec);
  if (keys.length !== 3 || !keys.includes('current') || !keys.includes('best') || !keys.includes(dateKey)) {
    return false;
  }
  if (
    typeof rec.current !== 'number' ||
    !Number.isInteger(rec.current) ||
    rec.current < 0 ||
    rec.current > 10000
  ) {
    return false;
  }
  if (
    typeof rec.best !== 'number' ||
    !Number.isInteger(rec.best) ||
    rec.best < rec.current ||
    rec.best > 10000
  ) {
    return false;
  }
  return isValidOptionalYmd(rec[dateKey]);
}

function isValidCanonicalSessionBlock(val: unknown): boolean {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const rec = val as Record<string, unknown>;
  const keys = Object.keys(rec);
  if (keys.length !== 2 || !keys.includes('current') || !keys.includes('best')) {
    return false;
  }
  if (
    typeof rec.current !== 'number' ||
    !Number.isInteger(rec.current) ||
    rec.current < 0 ||
    rec.current > 100000
  ) {
    return false;
  }
  if (
    typeof rec.best !== 'number' ||
    !Number.isInteger(rec.best) ||
    rec.best < rec.current ||
    rec.best > 100000
  ) {
    return false;
  }
  return true;
}

/**
 * Strictly mirrors `isValidUserStreaks(data, userId)` in `firestore.rules`.
 * Ensures legacy or partially malformed documents always take the atomic `tx.set`
 * self-migration path instead of a partial `tx.update`.
 */
export function isCanonicalStreakDoc(data: Record<string, unknown> | null, uid: string): boolean {
  if (!data) return false;
  if (data.ownerId !== uid) return false;
  if (!(data.createdAt instanceof Timestamp) || !(data.updatedAt instanceof Timestamp)) {
    return false;
  }
  if (!Object.keys(data).every((k) => CANONICAL_STREAK_KEYS.has(k))) return false;
  if (!isValidCanonicalDateBlock(data.daily, 'lastActiveDate')) return false;
  if (!isValidCanonicalDateBlock(data.study, 'lastStudyDate')) return false;
  if (!isValidCanonicalSessionBlock(data.question)) return false;
  if (!isValidCanonicalSessionBlock(data.correctAnswer)) return false;
  if (
    typeof data.freezesAvailable !== 'number' ||
    !Number.isInteger(data.freezesAvailable) ||
    data.freezesAvailable < 0 ||
    data.freezesAvailable > 50
  ) {
    return false;
  }
  if ('lastFreezeUsedDate' in data && !isValidOptionalYmd(data.lastFreezeUsedDate)) {
    return false;
  }
  if (
    !Array.isArray(data.unlockedMilestones) ||
    data.unlockedMilestones.length > 60 ||
    (data.unlockedMilestones.length > 0 &&
      (typeof data.unlockedMilestones[0] !== 'string' || data.unlockedMilestones[0].length > 64))
  ) {
    return false;
  }
  if (
    !Array.isArray(data.rewards) ||
    data.rewards.length > 60 ||
    (data.rewards.length > 0 &&
      (typeof data.rewards[0] !== 'string' || data.rewards[0].length > 80))
  ) {
    return false;
  }
  return true;
}

export function sanitizeStreakPayload(raw: unknown): UserStreaksPayload {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const dailyObj = (obj.daily && typeof obj.daily === 'object' ? obj.daily : {}) as Record<string, unknown>;
  const studyObj = (obj.study && typeof obj.study === 'object' ? obj.study : {}) as Record<string, unknown>;
  const qObj = (obj.question && typeof obj.question === 'object' ? obj.question : {}) as Record<string, unknown>;
  const cObj = (obj.correctAnswer && typeof obj.correctAnswer === 'object' ? obj.correctAnswer : {}) as Record<string, unknown>;

  const dailyCurrent = clampInt(dailyObj.current, 0, 10000);
  const dailyBest = Math.max(dailyCurrent, clampInt(dailyObj.best, 0, 10000));
  const studyCurrent = clampInt(studyObj.current, 0, 10000);
  const studyBest = Math.max(studyCurrent, clampInt(studyObj.best, 0, 10000));
  const qCurrent = clampInt(qObj.current, 0, 100000);
  const qBest = Math.max(qCurrent, clampInt(qObj.best, 0, 100000));
  const cCurrent = clampInt(cObj.current, 0, 100000);
  const cBest = Math.max(cCurrent, clampInt(cObj.best, 0, 100000));

  const unlockedMilestones = Array.isArray(obj.unlockedMilestones)
    ? Array.from(
        new Set(
          obj.unlockedMilestones.filter(
            (id): id is string => typeof id === 'string' && id.trim().length > 0 && id.length <= 64,
          ),
        ),
      ).slice(0, 60)
    : [];

  const rewards = Array.isArray(obj.rewards)
    ? Array.from(
        new Set(
          obj.rewards.filter(
            (r): r is string => typeof r === 'string' && r.trim().length > 0 && r.length <= 80,
          ),
        ),
      ).slice(0, 60)
    : [];

  return {
    daily: { current: dailyCurrent, best: dailyBest, lastActiveDate: safeYmd(dailyObj.lastActiveDate) },
    study: { current: studyCurrent, best: studyBest, lastStudyDate: safeYmd(studyObj.lastStudyDate) },
    question: { current: qCurrent, best: qBest },
    correctAnswer: { current: cCurrent, best: cBest },
    freezesAvailable: clampInt(obj.freezesAvailable, 0, 50),
    lastFreezeUsedDate: safeYmd(obj.lastFreezeUsedDate),
    unlockedMilestones,
    rewards,
  };
}

/**
 * Load persisted streak state from Cloud Firestore (`users/{uid}/streaks/state`).
 * Returns null if no remote document exists yet or client is offline.
 */
export async function loadUserStreaksFromFirestore(uid: string): Promise<UserStreaksPayload | null> {
  const path = `users/${uid}/streaks/state`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'streaks', 'state'));
    if (!snap.exists()) return null;
    return sanitizeStreakPayload(snap.data());
  } catch (error) {
    if (isTransientFirestoreError(error)) return null;
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Atomically save sanitized streak state to Cloud Firestore (`users/{uid}/streaks/state`).
 * Uses a serialized Firestore transaction so concurrent syncs never race on `createdAt`
 * and legacy streak documents migrate cleanly into the strict schema.
 */
export async function saveUserStreaksToFirestore(uid: string, rawState: unknown): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== uid || !currentUser.emailVerified) {
    return;
  }

  const path = `users/${uid}/streaks/state`;
  const clean = sanitizeStreakPayload(rawState);
  const ref = doc(db, 'users', uid, 'streaks', 'state');
  const userRef = doc(db, 'users', uid);

  const previous = inFlightStreakSaves.get(uid) ?? Promise.resolve();
  const nextOp = previous
    .catch(() => undefined)
    .then(async () => {
      if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) {
        return;
      }
      try {
        await runTransaction(db, async (tx) => {
          const [userSnap, existingSnap] = await Promise.all([tx.get(userRef), tx.get(ref)]);
          // Master-gate invariant: skip gracefully if parent user profile has not been provisioned yet
          if (!userSnap.exists()) {
            return;
          }

          const existingData = existingSnap.exists()
            ? (existingSnap.data() as Record<string, unknown>)
            : null;
          const canonical = isCanonicalStreakDoc(existingData, uid);
          const existingCreatedAt =
            existingData?.createdAt instanceof Timestamp ? existingData.createdAt : null;

          if (!existingSnap.exists() || !canonical) {
            tx.set(ref, {
              ownerId: uid,
              daily: clean.daily,
              study: clean.study,
              question: clean.question,
              correctAnswer: clean.correctAnswer,
              freezesAvailable: clean.freezesAvailable,
              lastFreezeUsedDate: clean.lastFreezeUsedDate,
              unlockedMilestones: clean.unlockedMilestones,
              rewards: clean.rewards,
              createdAt: existingCreatedAt ?? serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.update(ref, {
              daily: clean.daily,
              study: clean.study,
              question: clean.question,
              correctAnswer: clean.correctAnswer,
              freezesAvailable: clean.freezesAvailable,
              lastFreezeUsedDate: clean.lastFreezeUsedDate,
              unlockedMilestones: clean.unlockedMilestones,
              rewards: clean.rewards,
              updatedAt: serverTimestamp(),
            });
          }
        });
      } catch (error) {
        if (isTransientFirestoreError(error)) return;
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    });

  inFlightStreakSaves.set(uid, nextOp);
  try {
    await nextOp;
  } finally {
    if (inFlightStreakSaves.get(uid) === nextOp) {
      inFlightStreakSaves.delete(uid);
    }
  }
}
