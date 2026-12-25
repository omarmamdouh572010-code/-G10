import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDailyActivity,
  applyQuestionAnswered,
  applyResetSessionStreaks,
  applyStudySession,
  createInitialStreakState,
  diffCalendarDays,
  getComboMultiplier,
  getEffectiveStreakSnapshot,
  getLocalDateString,
  getPreviousCalendarDate,
  mergeStreakStates,
} from '../../public/assets/aistudio/streaks.js';

test('Local calendar date helpers handle leap years, year rollovers, and exact day diffs', () => {
  assert.equal(getLocalDateString(new Date(2026, 0, 5, 23, 59, 0)), '2026-01-05');
  assert.equal(diffCalendarDays('2026-12-31', '2027-01-01'), 1);
  assert.equal(diffCalendarDays('2024-02-28', '2024-03-01'), 2); // 2024 is leap year
  assert.equal(getPreviousCalendarDate('2027-01-01'), '2026-12-31');
  assert.equal(getPreviousCalendarDate('2024-03-01'), '2024-02-29');
});

test('Daily Streak increments across consecutive days, stays idempotent same day, and awards 7-day Freeze', () => {
  let state = createInitialStreakState();
  const days = [
    '2026-05-01',
    '2026-05-02',
    '2026-05-03',
    '2026-05-04',
    '2026-05-05',
    '2026-05-06',
    '2026-05-07',
  ];

  // Day 1
  let res = applyDailyActivity(state, days[0]);
  state = res.state;
  assert.equal(state.daily.current, 1);
  assert.equal(state.daily.best, 1);

  // Calling again on the same day does not increment
  const sameDayRes = applyDailyActivity(state, days[0]);
  assert.equal(sameDayRes.changed, false);
  assert.equal(sameDayRes.state.daily.current, 1);

  // Days 2..7
  let day3Unlocked: string[] = [];
  let day7Unlocked: string[] = [];
  for (let i = 1; i < days.length; i++) {
    res = applyDailyActivity(state, days[i]);
    state = res.state;
    if (i === 2) day3Unlocked = res.newMilestones.map((m: { id: string }) => m.id);
    if (i === 6) day7Unlocked = res.newMilestones.map((m: { id: string }) => m.id);
  }

  assert.equal(state.daily.current, 7);
  assert.equal(state.daily.best, 7);
  assert.deepEqual(day3Unlocked, ['daily_3']);
  assert.deepEqual(day7Unlocked, ['daily_7']);
  assert.equal(state.freezesAvailable, 1);
  assert.ok(state.rewards.includes('7-Day Scholar'));
});

test('Streak Freeze automatically protects a single missed day and does not double-burn for Study Streak', () => {
  let state = createInitialStreakState();
  // Build 7 consecutive days of both Daily & Study streaks -> earns 2 freezes (daily_7 + study_7)
  for (let d = 1; d <= 7; d++) {
    const ymd = `2026-06-0${d}`;
    state = applyStudySession(state, ymd).state;
  }
  assert.equal(state.daily.current, 7);
  assert.equal(state.study.current, 7);
  assert.equal(state.freezesAvailable, 2);

  // Miss 2026-06-08 (1 full calendar day), return on 2026-06-09 and complete a study session
  const returnRes = applyStudySession(state, '2026-06-09');
  assert.equal(returnRes.freezeUsed, true);
  assert.equal(returnRes.state.daily.current, 8);
  assert.equal(returnRes.state.study.current, 8);
  // Only 1 freeze consumed for 2026-06-08 (shared across Daily & Study on the same missed day)
  assert.equal(returnRes.state.freezesAvailable, 1);
  assert.equal(returnRes.state.lastFreezeUsedDate, '2026-06-08');
});

test('Missing 2+ calendar days resets Daily Streak to 1 without duplicating previously unlocked milestones', () => {
  let state = createInitialStreakState();
  state = applyDailyActivity(state, '2026-07-01').state;
  state = applyDailyActivity(state, '2026-07-02').state;
  state = applyDailyActivity(state, '2026-07-03').state;
  assert.ok(state.unlockedMilestones.includes('daily_3'));

  // Miss July 4 and July 5 -> return July 6 -> resets to 1 while keeping best = 3
  state = applyDailyActivity(state, '2026-07-06').state;
  assert.equal(state.daily.current, 1);
  assert.equal(state.daily.best, 3);

  // Rebuild to 3 again -> daily_3 must NOT fire a second time
  state = applyDailyActivity(state, '2026-07-07').state;
  const thirdDayAgain = applyDailyActivity(state, '2026-07-08');
  assert.equal(thirdDayAgain.state.daily.current, 3);
  assert.equal(thirdDayAgain.newMilestones.length, 0);
});

test('Question Streak & Correct Answer Streak track live combos, reset properly, and preserve bests', () => {
  let state = createInitialStreakState();

  // Answer 5 questions correctly -> triggers question_5 and correct_5 (1.5x multiplier)
  let fifthRes;
  for (let i = 0; i < 5; i++) {
    fifthRes = applyQuestionAnswered(state, true, '2026-08-10');
    state = fifthRes.state;
  }

  assert.equal(state.question.current, 5);
  assert.equal(state.question.best, 5);
  assert.equal(state.correctAnswer.current, 5);
  assert.equal(state.correctAnswer.best, 5);
  assert.equal(fifthRes?.multiplier, 1.5);
  assert.deepEqual(
    fifthRes?.newMilestones.map((m: { id: string }) => m.id).sort(),
    ['correct_5', 'question_5'],
  );

  // Answer 1 wrong -> Question Streak becomes 6, Correct Answer resets to 0, best stays 5
  const wrongRes = applyQuestionAnswered(state, false, '2026-08-10');
  state = wrongRes.state;
  assert.equal(wrongRes.streakBroken, true);
  assert.equal(wrongRes.multiplier, 1.0);
  assert.equal(state.question.current, 6);
  assert.equal(state.question.best, 6);
  assert.equal(state.correctAnswer.current, 0);
  assert.equal(state.correctAnswer.best, 5);

  // Abandon/reset session -> both session currents become 0, bests preserved
  const resetRes = applyResetSessionStreaks(state);
  assert.equal(resetRes.changed, true);
  assert.equal(resetRes.state.question.current, 0);
  assert.equal(resetRes.state.question.best, 6);
  assert.equal(resetRes.state.correctAnswer.current, 0);
  assert.equal(resetRes.state.correctAnswer.best, 5);

  // Multiplier tier thresholds
  assert.equal(getComboMultiplier(0), 1.0);
  assert.equal(getComboMultiplier(4), 1.0);
  assert.equal(getComboMultiplier(5), 1.5);
  assert.equal(getComboMultiplier(10), 2.0);
  assert.equal(getComboMultiplier(25), 2.5);
  assert.equal(getComboMultiplier(50), 3.0);
});

test('getEffectiveStreakSnapshot & mergeStreakStates behave deterministically', () => {
  let state = createInitialStreakState();
  state = applyDailyActivity(state, '2026-09-01').state;
  state = applyDailyActivity(state, '2026-09-02').state;

  // On 2026-09-04 (gap = 2, no freeze) effective daily drops to 0
  const expired = getEffectiveStreakSnapshot(state, '2026-09-04');
  assert.equal(expired.effectiveDaily, 0);

  // With 1 freeze available, effective daily remains 2 on gap = 2
  const protectedSnap = getEffectiveStreakSnapshot({ ...state, freezesAvailable: 1 }, '2026-09-04');
  assert.equal(protectedSnap.effectiveDaily, 2);

  // Merging local & remote preserves highest bests and union of unlocked milestones
  const merged = mergeStreakStates(
    {
      daily: { current: 4, best: 9, lastActiveDate: '2026-09-10' },
      unlockedMilestones: ['daily_3', 'correct_5'],
      rewards: ['3-Day Spark', '5x On Fire'],
      freezesAvailable: 1,
    },
    {
      daily: { current: 2, best: 12, lastActiveDate: '2026-09-08' },
      unlockedMilestones: ['daily_3', 'daily_7'],
      rewards: ['3-Day Spark', '7-Day Scholar'],
      freezesAvailable: 2,
    },
  );
  assert.equal(merged.daily.current, 4);
  assert.equal(merged.daily.best, 12);
  assert.equal(merged.freezesAvailable, 2);
  assert.deepEqual(merged.unlockedMilestones.sort(), ['correct_5', 'daily_3', 'daily_7']);
});
