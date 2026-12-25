import test from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase/firestore';
import {
  extractFirestoreTimestamp,
  isCanonicalStreakDoc,
  sanitizeStreakPayload,
} from './streaksFirestore';

const UID = 'z5ttNwedExOqxUIyX8qkzrUH5An2';

function makeCanonicalDoc(): Record<string, unknown> {
  return {
    ownerId: UID,
    daily: { current: 2, best: 5, lastActiveDate: '2026-12-25' },
    study: { current: 1, best: 3, lastStudyDate: '' },
    question: { current: 4, best: 10 },
    correctAnswer: { current: 3, best: 8 },
    freezesAvailable: 1,
    lastFreezeUsedDate: '',
    unlockedMilestones: ['daily_3'],
    rewards: ['3-Day Spark'],
    createdAt: Timestamp.fromMillis(1700000000000),
    updatedAt: Timestamp.fromMillis(1700000010000),
  };
}

test('sanitizeStreakPayload normalizes invalid values, floats, negative zero, and date formats', () => {
  const clean = sanitizeStreakPayload({
    daily: { current: -0, best: -5, lastActiveDate: 'not-a-date' },
    study: { current: 3.9, best: 1, lastStudyDate: '2026-12-25' },
    question: { current: 12.7, best: 5 },
    correctAnswer: { current: 9, best: 9 },
    freezesAvailable: 99,
    lastFreezeUsedDate: '2026-12-24',
    unlockedMilestones: ['daily_3', 'daily_3', '', 42],
    rewards: ['Badge A', 'Badge A', null],
  });

  assert.equal(Object.is(clean.daily.current, -0), false);
  assert.deepEqual(clean.daily, { current: 0, best: 0, lastActiveDate: '' });
  assert.deepEqual(clean.study, { current: 3, best: 3, lastStudyDate: '2026-12-25' });
  assert.deepEqual(clean.question, { current: 12, best: 12 });
  assert.deepEqual(clean.correctAnswer, { current: 9, best: 9 });
  assert.equal(clean.freezesAvailable, 50);
  assert.equal(clean.lastFreezeUsedDate, '2026-12-24');
  assert.deepEqual(clean.unlockedMilestones, ['daily_3']);
  assert.deepEqual(clean.rewards, ['Badge A']);
});

test('extractFirestoreTimestamp handles Timestamp instances and plain timestamp-like objects', () => {
  const ts = Timestamp.fromMillis(1700000000123);
  assert.equal(extractFirestoreTimestamp(ts), ts);

  const duck = extractFirestoreTimestamp({ seconds: 1700000000, nanoseconds: 123000000 });
  assert.ok(duck instanceof Timestamp);
  assert.equal(duck.seconds, 1700000000);
  assert.equal(duck.nanoseconds, 123000000);

  assert.equal(extractFirestoreTimestamp('2026-12-25'), null);
  assert.equal(extractFirestoreTimestamp(null), null);
});

test('isCanonicalStreakDoc accepts strictly canonical documents and rejects legacy/malformed docs', () => {
  assert.equal(isCanonicalStreakDoc(makeCanonicalDoc(), UID), true);

  // Missing freezesAvailable
  const missingFreeze = makeCanonicalDoc();
  delete missingFreeze.freezesAvailable;
  assert.equal(isCanonicalStreakDoc(missingFreeze, UID), false);

  // Extra top-level legacy key
  const extraTopLevel = { ...makeCanonicalDoc(), legacyVersion: 1 };
  assert.equal(isCanonicalStreakDoc(extraTopLevel, UID), false);

  // Extra nested key inside daily block
  const extraDailyKey = {
    ...makeCanonicalDoc(),
    daily: { current: 1, best: 1, lastActiveDate: '2026-12-25', extra: true },
  };
  assert.equal(isCanonicalStreakDoc(extraDailyKey, UID), false);

  // best < current inside study block
  const badStudyBounds = {
    ...makeCanonicalDoc(),
    study: { current: 5, best: 2, lastStudyDate: '' },
  };
  assert.equal(isCanonicalStreakDoc(badStudyBounds, UID), false);

  // Wrong ownerId
  const wrongOwner = { ...makeCanonicalDoc(), ownerId: 'other-user' };
  assert.equal(isCanonicalStreakDoc(wrongOwner, UID), false);

  // Non-timestamp createdAt (string or plain map) must trigger migration
  const badCreatedAt = { ...makeCanonicalDoc(), createdAt: '2026-12-25T00:00:00Z' };
  assert.equal(isCanonicalStreakDoc(badCreatedAt, UID), false);

  const plainMapCreatedAt = { ...makeCanonicalDoc(), createdAt: { seconds: 1700000000, nanoseconds: 0 } };
  assert.equal(isCanonicalStreakDoc(plainMapCreatedAt, UID), false);
});

