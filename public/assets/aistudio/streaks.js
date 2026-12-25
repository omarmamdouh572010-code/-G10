/**
 * ============================================================================
 * STEM G10 — Modular Gamification Streak System (streaks.js)
 * ============================================================================
 * Supports:
 *  - 4 independent streaks: Daily, Study, Question, Correct Answer
 *  - Local-timezone YYYY-MM-DD calendar math (DST-safe, zero UTC rollover bugs)
 *  - Automatic Streak Freeze protection for 1 missed calendar day
 *  - Duplicate-proof Milestones, Unlockable Badges, Freeze Tokens, & Combo Multipliers
 *  - Firebase v9+ Modular SDK persistence (users/{uid}/streaks/state) + localStorage fallback
 *  - Clean DOM renderers for Dashboard Streak Bar, Live Quiz Combo Counter, & Milestone Toast
 */

export const STREAK_STORAGE_KEY = 'stem_g10_streaks_v1';
export const STREAK_SYNC_MESSAGE_TYPE = 'STEM_STREAK_SYNC';
export const MAX_FREEZES = 50;
export const MAX_MILESTONES = 60;

// ── Milestone Tiers & Tangible Rewards ───────────────────────────────────────
export const STREAK_MILESTONES = Object.freeze([
  // Daily Streak milestones
  { id: 'daily_3', type: 'daily', threshold: 3, badge: '3-Day Spark', badgeAr: 'شرارة ٣ أيام', icon: 'flame', freezeBonus: 0, xpBonus: 30 },
  { id: 'daily_7', type: 'daily', threshold: 7, badge: '7-Day Scholar', badgeAr: 'مثابر ٧ أيام', icon: 'shield', freezeBonus: 1, xpBonus: 75 },
  { id: 'daily_14', type: 'daily', threshold: 14, badge: '14-Day Momentum', badgeAr: 'زخم ١٤ يوماً', icon: 'shield', freezeBonus: 1, xpBonus: 150 },
  { id: 'daily_30', type: 'daily', threshold: 30, badge: '30-Day Titan', badgeAr: 'عملاق ٣٠ يوماً', icon: 'crown', freezeBonus: 1, xpBonus: 300 },
  { id: 'daily_50', type: 'daily', threshold: 50, badge: '50-Day Vanguard', badgeAr: 'طليعة ٥٠ يوماً', icon: 'crown', freezeBonus: 1, xpBonus: 500 },
  { id: 'daily_100', type: 'daily', threshold: 100, badge: '100-Day Legend', badgeAr: 'أسطورة ١٠٠ يوم', icon: 'crown', freezeBonus: 2, xpBonus: 1000 },

  // Study Streak milestones
  { id: 'study_3', type: 'study', threshold: 3, badge: 'Study Starter', badgeAr: 'بداية المذاكرة', icon: 'book', freezeBonus: 0, xpBonus: 40 },
  { id: 'study_7', type: 'study', threshold: 7, badge: 'Focused Mind', badgeAr: 'عقل مركّز', icon: 'shield', freezeBonus: 1, xpBonus: 90 },
  { id: 'study_14', type: 'study', threshold: 14, badge: 'LO Architect', badgeAr: 'مهندس النواتج', icon: 'shield', freezeBonus: 1, xpBonus: 180 },
  { id: 'study_30', type: 'study', threshold: 30, badge: 'Deep Learner', badgeAr: 'متعلّم متعمّق', icon: 'crown', freezeBonus: 1, xpBonus: 350 },
  { id: 'study_50', type: 'study', threshold: 50, badge: 'STEM Scholar', badgeAr: 'باحث STEM', icon: 'crown', freezeBonus: 1, xpBonus: 550 },
  { id: 'study_100', type: 'study', threshold: 100, badge: 'Master Researcher', badgeAr: 'أستاذ البحث', icon: 'crown', freezeBonus: 2, xpBonus: 1100 },

  // Question Streak milestones (per-session consecutive answered)
  { id: 'question_5', type: 'question', threshold: 5, badge: '5-Q Momentum', badgeAr: 'انطلاقة ٥ أسئلة', icon: 'bolt', freezeBonus: 0, xpBonus: 20 },
  { id: 'question_10', type: 'question', threshold: 10, badge: '10-Q Sprinter', badgeAr: 'عدّاء ١٠ أسئلة', icon: 'bolt', freezeBonus: 0, xpBonus: 45 },
  { id: 'question_25', type: 'question', threshold: 25, badge: '25-Q Marathoner', badgeAr: 'ماراثون ٢٥ سؤالاً', icon: 'trophy', freezeBonus: 0, xpBonus: 100 },
  { id: 'question_50', type: 'question', threshold: 50, badge: '50-Q Iron Will', badgeAr: 'إرادة ٥٠ سؤالاً', icon: 'crown', freezeBonus: 1, xpBonus: 220 },

  // Correct Answer Streak milestones (combo multipliers)
  { id: 'correct_5', type: 'correctAnswer', threshold: 5, badge: '5x On Fire', badgeAr: 'سلسلة ٥ إجابات (1.5x)', icon: 'flame', freezeBonus: 0, xpBonus: 40, multiplier: 1.5 },
  { id: 'correct_10', type: 'correctAnswer', threshold: 10, badge: '10x Sharp Shooter', badgeAr: 'قنّاص ١٠ إجابات (2x)', icon: 'target', freezeBonus: 0, xpBonus: 90, multiplier: 2.0 },
  { id: 'correct_25', type: 'correctAnswer', threshold: 25, badge: '25x Unstoppable', badgeAr: 'لا يُقهَر ٢٥ إجابة (2.5x)', icon: 'trophy', freezeBonus: 1, xpBonus: 220, multiplier: 2.5 },
  { id: 'correct_50', type: 'correctAnswer', threshold: 50, badge: '50x Grandmaster', badgeAr: 'الأستاذ الأعظم ٥٠ إجابة (3x)', icon: 'crown', freezeBonus: 1, xpBonus: 500, multiplier: 3.0 },
]);

const MILESTONE_BY_ID = new Map(STREAK_MILESTONES.map((m) => [m.id, m]));

// ── Timezone-Safe Local Calendar Helpers ─────────────────────────────────────

/**
 * Format a Date as YYYY-MM-DD in the user's local timezone (DST-safe).
 */
export function getLocalDateString(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Validate strict YYYY-MM-DD calendar date format.
 */
export function isValidYmd(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * Compute exact integer calendar day difference (currYmd - prevYmd).
 * Uses UTC midnight of the local YYYY-MM-DD tuple so DST shifts never distort day counts.
 */
export function diffCalendarDays(prevYmd, currYmd) {
  if (!isValidYmd(prevYmd) || !isValidYmd(currYmd)) return null;
  const [py, pm, pd] = prevYmd.split('-').map(Number);
  const [cy, cm, cd] = currYmd.split('-').map(Number);
  const prevMs = Date.UTC(py, pm - 1, pd);
  const currMs = Date.UTC(cy, cm - 1, cd);
  return Math.round((currMs - prevMs) / 86_400_000);
}

/**
 * Return the YYYY-MM-DD string immediately preceding the given YYYY-MM-DD date.
 */
export function getPreviousCalendarDate(ymd) {
  if (!isValidYmd(ymd)) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  const py = dt.getUTCFullYear();
  const pm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const pd = String(dt.getUTCDate()).padStart(2, '0');
  return `${py}-${pm}-${pd}`;
}

// ── State Shape & Normalization ──────────────────────────────────────────────

/**
 * @returns {{
 *   daily: { current: number, best: number, lastActiveDate: string },
 *   study: { current: number, best: number, lastStudyDate: string },
 *   question: { current: number, best: number },
 *   correctAnswer: { current: number, best: number },
 *   freezesAvailable: number,
 *   lastFreezeUsedDate: string,
 *   unlockedMilestones: string[],
 *   rewards: string[],
 * }}
 */
export function createInitialStreakState() {
  return {
    daily: { current: 0, best: 0, lastActiveDate: '' },
    study: { current: 0, best: 0, lastStudyDate: '' },
    question: { current: 0, best: 0 },
    correctAnswer: { current: 0, best: 0 },
    freezesAvailable: 0,
    lastFreezeUsedDate: '',
    unlockedMilestones: /** @type {string[]} */ ([]),
    rewards: /** @type {string[]} */ ([]),
  };
}

function clampInt(val, min, max) {
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

export function sanitizeStreakState(raw) {
  const base = createInitialStreakState();
  if (!raw || typeof raw !== 'object') return base;

  const dailyCurrent = clampInt(raw.daily?.current, 0, 10000);
  const dailyBest = Math.max(dailyCurrent, clampInt(raw.daily?.best, 0, 10000));
  const lastActiveDate = isValidYmd(raw.daily?.lastActiveDate) ? raw.daily.lastActiveDate : '';

  const studyCurrent = clampInt(raw.study?.current, 0, 10000);
  const studyBest = Math.max(studyCurrent, clampInt(raw.study?.best, 0, 10000));
  const lastStudyDate = isValidYmd(raw.study?.lastStudyDate) ? raw.study.lastStudyDate : '';

  const qCurrent = clampInt(raw.question?.current, 0, 100000);
  const qBest = Math.max(qCurrent, clampInt(raw.question?.best, 0, 100000));

  const cCurrent = clampInt(raw.correctAnswer?.current, 0, 100000);
  const cBest = Math.max(cCurrent, clampInt(raw.correctAnswer?.best, 0, 100000));

  const freezesAvailable = clampInt(raw.freezesAvailable, 0, MAX_FREEZES);
  const lastFreezeUsedDate = isValidYmd(raw.lastFreezeUsedDate) ? raw.lastFreezeUsedDate : '';

  const unlockedMilestones = Array.isArray(raw.unlockedMilestones)
    ? Array.from(
        new Set(
          raw.unlockedMilestones
            .filter((id) => typeof id === 'string' && id.trim().length > 0 && id.length <= 64),
        ),
      ).slice(0, MAX_MILESTONES)
    : [];

  const rewards = Array.isArray(raw.rewards)
    ? Array.from(
        new Set(
          raw.rewards
            .filter((r) => typeof r === 'string' && r.trim().length > 0 && r.length <= 80),
        ),
      ).slice(0, MAX_MILESTONES)
    : [];

  return {
    daily: { current: dailyCurrent, best: dailyBest, lastActiveDate },
    study: { current: studyCurrent, best: studyBest, lastStudyDate },
    question: { current: qCurrent, best: qBest },
    correctAnswer: { current: cCurrent, best: cBest },
    freezesAvailable,
    lastFreezeUsedDate,
    unlockedMilestones,
    rewards,
  };
}

/**
 * Live combo multiplier based on active Correct Answer Streak.
 */
export function getComboMultiplier(correctCount) {
  const n = clampInt(correctCount, 0, 100000);
  if (n >= 50) return 3.0;
  if (n >= 25) return 2.5;
  if (n >= 10) return 2.0;
  if (n >= 5) return 1.5;
  return 1.0;
}

// ── Pure Transition Engine (100% deterministic & unit-testable) ──────────────

function detectAndApplyMilestones(state, type, currentCount) {
  const newlyUnlocked = [];
  for (const milestone of STREAK_MILESTONES) {
    if (milestone.type !== type) continue;
    if (currentCount < milestone.threshold) continue;
    if (state.unlockedMilestones.includes(milestone.id)) continue;

    if (state.unlockedMilestones.length < MAX_MILESTONES) {
      state.unlockedMilestones.push(milestone.id);
    }
    if (milestone.badge && !state.rewards.includes(milestone.badge) && state.rewards.length < MAX_MILESTONES) {
      state.rewards.push(milestone.badge);
    }
    if (milestone.freezeBonus > 0) {
      state.freezesAvailable = Math.min(MAX_FREEZES, state.freezesAvailable + milestone.freezeBonus);
    }
    newlyUnlocked.push(milestone);
  }
  return newlyUnlocked;
}

function advanceCalendarStreak(state, blockKey, dateKey, todayYmd) {
  const block = state[blockKey];
  const lastDate = block[dateKey];
  let freezeUsed = false;

  if (!lastDate) {
    block.current = 1;
    block[dateKey] = todayYmd;
  } else {
    const gap = diffCalendarDays(lastDate, todayYmd);
    if (gap === null || gap < 0) {
      // Clock skew guard: keep existing streak intact without regressing
      return { changed: false, freezeUsed: false, newMilestones: [] };
    }
    if (gap === 0) {
      // Already recorded today — ensure current is at least 1
      if (block.current === 0) {
        block.current = 1;
      } else {
        return { changed: false, freezeUsed: false, newMilestones: [] };
      }
    } else if (gap === 1) {
      // Consecutive calendar day!
      block.current += 1;
      block[dateKey] = todayYmd;
    } else if (gap === 2) {
      // Exactly 1 calendar day missed (yesterday) — check Streak Freeze!
      const missedDay = getPreviousCalendarDate(todayYmd);
      if (state.lastFreezeUsedDate === missedDay) {
        // Freeze already protected this exact missed calendar day
        block.current += 1;
        block[dateKey] = todayYmd;
        freezeUsed = true;
      } else if (state.freezesAvailable > 0) {
        state.freezesAvailable -= 1;
        state.lastFreezeUsedDate = missedDay;
        block.current += 1;
        block[dateKey] = todayYmd;
        freezeUsed = true;
      } else {
        block.current = 1;
        block[dateKey] = todayYmd;
      }
    } else {
      // Missed 2+ full calendar days -> reset streak to 1 for today
      block.current = 1;
      block[dateKey] = todayYmd;
    }
  }

  if (block.current > block.best) {
    block.best = block.current;
  }

  const newMilestones = detectAndApplyMilestones(state, blockKey, block.current);
  return { changed: true, freezeUsed, newMilestones };
}

/**
 * Pure state transition: Record a daily login or meaningful activity on `date`.
 * @param {any} prevState
 * @param {Date | string} [date]
 */
export function applyDailyActivity(prevState, date = new Date()) {
  const next = sanitizeStreakState(prevState);
  const todayYmd = typeof date === 'string' && isValidYmd(date) ? date : getLocalDateString(date);
  const res = advanceCalendarStreak(next, 'daily', 'lastActiveDate', todayYmd);
  return { state: next, ...res };
}

/**
 * Pure state transition: Record a completed study session on `date`.
 * Also ensures Daily Streak is credited for the same calendar day.
 * @param {any} prevState
 * @param {Date | string} [date]
 */
export function applyStudySession(prevState, date = new Date()) {
  const next = sanitizeStreakState(prevState);
  const todayYmd = typeof date === 'string' && isValidYmd(date) ? date : getLocalDateString(date);
  const dailyRes = advanceCalendarStreak(next, 'daily', 'lastActiveDate', todayYmd);
  const studyRes = advanceCalendarStreak(next, 'study', 'lastStudyDate', todayYmd);
  return {
    state: next,
    changed: dailyRes.changed || studyRes.changed,
    freezeUsed: dailyRes.freezeUsed || studyRes.freezeUsed,
    newMilestones: [...dailyRes.newMilestones, ...studyRes.newMilestones],
  };
}

/**
 * Pure state transition: Record an answered question (`isCorrect: boolean`).
 * Increments Question Streak; increments or resets Correct Answer Streak; credits Daily Streak.
 * @param {any} prevState
 * @param {boolean} isCorrect
 * @param {Date | string} [date]
 */
export function applyQuestionAnswered(prevState, isCorrect, date = new Date()) {
  const next = sanitizeStreakState(prevState);
  const todayYmd = typeof date === 'string' && isValidYmd(date) ? date : getLocalDateString(date);
  const dailyRes = advanceCalendarStreak(next, 'daily', 'lastActiveDate', todayYmd);

  next.question.current += 1;
  if (next.question.current > next.question.best) {
    next.question.best = next.question.current;
  }

  let streakBroken = false;
  if (isCorrect) {
    next.correctAnswer.current += 1;
    if (next.correctAnswer.current > next.correctAnswer.best) {
      next.correctAnswer.best = next.correctAnswer.current;
    }
  } else {
    streakBroken = next.correctAnswer.current > 0;
    next.correctAnswer.current = 0;
  }

  const qMilestones = detectAndApplyMilestones(next, 'question', next.question.current);
  const cMilestones = isCorrect
    ? detectAndApplyMilestones(next, 'correctAnswer', next.correctAnswer.current)
    : [];

  return {
    state: next,
    changed: true,
    freezeUsed: dailyRes.freezeUsed,
    streakBroken,
    multiplier: getComboMultiplier(next.correctAnswer.current),
    newMilestones: [...dailyRes.newMilestones, ...qMilestones, ...cMilestones],
  };
}

/**
 * Pure state transition: Reset active-session streaks (Question + Correct Answer)
 * when a quiz session starts fresh or is abandoned. Personal bests are preserved.
 */
export function applyResetSessionStreaks(prevState) {
  const next = sanitizeStreakState(prevState);
  const changed = next.question.current !== 0 || next.correctAnswer.current !== 0;
  next.question.current = 0;
  next.correctAnswer.current = 0;
  return { state: next, changed, newMilestones: [] };
}

/**
 * Compute effective display counts for date-based streaks without mutating storage,
 * accounting for missed days when no Streak Freeze is available.
 * @param {any} state
 * @param {Date | string} [date]
 */
export function getEffectiveStreakSnapshot(state, date = new Date()) {
  const safe = sanitizeStreakState(state);
  const todayYmd = typeof date === 'string' && isValidYmd(date) ? date : getLocalDateString(date);

  const computeEffective = (block, dateKey) => {
    if (!block[dateKey] || block.current === 0) return 0;
    const gap = diffCalendarDays(block[dateKey], todayYmd);
    if (gap === null || gap <= 1) return block.current;
    if (gap === 2 && (safe.freezesAvailable > 0 || safe.lastFreezeUsedDate === getPreviousCalendarDate(todayYmd))) {
      return block.current;
    }
    return 0;
  };

  return {
    ...safe,
    effectiveDaily: computeEffective(safe.daily, 'lastActiveDate'),
    effectiveStudy: computeEffective(safe.study, 'lastStudyDate'),
    multiplier: getComboMultiplier(safe.correctAnswer.current),
  };
}

/**
 * Merge local & remote Firestore streak records cleanly without losing progress.
 */
export function mergeStreakStates(localRaw, remoteRaw) {
  const a = sanitizeStreakState(localRaw);
  const b = sanitizeStreakState(remoteRaw);

  const pickDateBlock = (ba, bb, dateKey) => {
    const da = ba[dateKey] || '';
    const db = bb[dateKey] || '';
    const best = Math.max(ba.best, bb.best);
    if (da > db) return { current: ba.current, best, [dateKey]: da };
    if (db > da) return { current: bb.current, best, [dateKey]: db };
    return { current: Math.max(ba.current, bb.current), best, [dateKey]: da };
  };

  const unlockedMilestones = Array.from(
    new Set([...a.unlockedMilestones, ...b.unlockedMilestones]),
  ).slice(0, MAX_MILESTONES);

  const rewards = Array.from(new Set([...a.rewards, ...b.rewards])).slice(0, MAX_MILESTONES);

  return sanitizeStreakState({
    daily: pickDateBlock(a.daily, b.daily, 'lastActiveDate'),
    study: pickDateBlock(a.study, b.study, 'lastStudyDate'),
    question: {
      current: Math.max(a.question.current, b.question.current),
      best: Math.max(a.question.best, b.question.best),
    },
    correctAnswer: {
      current: Math.max(a.correctAnswer.current, b.correctAnswer.current),
      best: Math.max(a.correctAnswer.best, b.correctAnswer.best),
    },
    freezesAvailable: Math.max(a.freezesAvailable, b.freezesAvailable),
    lastFreezeUsedDate: a.lastFreezeUsedDate >= b.lastFreezeUsedDate ? a.lastFreezeUsedDate : b.lastFreezeUsedDate,
    unlockedMilestones,
    rewards,
  });
}

// ── Runtime Store, Firebase v9+ Persistence & Offline localStorage Fallback ───

let _state = createInitialStreakState();
let _firebaseAdapter = null;
let _lastAnswerEvent = null; // 'correct' | 'wrong' | null
let _toastQueue = [];
let _activeToastTimer = null;
const _listeners = new Set();

function loadFromLocalStorage() {
  if (typeof window === 'undefined' || !window.localStorage) return createInitialStreakState();
  try {
    const raw = window.localStorage.getItem(STREAK_STORAGE_KEY);
    return raw ? sanitizeStreakState(JSON.parse(raw)) : createInitialStreakState();
  } catch {
    return createInitialStreakState();
  }
}

function saveToLocalStorage(state) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore private browsing / quota issues
  }
}

function notifyParentFrame(state, eventMeta = {}) {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) return;
  try {
    window.parent.postMessage(
      {
        type: STREAK_SYNC_MESSAGE_TYPE,
        state,
        ...eventMeta,
      },
      window.location.origin,
    );
  } catch {
    // Ignore cross-origin frame restrictions
  }
}

async function persistToFirestore(state) {
  if (!_firebaseAdapter) return;
  const { auth, db, doc, getDoc, setDoc, serverTimestamp } = _firebaseAdapter;
  const user = auth?.currentUser;
  if (!user || !user.uid || !user.emailVerified || !db) return;

  const ref = doc(db, 'users', user.uid, 'streaks', 'state');
  try {
    const existingSnap = await getDoc(ref);
    const payload = {
      ownerId: user.uid,
      daily: state.daily,
      study: state.study,
      question: state.question,
      correctAnswer: state.correctAnswer,
      freezesAvailable: state.freezesAvailable,
      lastFreezeUsedDate: state.lastFreezeUsedDate || '',
      unlockedMilestones: state.unlockedMilestones,
      rewards: state.rewards,
      updatedAt: serverTimestamp(),
      ...(existingSnap.exists() ? {} : { createdAt: serverTimestamp() }),
    };
    await setDoc(ref, payload, { merge: true });
  } catch (err) {
    // Offline or rules fallback: localStorage remains source of truth until reconnect
    console.warn('[StemStreaks] Firestore sync deferred (offline/fallback):', err?.message || err);
  }
}

function emitUpdate(result) {
  saveToLocalStorage(_state);
  notifyParentFrame(_state, {
    newMilestones: result?.newMilestones || [],
    freezeUsed: Boolean(result?.freezeUsed),
  });
  void persistToFirestore(_state);

  _listeners.forEach((fn) => {
    try {
      fn(_state, result);
    } catch {
      // Ignore subscriber errors
    }
  });

  if (typeof document !== 'undefined') {
    refreshMountedWidgets();
    if (result?.freezeUsed) {
      enqueueCelebration({
        title: 'تم تفعيل درع حماية السلسلة!',
        subtitle: 'حافظ درع الحماية على سلسلتك بعد يوم غياب واحد.',
        badge: 'Streak Freeze',
        icon: 'shield',
        accent: 'freeze',
      });
    }
    if (Array.isArray(result?.newMilestones)) {
      result.newMilestones.forEach((m) => showMilestoneCelebration(m));
    }
  }
}

// Initialize from localStorage immediately on module load
_state = loadFromLocalStorage();

// ── Public Modular API & Hooks ───────────────────────────────────────────────

/**
 * Connect Firebase v9+ modular SDK functions for automatic Firestore persistence
 * under `users/{uid}/streaks/state`.
 */
export async function configureFirestore(adapter) {
  _firebaseAdapter = adapter;
  const { auth, db, doc, getDoc } = adapter || {};
  const user = auth?.currentUser;
  if (!user || !user.uid || !db) return _state;

  try {
    const ref = doc(db, 'users', user.uid, 'streaks', 'state');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      _state = mergeStreakStates(_state, snap.data());
      saveToLocalStorage(_state);
      refreshMountedWidgets();
    } else {
      await persistToFirestore(_state);
    }
  } catch (err) {
    console.warn('[StemStreaks] Failed to hydrate Firestore streaks, using localStorage:', err?.message || err);
  }
  return _state;
}

/**
 * Hydrate local state from an externally synced Firestore snapshot (e.g. parent frame).
 */
export function hydrateStreakState(remoteState) {
  if (!remoteState || typeof remoteState !== 'object') return _state;
  _state = mergeStreakStates(_state, remoteState);
  saveToLocalStorage(_state);
  refreshMountedWidgets();
  return _state;
}

export function getStreakState() {
  return sanitizeStreakState(_state);
}

export function subscribeStreaks(listener) {
  _listeners.add(listener);
  return () => _listeners.delete(listener);
}

/**
 * Hook 1: Record daily login or any meaningful activity on the user's local calendar day.
 */
export function recordDailyActivity(options = {}) {
  const result = applyDailyActivity(_state, options.date || new Date());
  _state = result.state;
  if (result.changed || options.forceSync) {
    emitUpdate(result);
  } else {
    refreshMountedWidgets();
  }
  return result;
}

/**
 * Hook 2: Record completion of a study session (LO review, video, checklist task, or study note).
 */
export function recordStudySession(options = {}) {
  const result = applyStudySession(_state, options.date || new Date());
  _state = result.state;
  if (result.changed || options.forceSync) {
    emitUpdate(result);
  } else {
    refreshMountedWidgets();
  }
  return result;
}

/**
 * Hook 3: Record an answered question during a quiz/exam session.
 */
export function recordQuestionAnswered(isCorrect, options = {}) {
  const result = applyQuestionAnswered(_state, Boolean(isCorrect), options.date || new Date());
  _state = result.state;
  _lastAnswerEvent = isCorrect ? 'correct' : 'wrong';
  emitUpdate(result);
  return result;
}

/**
 * Hook 4: Reset active session streaks (Question + Correct Answer) on start/abandonment.
 */
export function resetSessionStreaks() {
  const result = applyResetSessionStreaks(_state);
  _state = result.state;
  _lastAnswerEvent = null;
  if (result.changed) {
    emitUpdate(result);
  } else {
    refreshMountedWidgets();
  }
  return result;
}

/**
 * Clear all streak progress (used when the student explicitly resets progress in Profile).
 */
export function clearAllStreaks() {
  _state = createInitialStreakState();
  _lastAnswerEvent = null;
  saveToLocalStorage(_state);
  void persistToFirestore(_state);
  refreshMountedWidgets();
  return _state;
}

// ── UI Rendering Helpers (XSS-Safe, Theme-Matched) ───────────────────────────

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ICONS = {
  flame: `<svg class="streak-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
  book: `<svg class="streak-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"/></svg>`,
  bolt: `<svg class="streak-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  target: `<svg class="streak-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>`,
  shield: `<svg class="streak-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  trophy: `<svg class="streak-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`,
  crown: `<svg class="streak-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>`,
};

function isArLang() {
  try {
    if (typeof document !== 'undefined' && document.documentElement.lang) {
      return document.documentElement.lang === 'ar';
    }
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem('stemate_language_v1') === 'ar';
    }
  } catch {}
  return false;
}

/**
 * Build compact, responsive HTML for the Dashboard Streak Bar widget.
 */
export function buildDashboardStreakBarHtml(state = _state) {
  const snap = getEffectiveStreakSnapshot(state);
  const ar = isArLang();
  const unlockedBadges = snap.unlockedMilestones
    .map((id) => MILESTONE_BY_ID.get(id))
    .filter(Boolean)
    .slice(-4);

  return `
    <section class="streak-dashboard" aria-label="${ar ? 'سلاسل الاستمرارية' : 'Study Streaks'}">
      <div class="streak-dashboard__header">
        <div class="streak-dashboard__title-wrap">
          <span class="streak-dashboard__flame">${ICONS.flame}</span>
          <div>
            <h3 class="streak-dashboard__title">${ar ? 'سلاسل الاستمرارية' : 'Study Streaks'}</h3>
            <p class="streak-dashboard__subtitle">${
              ar
                ? 'حافظ على وتيرتك اليومية لفتح الأوسمة ومضاعفة النقاط'
                : 'Keep your daily momentum to unlock badges and XP multipliers'
            }</p>
          </div>
        </div>
        <div class="streak-dashboard__meta">
          <span class="streak-freeze-pill" title="${
            ar
              ? 'دروع تحمي سلسلتك تلقائياً عند غياب يوم واحد'
              : 'Shields automatically protect your streak if you miss one day'
          }">
            ${ICONS.shield}
            <span>${ar ? 'دروع الحماية' : 'Shields'}: <strong>${snap.freezesAvailable}</strong></span>
          </span>
          ${
            snap.multiplier > 1
              ? `<span class="streak-mult-pill">${ar ? `مضاعف نشط ${snap.multiplier}x` : `Active ${snap.multiplier}x XP`}</span>`
              : ''
          }
        </div>
      </div>

      <div class="streak-cards-grid">
        <div class="streak-card streak-card--daily">
          <div class="streak-card__top">
            <span class="streak-card__icon">${ICONS.flame}</span>
            <span class="streak-card__label">${ar ? 'السلسلة اليومية' : 'Daily Streak'}</span>
          </div>
          <div class="streak-card__value-row">
            <span class="streak-card__num">${snap.effectiveDaily}</span>
            <span class="streak-card__unit">${
              ar ? (snap.effectiveDaily === 1 ? 'يوم' : 'أيام') : snap.effectiveDaily === 1 ? 'day' : 'days'
            }</span>
          </div>
          <div class="streak-card__best">${ar ? 'أفضل رقم' : 'Best'}: ${snap.daily.best}</div>
        </div>

        <div class="streak-card streak-card--study">
          <div class="streak-card__top">
            <span class="streak-card__icon">${ICONS.book}</span>
            <span class="streak-card__label">${ar ? 'سلسلة المذاكرة' : 'Study Streak'}</span>
          </div>
          <div class="streak-card__value-row">
            <span class="streak-card__num">${snap.effectiveStudy}</span>
            <span class="streak-card__unit">${
              ar ? (snap.effectiveStudy === 1 ? 'يوم' : 'أيام') : snap.effectiveStudy === 1 ? 'day' : 'days'
            }</span>
          </div>
          <div class="streak-card__best">${ar ? 'أفضل رقم' : 'Best'}: ${snap.study.best}</div>
        </div>

        <div class="streak-card streak-card--question">
          <div class="streak-card__top">
            <span class="streak-card__icon">${ICONS.bolt}</span>
            <span class="streak-card__label">${ar ? 'تتابع الأسئلة' : 'Question Streak'}</span>
          </div>
          <div class="streak-card__value-row">
            <span class="streak-card__num">${snap.question.current}</span>
            <span class="streak-card__unit">${ar ? 'سؤال' : snap.question.current === 1 ? 'Q' : 'Qs'}</span>
          </div>
          <div class="streak-card__best">${ar ? 'أفضل رقم' : 'Best'}: ${snap.question.best}</div>
        </div>

        <div class="streak-card streak-card--correct">
          <div class="streak-card__top">
            <span class="streak-card__icon">${ICONS.target}</span>
            <span class="streak-card__label">${ar ? 'الإجابات الصحيحة' : 'Correct Streak'}</span>
          </div>
          <div class="streak-card__value-row">
            <span class="streak-card__num">${snap.correctAnswer.current}</span>
            <span class="streak-card__unit">${ar ? 'متتالية' : 'in a row'}</span>
          </div>
          <div class="streak-card__best">${ar ? 'أفضل سلسلة' : 'Best'}: ${snap.correctAnswer.best}</div>
        </div>
      </div>

      ${
        unlockedBadges.length > 0
          ? `<div class="streak-badges-strip" aria-label="${ar ? 'الأوسمة المفتوحة' : 'Unlocked Badges'}">
              <span class="streak-badges-strip__label">${ar ? 'أوسمتك:' : 'Badges:'}</span>
              ${unlockedBadges
                .map(
                  (m) => `
                <span class="streak-badge-chip">
                  ${ICONS[m.icon] || ICONS.trophy}
                  <span>${escapeHtml(ar ? (m.badgeAr || m.badge) : m.badge)}</span>
                </span>
              `,
                )
                .join('')}
            </div>`
          : ''
      }
    </section>
  `;
}

/**
 * Build animated HTML for the Live Quiz Combo Counter inside active practice/exam views.
 */
export function buildLiveQuizCounterHtml(state = _state, eventState = _lastAnswerEvent) {
  const safe = sanitizeStreakState(state);
  const ar = isArLang();
  const correct = safe.correctAnswer.current;
  const answered = safe.question.current;
  const mult = getComboMultiplier(correct);
  const isOnFire = correct >= 5;
  const animClass =
    eventState === 'correct'
      ? 'streak-quiz-hud--pulse'
      : eventState === 'wrong'
        ? 'streak-quiz-hud--reset'
        : '';

  return `
    <div class="streak-quiz-hud ${isOnFire ? 'streak-quiz-hud--fire' : ''} ${animClass}" role="status" aria-live="polite">
      <div class="streak-quiz-hud__main">
        <span class="streak-quiz-hud__flame">${ICONS.flame}</span>
        <div class="streak-quiz-hud__text">
          <span class="streak-quiz-hud__count">${correct}</span>
          <span class="streak-quiz-hud__label">${
            ar
              ? correct === 1
                ? 'إجابة صحيحة'
                : 'إجابات صحيحة متتالية'
              : correct === 1
                ? 'correct answer'
                : 'correct in a row'
          }</span>
        </div>
      </div>
      <div class="streak-quiz-hud__chips">
        ${
          mult > 1
            ? `<span class="streak-quiz-hud__mult">${ar ? `مشتعل · ${mult}x XP` : `On Fire · ${mult}x XP`}</span>`
            : `<span class="streak-quiz-hud__q">${ar ? 'الأسئلة' : 'Answered'}: ${answered}</span>`
        }
        <span class="streak-quiz-hud__best">${ar ? 'الأفضل' : 'Best'}: ${safe.correctAnswer.best}</span>
      </div>
    </div>
  `;
}

export function renderDashboardStreakBar(target) {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) return;
  el.innerHTML = buildDashboardStreakBarHtml(_state);
}

export function renderLiveQuizCounter(target, eventState = _lastAnswerEvent) {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) return;
  el.innerHTML = buildLiveQuizCounterHtml(_state, eventState);
}

export function refreshMountedWidgets() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('[data-streak-dashboard]').forEach((el) => renderDashboardStreakBar(el));
  document.querySelectorAll('[data-streak-quiz-counter]').forEach((el) => renderLiveQuizCounter(el));
}

// ── Non-Intrusive Milestone Celebration Toast ────────────────────────────────

function ensureCelebrationHost() {
  let host = document.getElementById('streak-celebration-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'streak-celebration-host';
    host.className = 'streak-celebration-host';
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  return host;
}

function showNextCelebration() {
  if (_activeToastTimer || _toastQueue.length === 0 || typeof document === 'undefined') return;
  const item = _toastQueue.shift();
  const host = ensureCelebrationHost();
  const ar = isArLang();

  const card = document.createElement('div');
  card.className = `streak-milestone-toast ${item.accent === 'freeze' ? 'streak-milestone-toast--freeze' : ''}`;
  card.setAttribute('role', 'status');
  card.innerHTML = `
    <div class="streak-milestone-toast__icon">${ICONS[item.icon] || ICONS.trophy}</div>
    <div class="streak-milestone-toast__body">
      <div class="streak-milestone-toast__eyebrow" dir="ltr">${escapeHtml(item.badge || 'Milestone Unlocked')}</div>
      <div class="streak-milestone-toast__title">${escapeHtml(item.title)}</div>
      <div class="streak-milestone-toast__sub">${escapeHtml(item.subtitle)}</div>
    </div>
    <button type="button" class="streak-milestone-toast__close" aria-label="${ar ? 'إغلاق' : 'Close'}">×</button>
  `;

  const dismiss = () => {
    card.classList.add('streak-milestone-toast--exit');
    window.clearTimeout(_activeToastTimer);
    _activeToastTimer = null;
    window.setTimeout(() => {
      card.remove();
      showNextCelebration();
    }, 240);
  };

  card.querySelector('.streak-milestone-toast__close')?.addEventListener('click', dismiss);
  host.innerHTML = '';
  host.appendChild(card);

  _activeToastTimer = window.setTimeout(dismiss, 4600);
}

function enqueueCelebration(payload) {
  _toastQueue.push(payload);
  showNextCelebration();
}

export function showMilestoneCelebration(milestone) {
  if (!milestone || typeof document === 'undefined') return;
  const ar = isArLang();
  const rewardParts = [];
  if (milestone.xpBonus) rewardParts.push(`+${milestone.xpBonus} XP`);
  if (milestone.freezeBonus) {
    rewardParts.push(ar ? `+${milestone.freezeBonus} درع حماية` : `+${milestone.freezeBonus} Streak Shield`);
  }
  if (milestone.multiplier) {
    rewardParts.push(ar ? `مضاعف ${milestone.multiplier}x` : `${milestone.multiplier}x Multiplier`);
  }

  enqueueCelebration({
    title: ar ? `إنجاز جديد: ${milestone.badgeAr || milestone.badge}` : `Milestone Unlocked: ${milestone.badge}`,
    subtitle:
      rewardParts.length > 0
        ? ar
          ? `المكافأة: ${rewardParts.join(' · ')}`
          : `Reward: ${rewardParts.join(' · ')}`
        : ar
          ? 'استمر في هذا الأداء الرائع!'
          : 'Keep up the great momentum!',
    badge: milestone.badge,
    icon: milestone.icon || 'trophy',
  });
}

// ── Cross-Frame Sync & Global Browser Bridge ─────────────────────────────────

if (typeof window !== 'undefined') {
  window.StemStreaks = {
    STREAK_MILESTONES,
    configureFirestore,
    hydrateStreakState,
    getStreakState,
    getEffectiveStreakSnapshot,
    getComboMultiplier,
    subscribeStreaks,
    recordDailyActivity,
    recordStudySession,
    recordQuestionAnswered,
    resetSessionStreaks,
    clearAllStreaks,
    buildDashboardStreakBarHtml,
    buildLiveQuizCounterHtml,
    renderDashboardStreakBar,
    renderLiveQuizCounter,
    refreshMountedWidgets,
    showMilestoneCelebration,
  };

  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'STEM_STREAK_HYDRATE' && data.state) {
      hydrateStreakState(data.state);
    }
    if (data.type === 'STEM_STREAK_RECORD_STUDY') {
      recordStudySession();
    }
    if (data.type === 'STEM_STREAK_RECORD_QUESTION') {
      recordQuestionAnswered(Boolean(data.isCorrect));
    }
    if (data.type === 'STEM_LANGUAGE_CHANGE') {
      setTimeout(() => refreshMountedWidgets(), 0);
    }
    if (data.type === 'STEM_RESET_PROGRESS') {
      clearAllStreaks();
    }
  });

  if (typeof document !== 'undefined') {
    const syncInitialWidgets = () => {
      recordDailyActivity();
      refreshMountedWidgets();
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', syncInitialWidgets, { once: true });
    } else {
      syncInitialWidgets();
    }
    window.dispatchEvent(new CustomEvent('stem-streaks-ready'));
  }
}
